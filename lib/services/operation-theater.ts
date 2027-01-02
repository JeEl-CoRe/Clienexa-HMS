import { randomBytes } from "node:crypto";
import { BED_CATEGORY_MAP, deriveBedCategoryStatus, type BedCategoryType } from "@/lib/beds";
import { prisma } from "@/lib/db";
import { ensurePendingBillForOtBookingTx } from "@/lib/services/billing";
import {
  getHospitalSubscriptionState,
  invalidateHospitalEntitlements,
} from "@/lib/services/subscriptions";
import type {
  CreateDoctorOtRequestInput,
  CreateReceptionistOtBookingInput,
  DoctorCompleteOtInput,
  OtBookingActionInput,
  UpdateOtRoomInput,
} from "@/lib/validators/ot";
import {
  BedBookingPriority,
  BedBookingStatus,
  BedBookingType,
  BedStatus,
  BedType,
  OtBookingStatus,
  OtRoomStatus,
  OtUrgency,
  PrescriptionStatus,
  Prisma,
  Role,
} from "@/lib/generated/prisma/client";

const ACTIVE_OT_STATUSES: OtBookingStatus[] = [
  OtBookingStatus.SCHEDULED,
  OtBookingStatus.PRE_OP_READY,
  OtBookingStatus.IN_SURGERY,
];

const ACTIVE_BED_STATUSES: BedBookingStatus[] = [
  BedBookingStatus.BOOKED,
  BedBookingStatus.OCCUPIED,
];

function buildOtNumber(): string {
  const year = new Date().getUTCFullYear();
  const token = randomBytes(2).toString("hex").toUpperCase();
  return `OT-${year}-${token}`;
}

function buildPostOpBookingNumber(isIcu: boolean): string {
  const year = new Date().getUTCFullYear();
  const token = randomBytes(2).toString("hex").toUpperCase();
  return `${isIcu ? "ICU" : "BED"}-${year}-${token}`;
}

async function syncLegacyBedCategoryCounterTx(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  wardType: BedType
): Promise<void> {
  const counts = await tx.hospitalBed.groupBy({
    by: ["status"],
    where: { hospitalId, wardType },
    _count: { _all: true },
  });
  let totalCount = 0;
  let occupiedCount = 0;
  let maintenanceCount = 0;
  for (const row of counts) {
    totalCount += row._count._all;
    if (row.status === BedStatus.OCCUPIED) occupiedCount += row._count._all;
    if (row.status === BedStatus.MAINTENANCE)
      maintenanceCount += row._count._all;
  }
  const existing = await tx.bed.findUnique({
    where: { hospitalId_type: { hospitalId, type: wardType } },
    select: { id: true },
  });
  if (!existing) return;
  const derivedStatus = deriveBedCategoryStatus({
    totalCount,
    occupiedCount,
    maintenanceCount,
  }) as BedStatus;
  await tx.bed.update({
    where: { id: existing.id },
    data: { totalCount, occupiedCount, maintenanceCount, status: derivedStatus },
  });
}

export interface OtRoomView {
  id: string;
  roomNumber: string;
  name: string;
  baseRate: number;
  sterilizationMinutes: number;
  status: "AVAILABLE" | "IN_SURGERY" | "STERILIZING" | "MAINTENANCE";
  sterilizingUntil: string | null;
  activeSurgeryOtNumber: string | null;
  activeSurgeryProcedure: string | null;
}

