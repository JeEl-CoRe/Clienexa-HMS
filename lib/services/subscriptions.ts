import { randomBytes } from "node:crypto";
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
  icuPurchasedAt: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  paymentRef: string | null;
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
}

export async function getHospitalSubscriptionState(
  hospitalId: string
): Promise<HospitalSubscriptionState> {
  const [hospital, latestSub, icuCategoryCount, icuPhysicalCount] =
    await Promise.all([
      prisma.hospital.findUnique({
        where: { id: hospitalId },
        select: { id: true, name: true },
      }),
      prisma.subscription.findFirst({
        where: { hospitalId },
        orderBy: [{ createdAt: "desc" }],
        include: {
          addons: {
            where: { addonCode: SubscriptionAddonCode.ICU, isActive: true },
            take: 1,
          },
        },
      }),
      prisma.bed.count({
        where: {
          hospitalId,
          type: BedType.ICU,
          totalCount: { gt: 0 },
        },
      }),
      prisma.hospitalBed.count({
        where: {
          hospitalId,
          wardType: BedType.ICU,
        },
      }),
    ]);

  const hospitalName = hospital?.name ?? "Your Hospital";
  const hospitalHasIcuBeds = icuCategoryCount > 0 || icuPhysicalCount > 0;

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
      icuPurchasedAt: null,
      startsAt: null,
      expiresAt: null,
      paymentRef: null,
    };
  }

  const now = new Date();
  const expiredByTime = latestSub.expiresAt <= now;

  // Keep status accurate on read without deleting any data
  if (latestSub.status === SubscriptionStatus.ACTIVE && expiredByTime) {
    await prisma.subscription
      .update({
        where: { id: latestSub.id },
        data: { status: SubscriptionStatus.EXPIRED },
      })
      .catch(() => {});
  }

  const effectiveStatus: "ACTIVE" | "EXPIRED" | "CANCELLED" =
    latestSub.status === SubscriptionStatus.CANCELLED
      ? "CANCELLED"
      : expiredByTime || latestSub.status === SubscriptionStatus.EXPIRED
        ? "EXPIRED"
        : "ACTIVE";

  const hasActivePlan = effectiveStatus === "ACTIVE";
  const icuAddon = latestSub.addons[0] ?? null;
  const hasIcuAddon = hasActivePlan && Boolean(icuAddon);
  // Dual Gate: BOTH active Emergency & ICU subscription add-on AND ICU beds configured on hospital
  const hasIcu = hasIcuAddon && hospitalHasIcuBeds;

  return {
    hospitalId,
    hospitalName,
    hasActivePlan,
    isExpired: effectiveStatus === "EXPIRED",
    subscriptionId: latestSub.id,
    planCode: latestSub.planCode as SubscriptionPlanCode,
    status: effectiveStatus,
    basePrice: latestSub.basePrice,
    icuAddonPrice: icuAddon?.price ?? 0,
    totalPrice: latestSub.totalPrice,
    hasIcuAddon,
    hospitalHasIcuBeds,
    hasIcu,
    icuPurchasedAt: icuAddon ? icuAddon.purchasedAt.toISOString() : null,
    startsAt: latestSub.startsAt.toISOString(),
    expiresAt: latestSub.expiresAt.toISOString(),
    paymentRef: latestSub.paymentRef,
  };
}

export async function hospitalHasIcuAccess(
  hospitalId: string | null | undefined
): Promise<boolean> {
  if (!hospitalId) return false;
  const state = await getHospitalSubscriptionState(hospitalId);
  return state.hasIcu;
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

  return getHospitalSubscriptionState(params.hospitalId);
}

export async function purchaseIcuAddon(params: {
  hospitalId: string;
  userId: string;
}): Promise<HospitalSubscriptionState> {
  const current = await getHospitalSubscriptionState(params.hospitalId);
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

  return getHospitalSubscriptionState(params.hospitalId);
}
