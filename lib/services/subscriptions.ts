import { randomBytes } from "node:crypto";
import { cache } from "react";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { BED_CATEGORIES, formatPhysicalBedNumber } from "@/lib/beds";
import {
  addPlanDuration,
  calculatePlanTotal,
  getAddonPrice,
  SUBSCRIPTION_CURRENCY,
  SUBSCRIPTION_PLANS,
  type SubscriptionPlanCode,
} from "@/lib/config/subscription-plans";
import { prisma } from "@/lib/db";
import {
  BedStatus,
  BedType,
  Role,
  SubscriptionAddonCode,
  SubscriptionPlanCode as DbPlanCode,
  SubscriptionStatus,
} from "@/lib/generated/prisma/client";

export type HospitalModuleCode = SubscriptionAddonCode;

export type HospitalBillingMode =
  | "OPD_ONLY"
  | "IPD_BED"
  | "ICU_ONLY"
  | "IPD_BED_AND_ICU";

const NORMAL_BED_TYPES = new Set<BedType>([
  BedType.GENERAL,
  BedType.SEMI_PRIVATE,
  BedType.PRIVATE,
]);

export interface HospitalSubscriptionState {
  hospitalId: string;
  hospitalName: string;
  hasActivePlan: boolean;
  isExpired: boolean;
  subscriptionId: string | null;
  planCode: SubscriptionPlanCode | null;
  status: "ACTIVE" | "EXPIRED" | "CANCELLED" | "NONE";
  basePrice: number;
  bedBookingAddonPrice: number;
  icuAddonPrice: number;
  otAddonPrice: number;
  totalPrice: number;
  hasBedBookingAddon: boolean;
  hospitalHasNormalBeds: boolean;
  hasBedBooking: boolean;
  bedBookingPurchasedAt: string | null;
  hasIcuAddon: boolean;
  hospitalHasIcuBeds: boolean;
  hasIcu: boolean;
  hasOtAddon: boolean;
  hospitalHasOtRooms: boolean;
  hasOt: boolean;
  otPurchasedAt: string | null;
  billingMode: HospitalBillingMode;
  enabledModules: HospitalModuleCode[];
  icuPurchasedAt: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  paymentRef: string | null;
}

interface RawHospitalEntitlementSnapshot {
  hospitalId: string;
  hospitalName: string;
  hospitalHasNormalBeds: boolean;
  hospitalHasIcuBeds: boolean;
  hospitalHasOtRooms: boolean;
  latestSub: {
    id: string;
    planCode: SubscriptionPlanCode;
    status: SubscriptionStatus;
    basePrice: number;
    totalPrice: number;
    startsAt: string;
    expiresAt: string;
    paymentRef: string | null;
    addons: Array<{
      addonCode: SubscriptionAddonCode;
      price: number;
      purchasedAt: string;
    }>;
  } | null;
}

export function getHospitalEntitlementsTag(hospitalId: string): string {
  return `hospital-entitlements:${hospitalId}`;
}

/**
 * Immediately purges the cached entitlement snapshot for a hospital after
 * plan activation, add-on purchase, or bed inventory changes.
 */
export function invalidateHospitalEntitlements(hospitalId: string): void {
  try {
    revalidateTag(getHospitalEntitlementsTag(hospitalId), { expire: 0 });
  } catch {
    // Safe no-op when invoked outside a Next.js request lifecycle (e.g. seed scripts)
  }
}

const DEFAULT_STARTER_BEDS: ReadonlyArray<{
  type: BedType;
  totalCount: number;
  pricePerDay: number;
}> = [
  { type: BedType.GENERAL, totalCount: 10, pricePerDay: 1500 },
  { type: BedType.SEMI_PRIVATE, totalCount: 5, pricePerDay: 3200 },
  { type: BedType.PRIVATE, totalCount: 4, pricePerDay: 5500 },
  { type: BedType.ICU, totalCount: 4, pricePerDay: 9500 },
];