export interface OtBookingView {
  id: string;
  otNumber: string;
  procedureName: string;
  urgency: "PLANNED" | "EMERGENCY";
  status:
    | "REQUESTED"
    | "SCHEDULED"
    | "PRE_OP_READY"
    | "IN_SURGERY"
    | "COMPLETED"
    | "CANCELLED";
  scheduledStart: string | null;
  scheduledEnd: string | null;
  estimatedMinutes: number;
  anesthetistName: string | null;
  otTeamNotes: string | null;
  preOpNotes: string | null;
  preOpVitalsChecked: boolean;
  preOpConsentSigned: boolean;
  preOpMedsReady: boolean;
  pharmacyPreOpStatus: "DISPENSED" | "PENDING" | "NONE";
  actualStartAt: string | null;
  actualEndAt: string | null;
  operativeNotes: string | null;
  otRoomFee: number;
  surgeonFee: number;
  anesthetistFee: number;
  sourceBedBookingId: string | null;
  postOpBedBookingId: string | null;
  patient: {
    id: string;
    name: string;
    phone: string | null;
    email: string;
  };
  doctor: {
    id: string;
    name: string;
    specialization: string;
  };
  otRoom: {
    id: string;
    roomNumber: string;
    name: string;
    sterilizationMinutes: number;
  } | null;
  postOpBed: {
    id: string;
    bedNumber: string;
    wardType: string;
    wardLabel: string;
    pricePerDay: number;
  } | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface OtPostOpBedOption {
  id: string;
  bedNumber: string;
  wardType: string;
  wardLabel: string;
  pricePerDay: number;
}

export interface OtDashboardPayload {
  rooms: OtRoomView[];
  bookings: OtBookingView[];
  postOpBeds: OtPostOpBedOption[];
  doctors: Array<{ id: string; name: string; specialization: string }>;
  patients: Array<{ id: string; name: string; phone: string | null; email: string }>;
  summary: {
    totalRooms: number;
    availableRooms: number;
    inSurgeryRooms: number;
    sterilizingRooms: number;
    requestedCount: number;
    scheduledCount: number;
    inSurgeryCount: number;
    completedCount: number;
  };
  hasBedBooking: boolean;
  hasIcu: boolean;
}

const OT_BOOKING_INCLUDE = {
  patient: { select: { id: true, name: true, phone: true, email: true } },
  doctor: {
    select: {
      id: true,
      specialization: true,
      user: { select: { name: true } },
    },
  },
  otRoom: {
    select: {
      id: true,
      roomNumber: true,
      name: true,
      sterilizationMinutes: true,
    },
  },
  postOpBed: {
    select: {
      id: true,
      bedNumber: true,
      wardType: true,
      wardLabel: true,
      pricePerDay: true,
    },
  },
} satisfies Prisma.OtBookingInclude;

type OtBookingWithInclude = Prisma.OtBookingGetPayload<{
  include: typeof OT_BOOKING_INCLUDE;
}>;

function formatOtBookingRow(
  row: OtBookingWithInclude,
  pharmacyStatusByPatient: Map<string, "DISPENSED" | "PENDING" | "NONE">
): OtBookingView {
  return {
    id: row.id,
    otNumber: row.otNumber,
    procedureName: row.procedureName,
    urgency: row.urgency,
    status: row.status,
    scheduledStart: row.scheduledStart ? row.scheduledStart.toISOString() : null,
    scheduledEnd: row.scheduledEnd ? row.scheduledEnd.toISOString() : null,
    estimatedMinutes: row.estimatedMinutes,
    anesthetistName: row.anesthetistName,
    otTeamNotes: row.otTeamNotes,
    preOpNotes: row.preOpNotes,
    preOpVitalsChecked: row.preOpVitalsChecked,
    preOpConsentSigned: row.preOpConsentSigned,
    preOpMedsReady: row.preOpMedsReady,
    pharmacyPreOpStatus: pharmacyStatusByPatient.get(row.patientId) ?? "NONE",
    actualStartAt: row.actualStartAt ? row.actualStartAt.toISOString() : null,
    actualEndAt: row.actualEndAt ? row.actualEndAt.toISOString() : null,
    operativeNotes: row.operativeNotes,
    otRoomFee: row.otRoomFee,
    surgeonFee: row.surgeonFee,
    anesthetistFee: row.anesthetistFee,
    sourceBedBookingId: row.sourceBedBookingId,
    postOpBedBookingId: row.postOpBedBookingId,
    patient: row.patient,
    doctor: {
      id: row.doctor.id,
      name: row.doctor.user.name,
      specialization: row.doctor.specialization,
    },
    otRoom: row.otRoom,
    postOpBed: row.postOpBed,
    cancelReason: row.cancelReason,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Automatically returns any OT room whose sterilization buffer has elapsed back to AVAILABLE.
 */
async function syncExpiredSterilizationsTx(
  tx: Prisma.TransactionClient,
  hospitalId: string
): Promise<void> {
  await tx.otRoom.updateMany({
    where: {
      hospitalId,
      status: OtRoomStatus.STERILIZING,
      sterilizingUntil: { lte: new Date() },
    },
    data: {
      status: OtRoomStatus.AVAILABLE,
      sterilizingUntil: null,
    },
  });
}

async function assertNoOtConflictTx(
  tx: Prisma.TransactionClient,
  params: {
    hospitalId: string;
    otRoomId: string;
    doctorId: string;
    scheduledStart: Date;
    scheduledEnd: Date;
    sterilizationMinutes: number;
    excludeBookingId?: string;
  }
): Promise<void> {
  const bufferMs = Math.max(0, params.sterilizationMinutes) * 60_000;
  const proposedBufferedEnd = new Date(
    params.scheduledEnd.getTime() + bufferMs
  );

  const [roomActive, surgeonActive] = await Promise.all([
    tx.otBooking.findMany({
      where: {
        hospitalId: params.hospitalId,
        otRoomId: params.otRoomId,
        status: { in: ACTIVE_OT_STATUSES },
        scheduledStart: { not: null },
        scheduledEnd: { not: null },
        ...(params.excludeBookingId
          ? { id: { not: params.excludeBookingId } }
          : {}),
      },
      select: {
        id: true,
        otNumber: true,
        scheduledStart: true,
        scheduledEnd: true,
      },
    }),
    tx.otBooking.findMany({
      where: {
        hospitalId: params.hospitalId,
        doctorId: params.doctorId,
        status: { in: ACTIVE_OT_STATUSES },
        scheduledStart: { not: null },
        scheduledEnd: { not: null },
        ...(params.excludeBookingId
          ? { id: { not: params.excludeBookingId } }
          : {}),
      },
      select: {
        id: true,
        otNumber: true,
        scheduledStart: true,
        scheduledEnd: true,
      },
    }),
  ]);

  for (const existing of roomActive) {
    if (!existing.scheduledStart || !existing.scheduledEnd) continue;
    const existingBufferedEnd = new Date(
      existing.scheduledEnd.getTime() + bufferMs
    );
    if (
      params.scheduledStart < existingBufferedEnd &&
      proposedBufferedEnd > existing.scheduledStart
    ) {
      throw new Error("OT_ROOM_CONFLICT");
    }
  }

  for (const existing of surgeonActive) {
    if (!existing.scheduledStart || !existing.scheduledEnd) continue;
    if (
      params.scheduledStart < existing.scheduledEnd &&
      params.scheduledEnd > existing.scheduledStart
    ) {
      throw new Error("SURGEON_SLOT_CONFLICT");
    }
  }
}

async function resolvePreOpPharmacyStatusMap(
  hospitalId: string,
  patientIds: string[]
): Promise<Map<string, "DISPENSED" | "PENDING" | "NONE">> {
  const result = new Map<string, "DISPENSED" | "PENDING" | "NONE">();
  if (patientIds.length === 0) return result;

  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const prescriptions = await prisma.prescription.findMany({
    where: {
      hospitalId,
      patientId: { in: patientIds },
      createdAt: { gte: since },
    },
    orderBy: { createdAt: "desc" },
    select: { patientId: true, status: true },
  });

  for (const rx of prescriptions) {
    const current = result.get(rx.patientId);
    if (current) continue; // latest prescription wins
    result.set(
      rx.patientId,
      rx.status === PrescriptionStatus.DISPENSED ? "DISPENSED" : "PENDING"
    );
  }
  return result;
}

export async function getHospitalOtDashboard(
  hospitalId: string
): Promise<OtDashboardPayload> {
  const sub = await getHospitalSubscriptionState(hospitalId);

  await prisma.$transaction(async (tx) => {
    await syncExpiredSterilizationsTx(tx, hospitalId);
  });

  const allowedPostOpWardTypes: BedType[] = [
    ...(sub.hasBedBooking
      ? [BedType.GENERAL, BedType.SEMI_PRIVATE, BedType.PRIVATE]
      : []),
    ...(sub.hasIcu ? [BedType.ICU] : []),
  ];

  const [rooms, bookings, postOpBeds, doctors, appointmentPatients, bedPatients] =
    await Promise.all([
      prisma.otRoom.findMany({
        where: { hospitalId },
        orderBy: { roomNumber: "asc" },
      }),
      prisma.otBooking.findMany({
        where: { hospitalId },
        include: OT_BOOKING_INCLUDE,
        orderBy: [{ createdAt: "desc" }],
        take: 150,
      }),
      allowedPostOpWardTypes.length > 0
        ? prisma.hospitalBed.findMany({
            where: {
              hospitalId,
              wardType: { in: allowedPostOpWardTypes },
              status: BedStatus.AVAILABLE,
            },
            orderBy: [{ wardType: "asc" }, { bedNumber: "asc" }],
            select: {
              id: true,
              bedNumber: true,
              wardType: true,
              wardLabel: true,
              pricePerDay: true,
            },
          })
        : Promise.resolve([]),
      prisma.doctorProfile.findMany({
        where: { hospitalId, user: { isActive: true } },
        select: {
          id: true,
          specialization: true,
          user: { select: { name: true } },
        },
        orderBy: { user: { name: "asc" } },
      }),
      prisma.appointment.findMany({
        where: { hospitalId },
        distinct: ["patientId"],
        select: {
          patient: { select: { id: true, name: true, phone: true, email: true } },
        },
        take: 200,
      }),
      prisma.bedBooking.findMany({
        where: { hospitalId },
        distinct: ["patientId"],
        select: {
          patient: { select: { id: true, name: true, phone: true, email: true } },
        },
        take: 200,
      }),
    ]);

  const patientMap = new Map<
    string,
    { id: string; name: string; phone: string | null; email: string }
  >();
  for (const row of [...appointmentPatients, ...bedPatients]) {
    patientMap.set(row.patient.id, row.patient);
  }

  const pharmacyMap = await resolvePreOpPharmacyStatusMap(
    hospitalId,
    Array.from(new Set(bookings.map((b) => b.patientId)))
  );

  const inSurgeryByRoom = new Map<
    string,
    { otNumber: string; procedureName: string }
  >();
  for (const b of bookings) {
    if (b.status === OtBookingStatus.IN_SURGERY && b.otRoomId) {
      inSurgeryByRoom.set(b.otRoomId, {
        otNumber: b.otNumber,
        procedureName: b.procedureName,
      });
    }
  }

  const formattedRooms: OtRoomView[] = rooms.map((r) => {
    const active = inSurgeryByRoom.get(r.id);
    return {
      id: r.id,
      roomNumber: r.roomNumber,
      name: r.name,
      baseRate: r.baseRate,
      sterilizationMinutes: r.sterilizationMinutes,
      status: r.status,
      sterilizingUntil: r.sterilizingUntil
        ? r.sterilizingUntil.toISOString()
        : null,
      activeSurgeryOtNumber: active?.otNumber ?? null,
      activeSurgeryProcedure: active?.procedureName ?? null,
    };
  });

  const formattedBookings = bookings.map((b) =>
    formatOtBookingRow(b, pharmacyMap)
  );

  return {
    rooms: formattedRooms,
    bookings: formattedBookings,
    postOpBeds,
    doctors: doctors.map((d) => ({
      id: d.id,
      name: d.user.name,
      specialization: d.specialization,
    })),
    patients: Array.from(patientMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    ),
    summary: {
      totalRooms: formattedRooms.length,
      availableRooms: formattedRooms.filter((r) => r.status === "AVAILABLE")
        .length,
      inSurgeryRooms: formattedRooms.filter((r) => r.status === "IN_SURGERY")
        .length,
      sterilizingRooms: formattedRooms.filter((r) => r.status === "STERILIZING")
        .length,
      requestedCount: formattedBookings.filter((b) => b.status === "REQUESTED")
        .length,
      scheduledCount: formattedBookings.filter(
        (b) => b.status === "SCHEDULED" || b.status === "PRE_OP_READY"
      ).length,
      inSurgeryCount: formattedBookings.filter((b) => b.status === "IN_SURGERY")
        .length,
      completedCount: formattedBookings.filter((b) => b.status === "COMPLETED")
        .length,
    },
    hasBedBooking: sub.hasBedBooking,
    hasIcu: sub.hasIcu,
  };
}

export async function listDoctorOtBookings(params: {
  hospitalId: string;
  doctorProfileId: string;
}): Promise<OtBookingView[]> {
  const rows = await prisma.otBooking.findMany({
    where: {
      hospitalId: params.hospitalId,
      doctorId: params.doctorProfileId,
    },
    include: OT_BOOKING_INCLUDE,
    orderBy: [{ createdAt: "desc" }],
    take: 80,
  });

  const pharmacyMap = await resolvePreOpPharmacyStatusMap(
    params.hospitalId,
    Array.from(new Set(rows.map((r) => r.patientId)))
  );

  return rows.map((r) => formatOtBookingRow(r, pharmacyMap));
}

export async function createDoctorOtRequest(params: {
  hospitalId: string;
  doctorProfileId: string;
  doctorUserId: string;
  input: CreateDoctorOtRequestInput;
}): Promise<OtBookingView> {
  const created = await prisma.$transaction(async (tx) => {
    const patient = await tx.user.findFirst({
      where: {
        id: params.input.patientId,
        role: Role.PATIENT,
        isActive: true,
      },
      select: { id: true },
    });
    if (!patient) throw new Error("PATIENT_NOT_FOUND");

    // Verify default OT fee from hospital bill settings or first OT room
    const [billSetting, firstRoom] = await Promise.all([
      tx.billSetting.findUnique({
        where: { hospitalId: params.hospitalId },
        select: { defaultOtRate: true },
      }),
      tx.otRoom.findFirst({
        where: { hospitalId: params.hospitalId },
        orderBy: { roomNumber: "asc" },
        select: { baseRate: true },
      }),
    ]);

    const defaultOtFee =
      billSetting?.defaultOtRate ?? firstRoom?.baseRate ?? 15000;

    let scheduledStart: Date | null = null;
    let scheduledEnd: Date | null = null;
    if (params.input.preferredStart) {
      const parsedStart = new Date(params.input.preferredStart);
      if (!Number.isNaN(parsedStart.getTime())) {
        scheduledStart = parsedStart;
        scheduledEnd = new Date(
          parsedStart.getTime() + params.input.estimatedMinutes * 60_000
        );
      }
    }

    // If sourceBedBookingId is omitted, detect whether patient already has an active bed in this hospital
    let sourceBedBookingId = params.input.sourceBedBookingId || null;
    if (!sourceBedBookingId) {
      const activeBed = await tx.bedBooking.findFirst({
        where: {
          hospitalId: params.hospitalId,
          patientId: patient.id,
          status: { in: ACTIVE_BED_STATUSES },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      sourceBedBookingId = activeBed?.id ?? null;
    }

    const row = await tx.otBooking.create({
      data: {
        otNumber: buildOtNumber(),
        hospitalId: params.hospitalId,
        patientId: patient.id,
        doctorId: params.doctorProfileId,
        appointmentId: params.input.appointmentId || null,
        sourceBedBookingId,
        procedureName: params.input.procedureName,
        urgency: params.input.urgency as OtUrgency,
        status: OtBookingStatus.REQUESTED,
        scheduledStart,
        scheduledEnd,
        estimatedMinutes: params.input.estimatedMinutes,
        preOpNotes: params.input.preOpNotes || null,
        otRoomFee: defaultOtFee,
        surgeonFee: params.input.surgeonFee ?? 0,
        anesthetistFee: params.input.anesthetistFee ?? 0,
        requestedById: params.doctorUserId,
      },
      include: OT_BOOKING_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.doctorUserId,
        actorRole: Role.DOCTOR,
        action: "OT_SURGERY_REQUESTED",
        entityType: "OtBooking",
        entityId: row.id,
        metadata: {
          hospitalId: params.hospitalId,
          otNumber: row.otNumber,
          procedureName: row.procedureName,
          urgency: row.urgency,
          patientId: patient.id,
        },
      },
    });

    return row;
  });

  const pharmacyMap = await resolvePreOpPharmacyStatusMap(params.hospitalId, [
    created.patientId,
  ]);
  return formatOtBookingRow(created, pharmacyMap);
}

async function validatePostOpBedEntitlementTx(
  tx: Prisma.TransactionClient,
  params: {
    hospitalId: string;
    postOpBedId: string | null | undefined;
    hasBedBooking: boolean;
    hasIcu: boolean;
  }
): Promise<string | null> {
  if (!params.postOpBedId) return null;
  const bed = await tx.hospitalBed.findFirst({
    where: {
      id: params.postOpBedId,
      hospitalId: params.hospitalId,
    },
    select: { id: true, wardType: true, status: true },
  });
  if (!bed) throw new Error("POST_OP_BED_NOT_FOUND");
  if (bed.wardType === BedType.ICU && !params.hasIcu) {
    throw new Error("POST_OP_BED_LOCKED");
  }
  if (bed.wardType !== BedType.ICU && !params.hasBedBooking) {
    throw new Error("POST_OP_BED_LOCKED");
  }
  if (bed.status !== BedStatus.AVAILABLE) {
    throw new Error("POST_OP_BED_UNAVAILABLE");
  }
  return bed.id;
}

export async function createReceptionistOtBooking(params: {
  hospitalId: string;
  receptionistUserId: string;
  input: CreateReceptionistOtBookingInput;
}): Promise<OtBookingView> {
  const sub = await getHospitalSubscriptionState(params.hospitalId);

  const created = await prisma.$transaction(async (tx) => {
    await syncExpiredSterilizationsTx(tx, params.hospitalId);

    const [patient, doctor, room] = await Promise.all([
      tx.user.findFirst({
        where: { id: params.input.patientId, role: Role.PATIENT, isActive: true },
        select: { id: true },
      }),
      tx.doctorProfile.findFirst({
        where: {
          id: params.input.doctorId,
          hospitalId: params.hospitalId,
          user: { isActive: true },
        },
        select: { id: true },
      }),
      tx.otRoom.findFirst({
        where: { id: params.input.otRoomId, hospitalId: params.hospitalId },
      }),
    ]);

    if (!patient) throw new Error("PATIENT_NOT_FOUND");
    if (!doctor) throw new Error("DOCTOR_NOT_IN_HOSPITAL");
    if (!room) throw new Error("OT_ROOM_NOT_FOUND");
    if (room.status === OtRoomStatus.MAINTENANCE) {
      throw new Error("OT_ROOM_MAINTENANCE");
    }

    const scheduledStart = new Date(params.input.scheduledStart);
    const scheduledEnd = new Date(
      scheduledStart.getTime() + params.input.estimatedMinutes * 60_000
    );

    await assertNoOtConflictTx(tx, {
      hospitalId: params.hospitalId,
      otRoomId: room.id,
      doctorId: doctor.id,
      scheduledStart,
      scheduledEnd,
      sterilizationMinutes: room.sterilizationMinutes,
    });

    const postOpBedId = await validatePostOpBedEntitlementTx(tx, {
      hospitalId: params.hospitalId,
      postOpBedId: params.input.postOpBedId,
      hasBedBooking: sub.hasBedBooking,
      hasIcu: sub.hasIcu,
    });

    const activeBed = await tx.bedBooking.findFirst({
      where: {
        hospitalId: params.hospitalId,
        patientId: patient.id,
        status: { in: ACTIVE_BED_STATUSES },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    const row = await tx.otBooking.create({
      data: {
        otNumber: buildOtNumber(),
        hospitalId: params.hospitalId,
        patientId: patient.id,
        doctorId: doctor.id,
        otRoomId: room.id,
        sourceBedBookingId: activeBed?.id ?? null,
        postOpBedId,
        procedureName: params.input.procedureName,
        urgency: params.input.urgency as OtUrgency,
        status: OtBookingStatus.SCHEDULED,
        scheduledStart,
        scheduledEnd,
        estimatedMinutes: params.input.estimatedMinutes,
        anesthetistName: params.input.anesthetistName || null,
        otTeamNotes: params.input.otTeamNotes || null,
        preOpNotes: params.input.preOpNotes || null,
        otRoomFee: params.input.otRoomFee ?? room.baseRate,
        surgeonFee: params.input.surgeonFee ?? 0,
        anesthetistFee: params.input.anesthetistFee ?? 0,
        requestedById: params.receptionistUserId,
        scheduledById: params.receptionistUserId,
      },
      include: OT_BOOKING_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.receptionistUserId,
        actorRole: Role.RECEPTIONIST,
        action: "OT_BOOKING_SCHEDULED",
        entityType: "OtBooking",
        entityId: row.id,
        metadata: {
          hospitalId: params.hospitalId,
          otNumber: row.otNumber,
          roomNumber: room.roomNumber,
          procedureName: row.procedureName,
          scheduledStart: scheduledStart.toISOString(),
        },
      },
    });

    return row;
  });

  const pharmacyMap = await resolvePreOpPharmacyStatusMap(params.hospitalId, [
    created.patientId,
  ]);
  return formatOtBookingRow(created, pharmacyMap);
}

export async function performOtBookingAction(params: {
  hospitalId: string;
  bookingId: string;
  actorUserId: string;
  actorRole: "RECEPTIONIST" | "DOCTOR";
  doctorProfileId?: string | null;
  input: OtBookingActionInput;
}): Promise<OtBookingView> {
  const sub = await getHospitalSubscriptionState(params.hospitalId);

  const updated = await prisma.$transaction(async (tx) => {
    await syncExpiredSterilizationsTx(tx, params.hospitalId);

    const existing = await tx.otBooking.findFirst({
      where: {
        id: params.bookingId,
        hospitalId: params.hospitalId,
        ...(params.actorRole === "DOCTOR" && params.doctorProfileId
          ? { doctorId: params.doctorProfileId }
          : {}),
      },
      include: { otRoom: true },
    });
    if (!existing) throw new Error("OT_BOOKING_NOT_FOUND");

    const { input } = params;

    if (input.action === "SCHEDULE") {
      if (
        existing.status !== OtBookingStatus.REQUESTED &&
        existing.status !== OtBookingStatus.SCHEDULED &&
        existing.status !== OtBookingStatus.PRE_OP_READY
      ) {
        throw new Error("INVALID_OT_TRANSITION");
      }

      const room = await tx.otRoom.findFirst({
        where: { id: input.otRoomId, hospitalId: params.hospitalId },
      });
      if (!room) throw new Error("OT_ROOM_NOT_FOUND");
      if (room.status === OtRoomStatus.MAINTENANCE) {
        throw new Error("OT_ROOM_MAINTENANCE");
      }

      const scheduledStart = new Date(input.scheduledStart);
      const scheduledEnd = new Date(
        scheduledStart.getTime() + input.estimatedMinutes * 60_000
      );

      await assertNoOtConflictTx(tx, {
        hospitalId: params.hospitalId,
        otRoomId: room.id,
        doctorId: existing.doctorId,
        scheduledStart,
        scheduledEnd,
        sterilizationMinutes: room.sterilizationMinutes,
        excludeBookingId: existing.id,
      });

      const postOpBedId = await validatePostOpBedEntitlementTx(tx, {
        hospitalId: params.hospitalId,
        postOpBedId: input.postOpBedId,
        hasBedBooking: sub.hasBedBooking,
        hasIcu: sub.hasIcu,
      });

      const nextStatus =
        existing.preOpVitalsChecked &&
        existing.preOpConsentSigned &&
        existing.preOpMedsReady
          ? OtBookingStatus.PRE_OP_READY
          : OtBookingStatus.SCHEDULED;

      const saved = await tx.otBooking.update({
        where: { id: existing.id },
        data: {
          otRoomId: room.id,
          scheduledStart,
          scheduledEnd,
          estimatedMinutes: input.estimatedMinutes,
          anesthetistName:
            input.anesthetistName !== undefined
              ? input.anesthetistName || null
              : existing.anesthetistName,
          otTeamNotes:
            input.otTeamNotes !== undefined
              ? input.otTeamNotes || null
              : existing.otTeamNotes,
          postOpBedId,
          otRoomFee: input.otRoomFee ?? room.baseRate,
          surgeonFee: input.surgeonFee ?? existing.surgeonFee,
          anesthetistFee: input.anesthetistFee ?? existing.anesthetistFee,
          status: nextStatus,
          scheduledById: params.actorUserId,
        },
        include: OT_BOOKING_INCLUDE,
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorUserId,
          actorRole: params.actorRole as Role,
          action: "OT_BOOKING_SCHEDULED",
          entityType: "OtBooking",
          entityId: saved.id,
          metadata: {
            hospitalId: params.hospitalId,
            otNumber: saved.otNumber,
            roomNumber: room.roomNumber,
            scheduledStart: scheduledStart.toISOString(),
          },
        },
      });

      return saved;
    }

    if (input.action === "CHECKLIST") {
      if (
        existing.status !== OtBookingStatus.SCHEDULED &&
        existing.status !== OtBookingStatus.PRE_OP_READY
      ) {
        throw new Error("INVALID_OT_TRANSITION");
      }
      const allReady =
        input.preOpVitalsChecked &&
        input.preOpConsentSigned &&
        input.preOpMedsReady;

      return tx.otBooking.update({
        where: { id: existing.id },
        data: {
          preOpVitalsChecked: input.preOpVitalsChecked,
          preOpConsentSigned: input.preOpConsentSigned,
          preOpMedsReady: input.preOpMedsReady,
          status: allReady
            ? OtBookingStatus.PRE_OP_READY
            : OtBookingStatus.SCHEDULED,
        },
        include: OT_BOOKING_INCLUDE,
      });
    }

    if (input.action === "START") {
      if (
        existing.status !== OtBookingStatus.SCHEDULED &&
        existing.status !== OtBookingStatus.PRE_OP_READY
      ) {
        throw new Error("INVALID_OT_TRANSITION");
      }
      if (!existing.otRoomId || !existing.otRoom) {
        throw new Error("OT_ROOM_REQUIRED");
      }
      if (existing.otRoom.status === OtRoomStatus.IN_SURGERY) {
        throw new Error("OT_ROOM_BUSY");
      }
      if (existing.otRoom.status === OtRoomStatus.STERILIZING) {
        throw new Error("OT_ROOM_STERILIZING");
      }
      if (existing.otRoom.status === OtRoomStatus.MAINTENANCE) {
        throw new Error("OT_ROOM_MAINTENANCE");
      }

      const now = new Date();
      const lockedRoom = await tx.otRoom.updateMany({
        where: {
          id: existing.otRoomId,
          hospitalId: params.hospitalId,
          status: OtRoomStatus.AVAILABLE,
        },
        data: { status: OtRoomStatus.IN_SURGERY },
      });
      if (lockedRoom.count !== 1) {
        throw new Error("OT_ROOM_BUSY");
      }

      const saved = await tx.otBooking.update({
        where: { id: existing.id },
        data: {
          status: OtBookingStatus.IN_SURGERY,
          actualStartAt: now,
          ...(input.notes
            ? {
                otTeamNotes: existing.otTeamNotes
                  ? `${existing.otTeamNotes}\nStart: ${input.notes}`
                  : `Start: ${input.notes}`,
              }
            : {}),
        },
        include: OT_BOOKING_INCLUDE,
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorUserId,
          actorRole: params.actorRole as Role,
          action: "OT_SURGERY_STARTED",
          entityType: "OtBooking",
          entityId: saved.id,
          metadata: {
            hospitalId: params.hospitalId,
            otNumber: saved.otNumber,
            actualStartAt: now.toISOString(),
          },
        },
      });

      return saved;
    }

    if (input.action === "COMPLETE") {
      if (existing.status !== OtBookingStatus.IN_SURGERY) {
        throw new Error("INVALID_OT_TRANSITION");
      }

      const now = new Date();
      const sterilizationMins = existing.otRoom?.sterilizationMinutes ?? 30;
      const sterilizingUntil = new Date(
        now.getTime() + sterilizationMins * 60_000
      );

      // 1. Auto-lock OT room into STERILIZING buffer
      if (existing.otRoomId) {
        await tx.otRoom.update({
          where: { id: existing.otRoomId },
          data: {
            status: OtRoomStatus.STERILIZING,
            sterilizingUntil,
          },
        });
      }

      // 2. Automated Post-Op Bed / ICU handoff at exact completion second `now`
      let postOpBedBookingId: string | null = existing.postOpBedBookingId;
      const activeExistingBed = await tx.bedBooking.findFirst({
        where: {
          hospitalId: params.hospitalId,
          patientId: existing.patientId,
          status: { in: ACTIVE_BED_STATUSES },
        },
        orderBy: { createdAt: "desc" },
        include: { bed: { select: { id: true, wardType: true, bedNumber: true } } },
      });

      if (existing.postOpBedId) {
        const targetBed = await tx.hospitalBed.findFirst({
          where: {
            id: existing.postOpBedId,
            hospitalId: params.hospitalId,
            status: BedStatus.AVAILABLE,
          },
        });

        const isEntitledTarget =
          targetBed !== null &&
          (targetBed.wardType === BedType.ICU
            ? sub.hasIcu
            : targetBed.wardType !== BedType.EMERGENCY && sub.hasBedBooking);

        if (targetBed && isEntitledTarget) {
          const lockedTarget = await tx.$executeRaw`
            UPDATE "beds"
            SET "status" = 'OCCUPIED'::"BedStatus", "updatedAt" = NOW()
            WHERE "id" = ${targetBed.id}
              AND "hospitalId" = ${params.hospitalId}
              AND "status" = 'AVAILABLE'::"BedStatus"
          `;

          if (lockedTarget === 1) {
            const isTargetIcu = targetBed.wardType === BedType.ICU;
            const meta = BED_CATEGORY_MAP[targetBed.wardType as BedCategoryType];

            if (activeExistingBed && activeExistingBed.bedId !== targetBed.id) {
              // Close prior ward bed at exact post-op handoff second `now`
              await tx.bedBooking.update({
                where: { id: activeExistingBed.id },
                data: {
                  status: BedBookingStatus.TRANSFERRED,
                  actualDischargeDate: now,
                  notes: activeExistingBed.notes
                    ? `${activeExistingBed.notes}\nPost-op transfer after ${existing.otNumber} to ${targetBed.bedNumber}`
                    : `Post-op transfer after ${existing.otNumber} to ${targetBed.bedNumber}`,
                },
              });
              await tx.hospitalBed.update({
                where: { id: activeExistingBed.bedId },
                data: { status: BedStatus.AVAILABLE },
              });
              await syncLegacyBedCategoryCounterTx(
                tx,
                params.hospitalId,
                activeExistingBed.bed.wardType
              );

              const createdPostOp = await tx.bedBooking.create({
                data: {
                  bookingNumber: buildPostOpBookingNumber(isTargetIcu),
                  hospitalId: params.hospitalId,
                  patientId: existing.patientId,
                  bedId: targetBed.id,
                  doctorId: existing.doctorId,
                  bookingType: isTargetIcu
                    ? BedBookingType.EMERGENCY
                    : BedBookingType.ROUTINE,
                  priority: isTargetIcu ? BedBookingPriority.HIGH : null,
                  status: BedBookingStatus.OCCUPIED,
                  admissionDate: now,
                  reason: `Post-Op Recovery (${existing.procedureName})`,
                  notes: `Transferred post-op from ${activeExistingBed.bed.bedNumber} after ${existing.otNumber} (${meta?.label ?? targetBed.wardLabel})`,
                  bookedById: params.actorUserId,
                  bookedByRole: params.actorRole as Role,
                  transferredFromBedId: activeExistingBed.bedId,
                  transferredFromBookingId: activeExistingBed.id,
                },
                select: { id: true },
              });
              postOpBedBookingId = createdPostOp.id;
            } else if (!activeExistingBed) {
              const createdPostOp = await tx.bedBooking.create({
                data: {
                  bookingNumber: buildPostOpBookingNumber(isTargetIcu),
                  hospitalId: params.hospitalId,
                  patientId: existing.patientId,
                  bedId: targetBed.id,
                  doctorId: existing.doctorId,
                  bookingType: isTargetIcu
                    ? BedBookingType.EMERGENCY
                    : BedBookingType.ROUTINE,
                  priority: isTargetIcu ? BedBookingPriority.HIGH : null,
                  status: BedBookingStatus.OCCUPIED,
                  admissionDate: now,
                  reason: `Post-Op Recovery (${existing.procedureName})`,
                  notes: `Post-op admission after ${existing.otNumber} (${meta?.label ?? targetBed.wardLabel})`,
                  bookedById: params.actorUserId,
                  bookedByRole: params.actorRole as Role,
                },
                select: { id: true },
              });
              postOpBedBookingId = createdPostOp.id;
            }

            await syncLegacyBedCategoryCounterTx(
              tx,
              params.hospitalId,
              targetBed.wardType
            );
          }
        }
      }

      const saved = await tx.otBooking.update({
        where: { id: existing.id },
        data: {
          status: OtBookingStatus.COMPLETED,
          actualEndAt: now,
          operativeNotes: input.operativeNotes || existing.operativeNotes,
          otRoomFee: input.otRoomFee ?? existing.otRoomFee,
          surgeonFee: input.surgeonFee ?? existing.surgeonFee,
          anesthetistFee: input.anesthetistFee ?? existing.anesthetistFee,
          postOpBedBookingId,
          completedById: params.actorUserId,
        },
        include: OT_BOOKING_INCLUDE,
      });

      // 3. Auto-create standalone Pending OT Bill ONLY if patient has NO active inpatient bed
      //    (otherwise OT charges auto-sync into the unified IPD bill on discharge — zero double billing!)
      const hasInpatientStay = Boolean(
        activeExistingBed || postOpBedBookingId || existing.sourceBedBookingId
      );
      if (!hasInpatientStay) {
        await ensurePendingBillForOtBookingTx(tx, {
          hospitalId: params.hospitalId,
          otBookingId: saved.id,
          actorUserId: params.actorUserId,
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: params.actorUserId,
          actorRole: params.actorRole as Role,
          action: "OT_SURGERY_COMPLETED",
          entityType: "OtBooking",
          entityId: saved.id,
          metadata: {
            hospitalId: params.hospitalId,
            otNumber: saved.otNumber,
            actualEndAt: now.toISOString(),
            sterilizingUntil: sterilizingUntil.toISOString(),
            postOpBedBookingId,
            standaloneBillCreated: !hasInpatientStay,
          },
        },
      });

      return saved;
    }

    // CANCEL action
    if (
      existing.status === OtBookingStatus.COMPLETED ||
      existing.status === OtBookingStatus.CANCELLED
    ) {
      throw new Error("INVALID_OT_TRANSITION");
    }

    const now = new Date();
    if (existing.status === OtBookingStatus.IN_SURGERY && existing.otRoomId) {
      await tx.otRoom.update({
        where: { id: existing.otRoomId },
        data: { status: OtRoomStatus.AVAILABLE, sterilizingUntil: null },
      });
    }

    const saved = await tx.otBooking.update({
      where: { id: existing.id },
      data: {
        status: OtBookingStatus.CANCELLED,
        cancelledAt: now,
        cancelReason: input.cancelReason || null,
      },
      include: OT_BOOKING_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.actorUserId,
        actorRole: params.actorRole as Role,
        action: "OT_BOOKING_CANCELLED",
        entityType: "OtBooking",
        entityId: saved.id,
        metadata: {
          hospitalId: params.hospitalId,
          otNumber: saved.otNumber,
          cancelReason: input.cancelReason || null,
        },
      },
    });

    return saved;
  });

  const pharmacyMap = await resolvePreOpPharmacyStatusMap(params.hospitalId, [
    updated.patientId,
  ]);
  return formatOtBookingRow(updated, pharmacyMap);
}

export async function completeDoctorOtSurgery(params: {
  hospitalId: string;
  bookingId: string;
  doctorProfileId: string;
  doctorUserId: string;
  input: DoctorCompleteOtInput;
}): Promise<OtBookingView> {
  return performOtBookingAction({
    hospitalId: params.hospitalId,
    bookingId: params.bookingId,
    actorUserId: params.doctorUserId,
    actorRole: "DOCTOR",
    doctorProfileId: params.doctorProfileId,
    input: {
      action: "COMPLETE",
      operativeNotes: params.input.operativeNotes,
      surgeonFee: params.input.surgeonFee,
      anesthetistFee: params.input.anesthetistFee,
    },
  });
}

export async function updateOtRoomConfig(params: {
  hospitalId: string;
  roomId: string;
  receptionistUserId: string;
  input: UpdateOtRoomInput;
}): Promise<OtRoomView> {
  const room = await prisma.$transaction(async (tx) => {
    const existing = await tx.otRoom.findFirst({
      where: { id: params.roomId, hospitalId: params.hospitalId },
    });
    if (!existing) throw new Error("OT_ROOM_NOT_FOUND");
    if (
      existing.status === OtRoomStatus.IN_SURGERY &&
      params.input.status !== undefined
    ) {
      throw new Error("OT_ROOM_IN_SURGERY");
    }

    const updated = await tx.otRoom.update({
      where: { id: existing.id },
      data: {
        ...(params.input.name !== undefined ? { name: params.input.name } : {}),
        ...(params.input.baseRate !== undefined
          ? { baseRate: params.input.baseRate }
          : {}),
        ...(params.input.sterilizationMinutes !== undefined
          ? { sterilizationMinutes: params.input.sterilizationMinutes }
          : {}),
        ...(params.input.status !== undefined
          ? {
              status: params.input.status as OtRoomStatus,
              sterilizingUntil: null,
            }
          : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.receptionistUserId,
        actorRole: Role.RECEPTIONIST,
        action: "OT_ROOM_UPDATED",
        entityType: "OtRoom",
        entityId: updated.id,
        metadata: {
          hospitalId: params.hospitalId,
          roomNumber: updated.roomNumber,
          status: updated.status,
          baseRate: updated.baseRate,
          sterilizationMinutes: updated.sterilizationMinutes,
        },
      },
    });

    return updated;
  });

  invalidateHospitalEntitlements(params.hospitalId);

  return {
    id: room.id,
    roomNumber: room.roomNumber,
    name: room.name,
    baseRate: room.baseRate,
    sterilizationMinutes: room.sterilizationMinutes,
    status: room.status,
    sterilizingUntil: room.sterilizingUntil
      ? room.sterilizingUntil.toISOString()
      : null,
    activeSurgeryOtNumber: null,
    activeSurgeryProcedure: null,
  };
}
