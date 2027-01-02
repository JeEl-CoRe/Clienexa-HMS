import { randomBytes } from "node:crypto";
import { getHospitalDateKey } from "@/lib/billing/calculations";
import { revokeAllUserSessions } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  BedStatus,
  BedType,
  Role,
} from "@/lib/generated/prisma/client";
import {
  getHospitalSubscriptionState,
  invalidateHospitalEntitlements,
} from "@/lib/services/subscriptions";
import type {
  AddHospitalBedInput,
  UpdateHospitalBedInput,
  UpdateWardPriceInput,
} from "@/lib/validators/hospital-dashboard";

export interface HospitalOverviewData {
  hospitalId: string;
  hospitalName: string;
  staffCount: number;
  doctorCount: number;
  receptionistCount: number;
  pharmacyCount: number;
  patientsCount: number;
  availableBeds: number;
  occupiedBeds: number;
  totalBeds: number;
  todayRevenue: number;
  hasIcu: boolean;
  activeCodesCount: number;
}

export interface HospitalStaffMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "DOCTOR" | "RECEPTIONIST" | "PHARMACY";
  isActive: boolean;
  createdAt: string;
  detail: string;
}

export interface HospitalInviteCodeView {
  id: string;
  code: string;
  role: "DOCTOR" | "RECEPTIONIST" | "PHARMACY";
  status: "ACTIVE" | "USED" | "EXPIRED" | "DISABLED";
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  usedAt: string | null;
  usedByName: string | null;
  createdAt: string;
}

export interface HospitalWardSummary {
  wardType: BedType;
  wardLabel: string;
  pricePerDay: number;
  totalCount: number;
  availableCount: number;
  occupiedCount: number;
  maintenanceCount: number;
}

export interface HospitalBedRow {
  id: string;
  bedNumber: string;
  wardType: BedType;
  wardLabel: string;
  pricePerDay: number;
  status: BedStatus;
  updatedAt: string;
}

const DEFAULT_WARD_LABELS: Record<BedType, string> = {
  GENERAL: "General Ward",
  SEMI_PRIVATE: "Semi-Private Ward",
  PRIVATE: "Private Room",
  EMERGENCY: "Emergency Ward",
  ICU: "ICU Ward",
};

const ROLE_CODE_PREFIX: Record<"DOCTOR" | "RECEPTIONIST" | "PHARMACY", string> = {
  DOCTOR: "DOC",
  RECEPTIONIST: "REC",
  PHARMACY: "PHM",
};