export async function seedStarterBedsForHospital(
  hospitalId: string
): Promise<void> {
  const existingCount = await prisma.bed.count({ where: { hospitalId } });
  if (existingCount > 0) return;

  await prisma.$transaction(async (tx) => {
    for (const def of DEFAULT_STARTER_BEDS) {
      const meta = BED_CATEGORIES.find((c) => c.type === def.type);
      const wardLabel = meta?.defaultWard ?? def.type;
      const cat = await tx.bed.upsert({
        where: { hospitalId_type: { hospitalId, type: def.type } },
        update: {},
        create: {
          hospitalId,
          bedNumber: def.type,
          ward: wardLabel,
          type: def.type,
          pricePerDay: def.pricePerDay,
          totalCount: def.totalCount,
          occupiedCount: 0,
          maintenanceCount: 0,
          status: BedStatus.AVAILABLE,
        },
        select: { id: true },
      });

      const physRows = Array.from({ length: def.totalCount }, (_, idx) => ({
        hospitalId,
        categoryBedId: cat.id,
        bedNumber: formatPhysicalBedNumber(def.type, idx + 1),
        wardType: def.type,
        wardLabel,
        pricePerDay: def.pricePerDay,
        status: BedStatus.AVAILABLE,
      }));
      await tx.hospitalBed.createMany({ data: physRows, skipDuplicates: true });
    }
  });

  invalidateHospitalEntitlements(hospitalId);
}

async function fetchRawHospitalEntitlementsUncached(
  hospitalId: string
): Promise<RawHospitalEntitlementSnapshot> {
  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: {
      id: true,
      name: true,
      beds: {
        where: {
          totalCount: { gt: 0 },
        },
        select: { type: true },
      },
      physicalBeds: {
        distinct: ["wardType"],
        select: { wardType: true },
      },
      otRooms: {
        select: { id: true },
        take: 1,
      },
      subscriptions: {
        orderBy: [{ createdAt: "desc" }],
        take: 1,
        select: {
          id: true,
          planCode: true,
          status: true,
          basePrice: true,
          totalPrice: true,
          startsAt: true,
          expiresAt: true,
          paymentRef: true,
          addons: {
            where: { isActive: true },
            select: {
              addonCode: true,
              price: true,
              purchasedAt: true,
            },
          },
        },
      },
    },
  });

  const configuredTypes = new Set<BedType>();
  for (const b of hospital?.beds ?? []) {
    configuredTypes.add(b.type);
  }
  for (const pb of hospital?.physicalBeds ?? []) {
    configuredTypes.add(pb.wardType);
  }

  let hospitalHasNormalBeds = false;
  for (const t of NORMAL_BED_TYPES) {
    if (configuredTypes.has(t)) {
      hospitalHasNormalBeds = true;
      break;
    }
  }
  const hospitalHasIcuBeds = configuredTypes.has(BedType.ICU);
  const hospitalHasOtRooms = (hospital?.otRooms.length ?? 0) > 0;

  const latest = hospital?.subscriptions[0] ?? null;

  return {
    hospitalId,
    hospitalName: hospital?.name ?? "Your Hospital",
    hospitalHasNormalBeds,
    hospitalHasIcuBeds,
    hospitalHasOtRooms,
    latestSub: latest
      ? {
          id: latest.id,
          planCode: latest.planCode as SubscriptionPlanCode,
          status: latest.status,
          basePrice: latest.basePrice,
          totalPrice: latest.totalPrice,
          startsAt: latest.startsAt.toISOString(),
          expiresAt: latest.expiresAt.toISOString(),
          paymentRef: latest.paymentRef,
          addons: latest.addons.map((addon) => ({
            addonCode: addon.addonCode,
            price: addon.price,
            purchasedAt: addon.purchasedAt.toISOString(),
          })),
        }
      : null,
  };
}

