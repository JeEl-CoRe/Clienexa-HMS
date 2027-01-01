import { randomBytes } from "node:crypto";
import { cache } from "react";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { BED_CATEGORIES, formatPhysicalBedNumber } from "@/lib/beds";
import {
  addPlanDuration,
  calculatePlanTotal,
  getIcuAddonPrice,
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

export interface HospitalSubscriptionState {
  hospitalId: string;
  hospitalName: string;
  hasActivePlan: boolean;
  isExpired: boolean;
  subscriptionId: string | null;
  planCode: SubscriptionPlanCode | null;
  status: "ACTIVE" | "EXPIRED" | "CANCELLED" | "NONE";
  basePrice: number;
  icuAddonPrice: number;
  totalPrice: number;
  hasIcuAddon: boolean;
  hospitalHasIcuBeds: boolean;
  hasIcu: boolean;
  enabledModules: HospitalModuleCode[];
  icuPurchasedAt: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  paymentRef: string | null;
}

interface RawHospitalEntitlementSnapshot {
  hospitalId: string;
  hospitalName: string;
  hospitalHasIcuBeds: boolean;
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
          type: BedType.ICU,
          totalCount: { gt: 0 },
        },
        select: { id: true },
        take: 1,
      },
      physicalBeds: {
        where: {
          wardType: BedType.ICU,
        },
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

  const latest = hospital?.subscriptions[0] ?? null;

  return {
    hospitalId,
    hospitalName: hospital?.name ?? "Your Hospital",
    hospitalHasIcuBeds: Boolean(
      (hospital?.beds.length ?? 0) > 0 || (hospital?.physicalBeds.length ?? 0) > 0
    ),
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

function evaluateEntitlements(
  raw: RawHospitalEntitlementSnapshot
): HospitalSubscriptionState {
  const { hospitalId, hospitalName, hospitalHasIcuBeds, latestSub } = raw;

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
      icuAddonPrice: 0,
      totalPrice: 0,
      hasIcuAddon: false,
      hospitalHasIcuBeds,
      hasIcu: false,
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
  const hasIcuAddon = hasActivePlan && Boolean(icuAddon);
  // Dual Gate: BOTH active Emergency & ICU subscription add-on AND ICU beds configured on hospital
  const hasIcu = hasIcuAddon && hospitalHasIcuBeds;

  const enabledModules: HospitalModuleCode[] = [];
  if (hasActivePlan) {
    for (const addon of latestSub.addons) {
      if (addon.addonCode === SubscriptionAddonCode.ICU) {
        if (hospitalHasIcuBeds) {
          enabledModules.push(addon.addonCode);
        }
      } else {
        enabledModules.push(addon.addonCode);
      }
    }
  }

  return {
    hospitalId,
    hospitalName,
    hasActivePlan,
    isExpired: effectiveStatus === "EXPIRED",
    subscriptionId: latestSub.id,
    planCode: latestSub.planCode,
    status: effectiveStatus,
    basePrice: latestSub.basePrice,
    icuAddonPrice: icuAddon?.price ?? 0,
    totalPrice: latestSub.totalPrice,
    hasIcuAddon,
    hospitalHasIcuBeds,
    hasIcu,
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

export async function hospitalHasIcuAccess(
  hospitalId: string | null | undefined
): Promise<boolean> {
  return hospitalHasModule(hospitalId, SubscriptionAddonCode.ICU);
}

export async function activateSubscriptionPlan(params: {
  hospitalId: string;
  userId: string;
  planCode: SubscriptionPlanCode;
  includeIcu: boolean;
}): Promise<HospitalSubscriptionState> {
  if (params.includeIcu) {
    const [totalBedsConfigured, icuConfigured] = await Promise.all([
      prisma.bed.count({ where: { hospitalId: params.hospitalId } }),
      prisma.bed.count({
        where: {
          hospitalId: params.hospitalId,
          type: BedType.ICU,
          totalCount: { gt: 0 },
        },
      }),
    ]);
    if (totalBedsConfigured > 0 && icuConfigured === 0) {
      throw new Error("HOSPITAL_NO_ICU_BEDS");
    }
  }

  const now = new Date();
  const expiresAt = addPlanDuration(now, params.planCode);
  const plan = SUBSCRIPTION_PLANS[params.planCode];
  const basePrice = plan.basePrice;
  const icuPrice = params.includeIcu ? getIcuAddonPrice(params.planCode) : 0;
  const totalPrice = calculatePlanTotal(params.planCode, params.includeIcu);
  const paymentRef = `DEMO-${params.planCode}-${randomBytes(3)
    .toString("hex")
    .toUpperCase()}`;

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
        ...(params.includeIcu
          ? {
              addons: {
                create: {
                  addonCode: SubscriptionAddonCode.ICU,
                  price: icuPrice,
                  isActive: true,
                  purchasedAt: now,
                },
              },
            }
          : {}),
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.userId,
        actorRole: Role.RECEPTIONIST,
        action: "SUBSCRIPTION_ACTIVATED",
        entityType: "Subscription",
        entityId: created.id,
        metadata: {
          hospitalId: params.hospitalId,
          planCode: params.planCode,
          includeIcu: params.includeIcu,
          basePrice,
          icuPrice,
          totalPrice,
          expiresAt: expiresAt.toISOString(),
          paymentRef,
        },
      },
    });
  });

  // Ensure starter beds exist for brand-new owner hospitals
  await seedStarterBedsForHospital(params.hospitalId);
  invalidateHospitalEntitlements(params.hospitalId);

  // Bypass React.cache() for post-mutation read within this same request
  return evaluateEntitlements(
    await fetchRawHospitalEntitlementsUncached(params.hospitalId)
  );
}

export async function purchaseIcuAddon(params: {
  hospitalId: string;
  userId: string;
}): Promise<HospitalSubscriptionState> {
  // Always read uncached DB state before mutating to prevent races
  const current = evaluateEntitlements(
    await fetchRawHospitalEntitlementsUncached(params.hospitalId)
  );
  if (!current.hasActivePlan || !current.subscriptionId || !current.planCode) {
    throw new Error("NO_ACTIVE_PLAN");
  }
  if (!current.hospitalHasIcuBeds) {
    throw new Error("HOSPITAL_NO_ICU_BEDS");
  }
  if (current.hasIcuAddon) {
    throw new Error("ICU_ALREADY_ACTIVE");
  }

  const icuPrice = getIcuAddonPrice(current.planCode);
  const newTotal = current.basePrice + icuPrice;
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.subscriptionAddon.upsert({
      where: {
        subscriptionId_addonCode: {
          subscriptionId: current.subscriptionId!,
          addonCode: SubscriptionAddonCode.ICU,
        },
      },
      create: {
        subscriptionId: current.subscriptionId!,
        addonCode: SubscriptionAddonCode.ICU,
        price: icuPrice,
        isActive: true,
        purchasedAt: now,
      },
      update: {
        price: icuPrice,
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
        actorRole: Role.RECEPTIONIST,
        action: "SUBSCRIPTION_ICU_PURCHASED",
        entityType: "Subscription",
        entityId: current.subscriptionId!,
        metadata: {
          hospitalId: params.hospitalId,
          planCode: current.planCode,
          icuPrice,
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