export async function getHospitalOverview(
  hospitalId: string
): Promise<HospitalOverviewData> {
  const sub = await getHospitalSubscriptionState(hospitalId);
  const hasIcu = sub.hasIcu;
  const now = new Date();
  const todayKey = getHospitalDateKey(now);
  const startOfDay = new Date(`${todayKey}T00:00:00.000+05:30`);
  const endOfDay = new Date(`${todayKey}T23:59:59.999+05:30`);

  const bedWhere = {
    hospitalId,
    ...(hasIcu ? {} : { wardType: { not: BedType.ICU } }),
  };

  const [
    doctorCount,
    receptionistCount,
    pharmacyCount,
    distinctAppointmentPatients,
    distinctBookingPatients,
    distinctBillPatients,
    availableBeds,
    occupiedBeds,
    totalBeds,
    todayPayments,
    activeCodesCount,
  ] = await Promise.all([
    prisma.doctorProfile.count({
      where: { hospitalId, user: { isActive: true } },
    }),
    prisma.staffProfile.count({
      where: { hospitalId, department: "RECEPTION", user: { isActive: true } },
    }),
    prisma.staffProfile.count({
      where: { hospitalId, department: "PHARMACY", user: { isActive: true } },
    }),
    prisma.appointment.findMany({
      where: { hospitalId },
      distinct: ["patientId"],
      select: { patientId: true },
    }),
    prisma.bedBooking.findMany({
      where: { hospitalId },
      distinct: ["patientId"],
      select: { patientId: true },
    }),
    prisma.bill.findMany({
      where: { hospitalId },
      distinct: ["patientId"],
      select: { patientId: true },
    }),
    prisma.hospitalBed.count({
      where: { ...bedWhere, status: BedStatus.AVAILABLE },
    }),
    prisma.hospitalBed.count({
      where: { ...bedWhere, status: BedStatus.OCCUPIED },
    }),
    prisma.hospitalBed.count({ where: bedWhere }),
    prisma.payment.aggregate({
      where: {
        hospitalId,
        paidAt: { gte: startOfDay, lte: endOfDay },
      },
      _sum: { amount: true },
    }),
    prisma.hospitalInviteCode.count({
      where: {
        hospitalId,
        isActive: true,
        usedCount: { lt: 1 },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
  ]);

  const patientIds = new Set<string>();
  for (const row of distinctAppointmentPatients) patientIds.add(row.patientId);
  for (const row of distinctBookingPatients) patientIds.add(row.patientId);
  for (const row of distinctBillPatients) patientIds.add(row.patientId);

  return {
    hospitalId,
    hospitalName: sub.hospitalName,
    staffCount: doctorCount + receptionistCount + pharmacyCount,
    doctorCount,
    receptionistCount,
    pharmacyCount,
    patientsCount: patientIds.size,
    availableBeds,
    occupiedBeds,
    totalBeds,
    todayRevenue: Number(todayPayments._sum.amount ?? 0),
    hasIcu,
    activeCodesCount,
  };
}

export async function listHospitalStaffAndCodes(hospitalId: string): Promise<{
  staff: HospitalStaffMember[];
  codes: HospitalInviteCodeView[];
}> {
  const [doctors, staffProfiles, rawCodes] = await Promise.all([
    prisma.doctorProfile.findMany({
      where: { hospitalId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            isActive: true,
            createdAt: true,
          },
        },
      },
      orderBy: { user: { createdAt: "desc" } },
    }),
    prisma.staffProfile.findMany({
      where: { hospitalId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            isActive: true,
            createdAt: true,
          },
        },
      },
      orderBy: { user: { createdAt: "desc" } },
    }),
    prisma.hospitalInviteCode.findMany({
      where: { hospitalId },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const usedUserIds = rawCodes
    .map((c) => c.usedByUserId)
    .filter((id): id is string => Boolean(id));
  const usedUsers =
    usedUserIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: usedUserIds } },
          select: { id: true, name: true },
        })
      : [];
  const usedUserNameMap = new Map(usedUsers.map((u) => [u.id, u.name]));

  const now = new Date();
  const staff: HospitalStaffMember[] = [
    ...doctors.map((d) => ({
      id: d.user.id,
      name: d.user.name,
      email: d.user.email,
      phone: d.user.phone,
      role: "DOCTOR" as const,
      isActive: d.user.isActive,
      createdAt: d.user.createdAt.toISOString(),
      detail: `${d.specialization} · ${d.qualification}`,
    })),
    ...staffProfiles
      .filter((s) => s.user.role === "RECEPTIONIST" || s.user.role === "PHARMACY")
      .map((s) => ({
        id: s.user.id,
        name: s.user.name,
        email: s.user.email,
        phone: s.user.phone,
        role: s.user.role as "RECEPTIONIST" | "PHARMACY",
        isActive: s.user.isActive,
        createdAt: s.user.createdAt.toISOString(),
        detail: s.department === "RECEPTION" ? "Front Desk & Billing" : "Pharmacy",
      })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const codes: HospitalInviteCodeView[] = rawCodes
    .filter(
      (c) =>
        c.role === Role.DOCTOR ||
        c.role === Role.RECEPTIONIST ||
        c.role === Role.PHARMACY
    )
    .map((c) => {
      const isUsed = c.usedCount >= c.maxUses;
      const isExpired = Boolean(c.expiresAt && c.expiresAt <= now);
      const status: HospitalInviteCodeView["status"] = !c.isActive
        ? "DISABLED"
        : isUsed
          ? "USED"
          : isExpired
            ? "EXPIRED"
            : "ACTIVE";

      return {
        id: c.id,
        code: c.code,
        role: c.role as "DOCTOR" | "RECEPTIONIST" | "PHARMACY",
        status,
        maxUses: c.maxUses,
        usedCount: c.usedCount,
        expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
        usedAt: c.usedAt ? c.usedAt.toISOString() : null,
        usedByName: c.usedByUserId
          ? (usedUserNameMap.get(c.usedByUserId) ?? null)
          : null,
        createdAt: c.createdAt.toISOString(),
      };
    });

  return { staff, codes };
}

export async function generateSingleUseStaffCode(params: {
  hospitalId: string;
  createdById: string;
  role: "DOCTOR" | "RECEPTIONIST" | "PHARMACY";
}): Promise<HospitalInviteCodeView> {
  const prefix = ROLE_CODE_PREFIX[params.role];
  const token = randomBytes(3).toString("hex").toUpperCase();
  const code = `CX-${prefix}-${token}`;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  const created = await prisma.hospitalInviteCode.create({
    data: {
      code,
      hospitalId: params.hospitalId,
      role: params.role as Role,
      maxUses: 1,
      usedCount: 0,
      expiresAt,
      isActive: true,
      createdById: params.createdById,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: params.createdById,
      actorRole: Role.HOSPITAL,
      action: "HOSPITAL_STAFF_CODE_GENERATED",
      entityType: "HospitalInviteCode",
      entityId: created.id,
      metadata: {
        hospitalId: params.hospitalId,
        code: created.code,
        role: params.role,
        expiresAt: expiresAt.toISOString(),
      },
    },
  });

  return {
    id: created.id,
    code: created.code,
    role: params.role,
    status: "ACTIVE",
    maxUses: 1,
    usedCount: 0,
    expiresAt: expiresAt.toISOString(),
    usedAt: null,
    usedByName: null,
    createdAt: created.createdAt.toISOString(),
  };
}

async function assertStaffBelongsToHospital(
  hospitalId: string,
  targetUserId: string
): Promise<{ id: string; role: Role }> {
  const [doctor, staff] = await Promise.all([
    prisma.doctorProfile.findFirst({
      where: { userId: targetUserId, hospitalId },
      select: { userId: true },
    }),
    prisma.staffProfile.findFirst({
      where: { userId: targetUserId, hospitalId },
      select: { userId: true },
    }),
  ]);

  if (!doctor && !staff) {
    throw new Error("STAFF_NOT_FOUND");
  }

  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, role: true },
  });

  if (!user) throw new Error("STAFF_NOT_FOUND");
  return user;
}