async function loadCachedHospitalEntitlements(
  hospitalId: string
): Promise<RawHospitalEntitlementSnapshot> {
  "use cache";
  cacheTag(getHospitalEntitlementsTag(hospitalId));
  cacheLife("minutes");
  return fetchRawHospitalEntitlementsUncached(hospitalId);
}

function resolveBillingMode(
  hasBedBooking: boolean,
  hasIcu: boolean
): HospitalBillingMode {
  if (hasBedBooking && hasIcu) return "IPD_BED_AND_ICU";
  if (hasBedBooking) return "IPD_BED";
  if (hasIcu) return "ICU_ONLY";
  return "OPD_ONLY";
}

function evaluateEntitlements(
  raw: RawHospitalEntitlementSnapshot
): HospitalSubscriptionState {
  const {
    hospitalId,
    hospitalName,
    hospitalHasNormalBeds,
    hospitalHasIcuBeds,
    hospitalHasOtRooms,
    latestSub,
  } = raw;

  if (!latestSub) {
    return {
      hospitalId,
      hospitalName,
      hasActivePlan: false,
      isExpired: false,
      subscriptionId: null,
      planCode: null,
      status: "NONE",
      basePrice: 0,
      bedBookingAddonPrice: 0,
      icuAddonPrice: 0,
      otAddonPrice: 0,
      totalPrice: 0,
      hasBedBookingAddon: false,
      hospitalHasNormalBeds,
      hasBedBooking: false,
      bedBookingPurchasedAt: null,
      hasIcuAddon: false,
      hospitalHasIcuBeds,
      hasIcu: false,
      hasOtAddon: false,
      hospitalHasOtRooms,
      hasOt: false,
      otPurchasedAt: null,
      billingMode: "OPD_ONLY",
      enabledModules: [],
      icuPurchasedAt: null,
      startsAt: null,
      expiresAt: null,
      paymentRef: null,
    };
  }

  // Always compute expiry live outside "use cache" so an expired subscription
  // locks out at the exact second of expiry even when served from cache.
  const expiresAtMs = new Date(latestSub.expiresAt).getTime();
  const expiredByTime = !Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now();

  const effectiveStatus: "ACTIVE" | "EXPIRED" | "CANCELLED" =
    latestSub.status === SubscriptionStatus.CANCELLED
      ? "CANCELLED"
      : expiredByTime || latestSub.status === SubscriptionStatus.EXPIRED
        ? "EXPIRED"
        : "ACTIVE";

  const hasActivePlan = effectiveStatus === "ACTIVE";
  const icuAddon =
    latestSub.addons.find(
      (addon) => addon.addonCode === SubscriptionAddonCode.ICU
    ) ?? null;
  const otAddon =
    latestSub.addons.find(
      (addon) => addon.addonCode === SubscriptionAddonCode.OT
    ) ?? null;

  // Bed Booking is locked in the core plan for every active hospital subscription
  const hasBedBookingAddon = hasActivePlan;
  const hasBedBooking = hasActivePlan && hospitalHasNormalBeds;

  const hasIcuAddon = hasActivePlan && Boolean(icuAddon);
  const hasIcu = hasIcuAddon && hospitalHasIcuBeds;

  const hasOtAddon = hasActivePlan && Boolean(otAddon);
  const hasOt = hasOtAddon && hospitalHasOtRooms;

  const enabledModules: HospitalModuleCode[] = [];
  if (hasBedBooking) {
    enabledModules.push(SubscriptionAddonCode.BED_BOOKING);
  }
  if (hasIcu) {
    enabledModules.push(SubscriptionAddonCode.ICU);
  }
  if (hasOt) {
    enabledModules.push(SubscriptionAddonCode.OT);
  }

  const billingMode = resolveBillingMode(hasBedBooking, hasIcu);

  return {
    hospitalId,
    hospitalName,
    hasActivePlan,
    isExpired: effectiveStatus === "EXPIRED",
    subscriptionId: latestSub.id,
    planCode: latestSub.planCode,
    status: effectiveStatus,
    basePrice: latestSub.basePrice,
    bedBookingAddonPrice: 0,
    icuAddonPrice: icuAddon?.price ?? 0,
    otAddonPrice: otAddon?.price ?? 0,
    totalPrice: latestSub.totalPrice,
    hasBedBookingAddon,
    hospitalHasNormalBeds,
    hasBedBooking,
    bedBookingPurchasedAt: hasActivePlan ? latestSub.startsAt : null,
    hasIcuAddon,
    hospitalHasIcuBeds,
    hasIcu,
    hasOtAddon,
    hospitalHasOtRooms,
    hasOt,
    otPurchasedAt: otAddon ? otAddon.purchasedAt : null,
    billingMode,
    enabledModules,
    icuPurchasedAt: icuAddon ? icuAddon.purchasedAt : null,
    startsAt: latestSub.startsAt,
    expiresAt: latestSub.expiresAt,
    paymentRef: latestSub.paymentRef,
  };
}

/**
 * Cached & per-request deduplicated hospital entitlement reader.
 * - Cross-request: Next.js `"use cache"` tagged by `hospital-entitlements:<id>`.
 * - Intra-request: `React.cache()` ensures Layout + Page + API share one read.
 * - Expiry check: Always evaluated live against `Date.now()` outside cache.
 */
export const getHospitalSubscriptionState = cache(
  async (hospitalId: string): Promise<HospitalSubscriptionState> => {
    const raw = await loadCachedHospitalEntitlements(hospitalId);
    return evaluateEntitlements(raw);
  }
);

export async function hospitalHasModule(
  hospitalId: string | null | undefined,
  moduleCode: HospitalModuleCode
): Promise<boolean> {
  if (!hospitalId) return false;
  const state = await getHospitalSubscriptionState(hospitalId);
  return state.enabledModules.includes(moduleCode);
}

export async function hospitalHasBedBookingAccess(
  hospitalId: string | null | undefined
): Promise<boolean> {
  return hospitalHasModule(hospitalId, SubscriptionAddonCode.BED_BOOKING);
}

export async function hospitalHasIcuAccess(
  hospitalId: string | null | undefined
): Promise<boolean> {
  return hospitalHasModule(hospitalId, SubscriptionAddonCode.ICU);
}

export async function hospitalHasOtAccess(
  hospitalId: string | null | undefined
): Promise<boolean> {
  return hospitalHasModule(hospitalId, SubscriptionAddonCode.OT);
}

async function ensureStarterIcuBedsForHospital(
  hospitalId: string
): Promise<void> {
  const existing = await prisma.hospitalBed.count({
    where: { hospitalId, wardType: BedType.ICU },
  });
  if (existing > 0) return;

  await prisma.$transaction(async (tx) => {
    const cat = await tx.bed.upsert({
      where: { hospitalId_type: { hospitalId, type: BedType.ICU } },
      update: { totalCount: 4, status: BedStatus.AVAILABLE },
      create: {
        hospitalId,
        bedNumber: "ICU",
        ward: "ICU Ward",
        type: BedType.ICU,
        pricePerDay: 9500,
        totalCount: 4,
        occupiedCount: 0,
        maintenanceCount: 0,
        status: BedStatus.AVAILABLE,
      },
      select: { id: true },
    });

    const rows = Array.from({ length: 4 }, (_, idx) => ({
      hospitalId,
      categoryBedId: cat.id,
      bedNumber: formatPhysicalBedNumber(BedType.ICU, idx + 1),
      wardType: BedType.ICU,
      wardLabel: "ICU Ward",
      pricePerDay: 9500,
      status: BedStatus.AVAILABLE,
    }));
    await tx.hospitalBed.createMany({ data: rows, skipDuplicates: true });
  });
}