export async function setHospitalStaffActiveState(params: {
  hospitalId: string;
  actorUserId: string;
  targetUserId: string;
  isActive: boolean;
}): Promise<void> {
  if (params.actorUserId === params.targetUserId) {
    throw new Error("CANNOT_MODIFY_SELF");
  }

  const target = await assertStaffBelongsToHospital(
    params.hospitalId,
    params.targetUserId
  );

  await prisma.user.update({
    where: { id: target.id },
    data: { isActive: params.isActive },
  });

  if (!params.isActive) {
    await revokeAllUserSessions(target.id);
  }

  await prisma.auditLog.create({
    data: {
      actorId: params.actorUserId,
      actorRole: Role.HOSPITAL,
      action: params.isActive
        ? "HOSPITAL_STAFF_ENABLED"
        : "HOSPITAL_STAFF_DISABLED",
      entityType: "User",
      entityId: target.id,
      metadata: { hospitalId: params.hospitalId, role: target.role },
    },
  });
}

export async function listHospitalBedsForManager(hospitalId: string): Promise<{
  hasIcu: boolean;
  wards: HospitalWardSummary[];
  beds: HospitalBedRow[];
}> {
  const sub = await getHospitalSubscriptionState(hospitalId);
  const hasIcu = sub.hasIcu;

  const beds = await prisma.hospitalBed.findMany({
    where: {
      hospitalId,
      ...(hasIcu ? {} : { wardType: { not: BedType.ICU } }),
    },
    orderBy: [{ wardType: "asc" }, { bedNumber: "asc" }],
  });

  const wardMap = new Map<BedType, HospitalWardSummary>();
  for (const bed of beds) {
    const existing = wardMap.get(bed.wardType);
    if (!existing) {
      wardMap.set(bed.wardType, {
        wardType: bed.wardType,
        wardLabel: bed.wardLabel,
        pricePerDay: bed.pricePerDay,
        totalCount: 1,
        availableCount: bed.status === BedStatus.AVAILABLE ? 1 : 0,
        occupiedCount: bed.status === BedStatus.OCCUPIED ? 1 : 0,
        maintenanceCount: bed.status === BedStatus.MAINTENANCE ? 1 : 0,
      });
    } else {
      existing.totalCount += 1;
      if (bed.status === BedStatus.AVAILABLE) existing.availableCount += 1;
      else if (bed.status === BedStatus.OCCUPIED) existing.occupiedCount += 1;
      else existing.maintenanceCount += 1;
    }
  }

  return {
    hasIcu,
    wards: Array.from(wardMap.values()),
    beds: beds.map((b) => ({
      id: b.id,
      bedNumber: b.bedNumber,
      wardType: b.wardType,
      wardLabel: b.wardLabel,
      pricePerDay: b.pricePerDay,
      status: b.status,
      updatedAt: b.updatedAt.toISOString(),
    })),
  };
}