export async function activateSubscriptionPlan(params: {
  hospitalId: string;
  userId: string;
  actorRole?: Role;
  planCode: SubscriptionPlanCode;
  includeBedBooking?: boolean;
  includeIcu?: boolean;
  includeOt?: boolean;
}): Promise<HospitalSubscriptionState> {
  const includeBedBooking = Boolean(params.includeBedBooking);
  const includeIcu = Boolean(params.includeIcu);
  const includeOt = Boolean(params.includeOt);

  if (includeOt) {
    const raw = await fetchRawHospitalEntitlementsUncached(params.hospitalId);
    if (!raw.hospitalHasOtRooms) {
      throw new Error("HOSPITAL_NO_OT_ROOMS");
    }
  }

  if (includeIcu) {
    await ensureStarterIcuBedsForHospital(params.hospitalId);
  }

  const now = new Date();
  const expiresAt = addPlanDuration(now, params.planCode);
  const plan = SUBSCRIPTION_PLANS[params.planCode];
  const basePrice = plan.basePrice;
  const bedBookingPrice = includeBedBooking
    ? getAddonPrice(params.planCode, SubscriptionAddonCode.BED_BOOKING)
    : 0;
  const icuPrice = includeIcu
    ? getAddonPrice(params.planCode, SubscriptionAddonCode.ICU)
    : 0;
  const otPrice = includeOt
    ? getAddonPrice(params.planCode, SubscriptionAddonCode.OT)
    : 0;
  const totalPrice = calculatePlanTotal(params.planCode, {
    includeBedBooking,
    includeIcu,
    includeOt,
  });
  const paymentRef = `DEMO-${params.planCode}-${randomBytes(3)
    .toString("hex")
    .toUpperCase()}`;

  const addonsToCreate: Array<{
    addonCode: SubscriptionAddonCode;
    price: number;
    isActive: boolean;
    purchasedAt: Date;
  }> = [];

  if (includeBedBooking) {
    addonsToCreate.push({
      addonCode: SubscriptionAddonCode.BED_BOOKING,
      price: bedBookingPrice,
      isActive: true,
      purchasedAt: now,
    });
  }
  if (includeIcu) {
    addonsToCreate.push({
      addonCode: SubscriptionAddonCode.ICU,
      price: icuPrice,
      isActive: true,
      purchasedAt: now,
    });
  }
  if (includeOt) {
    addonsToCreate.push({
      addonCode: SubscriptionAddonCode.OT,
      price: otPrice,
      isActive: true,
      purchasedAt: now,
    });
  }

  await prisma.$transaction(async (tx) => {
    // Expire/replace any prior ACTIVE subscription record while preserving history
    await tx.subscription.updateMany({
      where: {
        hospitalId: params.hospitalId,
        status: SubscriptionStatus.ACTIVE,
      },
      data: { status: SubscriptionStatus.EXPIRED },
    });

    const created = await tx.subscription.create({
      data: {
        hospitalId: params.hospitalId,
        ownerUserId: params.userId,
        planCode: params.planCode as DbPlanCode,
        status: SubscriptionStatus.ACTIVE,
        basePrice,
        totalPrice,
        currency: SUBSCRIPTION_CURRENCY,
        startsAt: now,
        expiresAt,
        paymentMode: "DEMO",
        paymentRef,
        ...(addonsToCreate.length > 0
          ? {
              addons: {
                create: addonsToCreate,
              },
            }
          : {}),
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.userId,
        actorRole: params.actorRole ?? Role.HOSPITAL,
        action: "SUBSCRIPTION_ACTIVATED",
        entityType: "Subscription",
        entityId: created.id,
        metadata: {
          hospitalId: params.hospitalId,
          planCode: params.planCode,
          includeBedBooking,
          includeIcu,
          includeOt,
          basePrice,
          bedBookingPrice,
          icuPrice,
          otPrice,
          totalPrice,
          expiresAt: expiresAt.toISOString(),
          paymentRef,
        },
      },
    });
  });

  // Never auto-seed beds during plan activation — 0-bed OPD clinics must remain 0-bed.
  invalidateHospitalEntitlements(params.hospitalId);

  // Bypass React.cache() for post-mutation read within this same request
  return evaluateEntitlements(
    await fetchRawHospitalEntitlementsUncached(params.hospitalId)
  );
}