async function syncCategoryBedCountersTx(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  hospitalId: string,
  wardType: BedType,
  fallbackLabel: string,
  fallbackPrice: number
): Promise<string> {
  const rows = await tx.hospitalBed.findMany({
    where: { hospitalId, wardType },
    select: { status: true, pricePerDay: true, wardLabel: true },
  });

  const totalCount = rows.length;
  const occupiedCount = rows.filter((r) => r.status === BedStatus.OCCUPIED).length;
  const maintenanceCount = rows.filter(
    (r) => r.status === BedStatus.MAINTENANCE
  ).length;
  const pricePerDay = rows[0]?.pricePerDay ?? fallbackPrice;
  const wardLabel = rows[0]?.wardLabel ?? fallbackLabel;

  const overallStatus =
    totalCount > occupiedCount + maintenanceCount
      ? BedStatus.AVAILABLE
      : maintenanceCount === totalCount && totalCount > 0
        ? BedStatus.MAINTENANCE
        : BedStatus.OCCUPIED;

  const cat = await tx.bed.upsert({
    where: { hospitalId_type: { hospitalId, type: wardType } },
    update: {
      ward: wardLabel,
      pricePerDay,
      totalCount,
      occupiedCount,
      maintenanceCount,
      status: overallStatus,
    },
    create: {
      hospitalId,
      bedNumber: wardType,
      ward: wardLabel,
      type: wardType,
      pricePerDay,
      totalCount,
      occupiedCount,
      maintenanceCount,
      status: overallStatus,
    },
    select: { id: true },
  });

  return cat.id;
}