export async function purchaseSubscriptionAddon(params: {
  hospitalId: string;
  userId: string;
  actorRole?: Role;
  addonCode: SubscriptionAddonCode;
}): Promise<HospitalSubscriptionState> {
  // Always read uncached DB state before mutating to prevent races
  const current = evaluateEntitlements(
    await fetchRawHospitalEntitlementsUncached(params.hospitalId)
  );
  if (!current.hasActivePlan || !current.subscriptionId || !current.planCode) {
    throw new Error("NO_ACTIVE_PLAN");
  }

  if (params.addonCode === SubscriptionAddonCode.BED_BOOKING) {
    if (!current.hospitalHasNormalBeds) {
      throw new Error("HOSPITAL_NO_NORMAL_BEDS");
    }
    if (current.hasBedBookingAddon) {
      throw new Error("ADDON_ALREADY_ACTIVE");
    }
  } else if (params.addonCode === SubscriptionAddonCode.ICU) {
    if (current.hasIcuAddon) {
      throw new Error("ICU_ALREADY_ACTIVE");
    }
    if (!current.hospitalHasIcuBeds) {
      await ensureStarterIcuBedsForHospital(params.hospitalId);
    }
  } else if (params.addonCode === SubscriptionAddonCode.OT) {
    if (!current.hospitalHasOtRooms) {
      throw new Error("HOSPITAL_NO_OT_ROOMS");
    }
    if (current.hasOtAddon) {
      throw new Error("ADDON_ALREADY_ACTIVE");
    }
  }

  const addonPrice = getAddonPrice(current.planCode, params.addonCode);
  const newTotal = current.totalPrice + addonPrice;
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.subscriptionAddon.upsert({
      where: {
        subscriptionId_addonCode: {
          subscriptionId: current.subscriptionId!,
          addonCode: params.addonCode,
        },
      },
      create: {
        subscriptionId: current.subscriptionId!,
        addonCode: params.addonCode,
        price: addonPrice,
        isActive: true,
        purchasedAt: now,
      },
      update: {
        price: addonPrice,
        isActive: true,
        purchasedAt: now,
      },
    });

    await tx.subscription.update({
      where: { id: current.subscriptionId! },
      data: { totalPrice: newTotal },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.userId,
        actorRole: params.actorRole ?? Role.HOSPITAL,
        action:
          params.addonCode === SubscriptionAddonCode.ICU
            ? "SUBSCRIPTION_ICU_PURCHASED"
            : params.addonCode === SubscriptionAddonCode.OT
              ? "SUBSCRIPTION_OT_PURCHASED"
              : "SUBSCRIPTION_BED_BOOKING_PURCHASED",
        entityType: "Subscription",
        entityId: current.subscriptionId!,
        metadata: {
          hospitalId: params.hospitalId,
          planCode: current.planCode,
          addonCode: params.addonCode,
          addonPrice,
          newTotal,
        },
      },
    });
  });

  invalidateHospitalEntitlements(params.hospitalId);

  return evaluateEntitlements(
    await fetchRawHospitalEntitlementsUncached(params.hospitalId)
  );
}

export async function purchaseIcuAddon(params: {
  hospitalId: string;
  userId: string;
}): Promise<HospitalSubscriptionState> {
  return purchaseSubscriptionAddon({
    hospitalId: params.hospitalId,
    userId: params.userId,
    addonCode: SubscriptionAddonCode.ICU,
  });
}