export async function addHospitalBed(params: {
  hospitalId: string;
  actorUserId: string;
  input: AddHospitalBedInput;
}): Promise<HospitalBedRow> {
  const sub = await getHospitalSubscriptionState(params.hospitalId);
  if (params.input.wardType === "ICU" && !sub.hasIcu) {
    throw new Error("ICU_MODULE_LOCKED");
  }

  const wardType = params.input.wardType as BedType;
  const wardLabel =
    params.input.wardLabel?.trim() || DEFAULT_WARD_LABELS[wardType];

  const created = await prisma.$transaction(async (tx) => {
    const cat = await tx.bed.upsert({
      where: {
        hospitalId_type: { hospitalId: params.hospitalId, type: wardType },
      },
      update: {},
      create: {
        hospitalId: params.hospitalId,
        bedNumber: wardType,
        ward: wardLabel,
        type: wardType,
        pricePerDay: params.input.pricePerDay,
        totalCount: 0,
        occupiedCount: 0,
        maintenanceCount: 0,
        status: BedStatus.AVAILABLE,
      },
      select: { id: true },
    });

    const bed = await tx.hospitalBed.create({
      data: {
        hospitalId: params.hospitalId,
        categoryBedId: cat.id,
        bedNumber: params.input.bedNumber,
        wardType,
        wardLabel,
        pricePerDay: params.input.pricePerDay,
        status: BedStatus.AVAILABLE,
      },
    });

    await syncCategoryBedCountersTx(
      tx,
      params.hospitalId,
      wardType,
      wardLabel,
      params.input.pricePerDay
    );

    return bed;
  });

  invalidateHospitalEntitlements(params.hospitalId);

  return {
    id: created.id,
    bedNumber: created.bedNumber,
    wardType: created.wardType,
    wardLabel: created.wardLabel,
    pricePerDay: created.pricePerDay,
    status: created.status,
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateHospitalBed(params: {
  hospitalId: string;
  actorUserId: string;
  input: UpdateHospitalBedInput;
}): Promise<HospitalBedRow> {
  const sub = await getHospitalSubscriptionState(params.hospitalId);
  const existing = await prisma.hospitalBed.findFirst({
    where: { id: params.input.id, hospitalId: params.hospitalId },
  });

  if (!existing) throw new Error("BED_NOT_FOUND");
  if (
    (existing.wardType === BedType.ICU || params.input.wardType === "ICU") &&
    !sub.hasIcu
  ) {
    throw new Error("ICU_MODULE_LOCKED");
  }

  const nextWardType = (params.input.wardType ?? existing.wardType) as BedType;
  const nextWardLabel =
    params.input.wardLabel?.trim() || existing.wardLabel || DEFAULT_WARD_LABELS[nextWardType];
  const nextPrice = params.input.pricePerDay ?? existing.pricePerDay;

  const updated = await prisma.$transaction(async (tx) => {
    const bed = await tx.hospitalBed.update({
      where: { id: existing.id },
      data: {
        wardType: nextWardType,
        wardLabel: nextWardLabel,
        bedNumber: params.input.bedNumber ?? existing.bedNumber,
        pricePerDay: nextPrice,
        status: (params.input.status as BedStatus | undefined) ?? existing.status,
      },
    });

    await syncCategoryBedCountersTx(
      tx,
      params.hospitalId,
      existing.wardType,
      existing.wardLabel,
      existing.pricePerDay
    );
    if (nextWardType !== existing.wardType) {
      await syncCategoryBedCountersTx(
        tx,
        params.hospitalId,
        nextWardType,
        nextWardLabel,
        nextPrice
      );
    }

    return bed;
  });

  invalidateHospitalEntitlements(params.hospitalId);

  return {
    id: updated.id,
    bedNumber: updated.bedNumber,
    wardType: updated.wardType,
    wardLabel: updated.wardLabel,
    pricePerDay: updated.pricePerDay,
    status: updated.status,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function updateHospitalWardPricing(params: {
  hospitalId: string;
  input: UpdateWardPriceInput;
}): Promise<void> {
  const sub = await getHospitalSubscriptionState(params.hospitalId);
  if (params.input.wardType === "ICU" && !sub.hasIcu) {
    throw new Error("ICU_MODULE_LOCKED");
  }

  const wardType = params.input.wardType as BedType;
  const wardLabel =
    params.input.wardLabel?.trim() || DEFAULT_WARD_LABELS[wardType];

  await prisma.$transaction(async (tx) => {
    await tx.hospitalBed.updateMany({
      where: { hospitalId: params.hospitalId, wardType },
      data: {
        pricePerDay: params.input.pricePerDay,
        ...(params.input.wardLabel?.trim() ? { wardLabel } : {}),
      },
    });

    await syncCategoryBedCountersTx(
      tx,
      params.hospitalId,
      wardType,
      wardLabel,
      params.input.pricePerDay
    );
  });

  invalidateHospitalEntitlements(params.hospitalId);
}
