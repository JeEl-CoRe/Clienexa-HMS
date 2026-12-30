import { randomBytes } from "node:crypto";
import { getBedCategoryLabel } from "@/lib/beds";
import { getHospitalDateKey } from "@/lib/billing/calculations";
import { prisma } from "@/lib/db";
import { ensureProvisionalBillForBookingTx } from "@/lib/services/billing";
import {
  dateOfBirthFromAge,
  isWalkInEmail,
  resolveOrCreatePatientForWalkIn,
} from "@/lib/services/patient-identity";
import type {
  CreateEmergencyBedBookingInput,
  CreateRoutineBedBookingInput,
  TransferBedBookingInput,
} from "@/lib/validators/bed-booking";
import {
  AdmissionRequestStatus,
  BedBookingPriority,
  BedBookingStatus,
  BedBookingType,
  BedStatus,
  BedType,
  BillStatus,
  Prisma,
  Role,
} from "@/lib/generated/prisma/client";

export interface PhysicalBedView {
  id: string;
  bedNumber: string;
  wardType: BedType;
  wardTypeLabel: string;
  wardLabel: string;
  pricePerDay: number;
  status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE";
  activeBooking: {
    id: string;
    bookingNumber: string;
    bookingType: "ROUTINE" | "EMERGENCY";
    priority: "CRITICAL" | "HIGH" | null;
    status: "BOOKED" | "OCCUPIED";
    patientName: string;
    doctorName: string | null;
  } | null;
}

export interface BedBookingView {
  id: string;
  bookingNumber: string;
  bookingType: "ROUTINE" | "EMERGENCY";
  priority: "CRITICAL" | "HIGH" | null;
  status: "BOOKED" | "OCCUPIED" | "TRANSFERRED" | "DISCHARGED" | "CANCELLED";
  admissionDate: string;
  expectedDischargeDate: string | null;
  actualDischargeDate: string | null;
  cancelledAt: string | null;
  reason: string;
  notes: string | null;
  bookedByName: string;
  bookedByRole: string;
  createdAt: string;
  updatedAt: string;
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
  } | null;
  bed: {
    id: string;
    bedNumber: string;
    wardType: BedType;
    wardTypeLabel: string;
    wardLabel: string;
    pricePerDay: number;
  };
  transferredFromBedNumber: string | null;
}

export interface BedBookingOptionPatient {
  id: string;
  name: string;
  phone: string | null;
  email: string;
  isWalkIn: boolean;
}

export interface PendingAdmissionPatient {
  admissionRequestId: string;
  patientId: string;
  name: string;
  phone: string | null;
  email: string;
  isWalkIn: boolean;
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string;
  reason: string | null;
  requestedAt: string;
}

export interface BedBookingOptionDoctor {
  id: string;
  name: string;
  specialization: string;
}

export interface BedBookingSummary {
  totalBeds: number;
  availableBeds: number;
  occupiedBeds: number;
  maintenanceBeds: number;
  activeRoutineCount: number;
  activeEmergencyCount: number;
}

export interface BedBookingDashboardPayload {
  beds: PhysicalBedView[];
  bookings: BedBookingView[];
  patients: BedBookingOptionPatient[];
  pendingAdmissions: PendingAdmissionPatient[];
  doctors: BedBookingOptionDoctor[];
  summary: BedBookingSummary;
}

const ACTIVE_BOOKING_STATUSES: readonly BedBookingStatus[] = [
  BedBookingStatus.BOOKED,
  BedBookingStatus.OCCUPIED,
];

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function buildBookingNumber(prefix: "BED" | "EBD"): string {
  const year = new Date().getUTCFullYear();
  return `${prefix}-${year}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function formatBedBookingRow(row: {
  id: string;
  bookingNumber: string;
  bookingType: BedBookingType;
  priority: BedBookingPriority | null;
  status: BedBookingStatus;
  admissionDate: Date;
  expectedDischargeDate: Date | null;
  actualDischargeDate: Date | null;
  cancelledAt: Date | null;
  reason: string;
  notes: string | null;
  bookedByRole: Role;
  createdAt: Date;
  updatedAt: Date;
  bookedBy: { name: string };
  patient: { id: string; name: string; phone: string | null; email: string };
  doctor: {
    id: string;
    specialization: string;
    user: { name: string };
  } | null;
  bed: {
    id: string;
    bedNumber: string;
    wardType: BedType;
    wardLabel: string;
    pricePerDay: number;
  };
  transferredFromBed: { bedNumber: string } | null;
}): BedBookingView {
  return {
    id: row.id,
    bookingNumber: row.bookingNumber,
    bookingType: row.bookingType,
    priority: row.priority,
    status: row.status,
    admissionDate: row.admissionDate.toISOString(),
    expectedDischargeDate: row.expectedDischargeDate
      ? row.expectedDischargeDate.toISOString()
      : null,
    actualDischargeDate: row.actualDischargeDate
      ? row.actualDischargeDate.toISOString()
      : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    reason: row.reason,
    notes: row.notes,
    bookedByName: row.bookedBy.name,
    bookedByRole: row.bookedByRole,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    patient: row.patient,
    doctor: row.doctor
      ? {
          id: row.doctor.id,
          name: row.doctor.user.name,
          specialization: row.doctor.specialization,
        }
      : null,
    bed: {
      id: row.bed.id,
      bedNumber: row.bed.bedNumber,
      wardType: row.bed.wardType,
      wardTypeLabel: getBedCategoryLabel(row.bed.wardType),
      wardLabel: row.bed.wardLabel,
      pricePerDay: row.bed.pricePerDay,
    },
    transferredFromBedNumber: row.transferredFromBed?.bedNumber ?? null,
  };
}

/**
 * Keeps the legacy `"Bed"` category counter row synchronized with real physical `"beds"` rows
 * so existing Receptionist Bed Pricing & KPI counts stay accurate with zero drift.
 */
async function syncLegacyBedCategoryCounter(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  wardType: BedType
): Promise<void> {
  const [totalCount, occupiedCount, maintenanceCount] = await Promise.all([
    tx.hospitalBed.count({ where: { hospitalId, wardType } }),
    tx.hospitalBed.count({
      where: { hospitalId, wardType, status: BedStatus.OCCUPIED },
    }),
    tx.hospitalBed.count({
      where: { hospitalId, wardType, status: BedStatus.MAINTENANCE },
    }),
  ]);

  const available = Math.max(0, totalCount - occupiedCount - maintenanceCount);
  const nextStatus: BedStatus =
    available > 0
      ? BedStatus.AVAILABLE
      : maintenanceCount > 0 && occupiedCount === 0
        ? BedStatus.MAINTENANCE
        : BedStatus.OCCUPIED;

  await tx.bed.updateMany({
    where: { hospitalId, type: wardType },
    data: {
      totalCount,
      occupiedCount,
      maintenanceCount,
      status: nextStatus,
    },
  });
}

const BOOKING_INCLUDE = {
  bookedBy: { select: { name: true } },
  patient: { select: { id: true, name: true, phone: true, email: true } },
  doctor: {
    select: {
      id: true,
      specialization: true,
      user: { select: { name: true } },
    },
  },
  bed: {
    select: {
      id: true,
      bedNumber: true,
      wardType: true,
      wardLabel: true,
      pricePerDay: true,
    },
  },
  transferredFromBed: { select: { bedNumber: true } },
} satisfies Prisma.BedBookingInclude;

export async function getHospitalBedBookingDashboard(
  hospitalId: string
): Promise<BedBookingDashboardPayload> {
  const [physicalBeds, bookings, patients, pendingAdmissionRows, doctors] =
    await Promise.all([
      prisma.hospitalBed.findMany({
        where: { hospitalId },
        orderBy: [{ wardType: "asc" }, { bedNumber: "asc" }],
        include: {
          bookings: {
            where: { status: { in: [...ACTIVE_BOOKING_STATUSES] } },
            take: 1,
            include: {
              patient: { select: { name: true } },
              doctor: { include: { user: { select: { name: true } } } },
            },
          },
        },
      }),
      prisma.bedBooking.findMany({
        where: { hospitalId },
        orderBy: [{ createdAt: "desc" }],
        take: 200,
        include: BOOKING_INCLUDE,
      }),
      prisma.user.findMany({
        where: {
          role: Role.PATIENT,
          isActive: true,
          OR: [
            { patientAppointments: { some: { hospitalId } } },
            { patientBedBookings: { some: { hospitalId } } },
            { patientReports: { some: { hospitalId } } },
            { patientPrescriptions: { some: { hospitalId } } },
          ],
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true, phone: true, email: true },
      }),
      prisma.admissionRequest.findMany({
        where: {
          hospitalId,
          status: AdmissionRequestStatus.PENDING_BED,
          patient: { isActive: true },
        },
        orderBy: { requestedAt: "asc" },
        include: {
          patient: { select: { id: true, name: true, phone: true, email: true } },
          doctor: {
            select: {
              id: true,
              specialization: true,
              user: { select: { name: true } },
            },
          },
        },
      }),
      prisma.doctorProfile.findMany({
        where: { hospitalId, user: { isActive: true } },
        orderBy: { user: { name: "asc" } },
        select: {
          id: true,
          specialization: true,
          user: { select: { name: true } },
        },
      }),
    ]);

  const beds: PhysicalBedView[] = physicalBeds.map((b) => {
    const active = b.bookings[0] ?? null;
    return {
      id: b.id,
      bedNumber: b.bedNumber,
      wardType: b.wardType,
      wardTypeLabel: getBedCategoryLabel(b.wardType),
      wardLabel: b.wardLabel,
      pricePerDay: b.pricePerDay,
      status: b.status,
      activeBooking: active
        ? {
            id: active.id,
            bookingNumber: active.bookingNumber,
            bookingType: active.bookingType,
            priority: active.priority,
            status:
              active.status === BedBookingStatus.BOOKED
                ? "BOOKED"
                : "OCCUPIED",
            patientName: active.patient.name,
            doctorName: active.doctor?.user.name ?? null,
          }
        : null,
    };
  });

  const formattedBookings = bookings.map(formatBedBookingRow);

  const totalBeds = beds.length;
  const availableBeds = beds.filter((b) => b.status === "AVAILABLE").length;
  const occupiedBeds = beds.filter((b) => b.status === "OCCUPIED").length;
  const maintenanceBeds = beds.filter((b) => b.status === "MAINTENANCE").length;
  const activeRoutineCount = formattedBookings.filter(
    (b) =>
      b.bookingType === "ROUTINE" &&
      (b.status === "BOOKED" || b.status === "OCCUPIED")
  ).length;
  const activeEmergencyCount = formattedBookings.filter(
    (b) =>
      b.bookingType === "EMERGENCY" &&
      (b.status === "BOOKED" || b.status === "OCCUPIED")
  ).length;

  const activeAdmittedPatientIds = new Set(
    formattedBookings
      .filter((b) => b.status === "BOOKED" || b.status === "OCCUPIED")
      .map((b) => b.patient.id)
  );

  // Deduplicate pending doctor-admitted patients & exclude any who already have an active bed
  const seenPendingPatientIds = new Set<string>();
  const pendingAdmissions: PendingAdmissionPatient[] = [];
  for (const req of pendingAdmissionRows) {
    if (
      activeAdmittedPatientIds.has(req.patient.id) ||
      seenPendingPatientIds.has(req.patient.id)
    ) {
      continue;
    }
    seenPendingPatientIds.add(req.patient.id);
    pendingAdmissions.push({
      admissionRequestId: req.id,
      patientId: req.patient.id,
      name: req.patient.name,
      phone: req.patient.phone,
      email: req.patient.email,
      isWalkIn: isWalkInEmail(req.patient.email),
      doctorId: req.doctor.id,
      doctorName: req.doctor.user.name,
      doctorSpecialization: req.doctor.specialization,
      reason: req.reason,
      requestedAt: req.requestedAt.toISOString(),
    });
  }

  return {
    beds,
    bookings: formattedBookings,
    patients: patients.map((p) => ({
      id: p.id,
      name: p.name,
      phone: p.phone,
      email: p.email,
      isWalkIn: isWalkInEmail(p.email),
    })),
    pendingAdmissions,
    doctors: doctors.map((d) => ({
      id: d.id,
      name: d.user.name,
      specialization: d.specialization,
    })),
    summary: {
      totalBeds,
      availableBeds,
      occupiedBeds,
      maintenanceBeds,
      activeRoutineCount,
      activeEmergencyCount,
    },
  };
}

/**
 * Receptionist: create a routine inpatient bed booking and atomically lock the bed.
 */
export async function createRoutineBedBooking(params: {
  hospitalId: string;
  receptionistUserId: string;
  input: CreateRoutineBedBookingInput;
}): Promise<BedBookingView> {
  const now = new Date();
  const parsedAdmissionDate = new Date(params.input.admissionDate);
  const expectedDischargeDate = new Date(params.input.expectedDischargeDate);
  if (
    Number.isNaN(parsedAdmissionDate.getTime()) ||
    Number.isNaN(expectedDischargeDate.getTime())
  ) {
    throw new Error("INVALID_DATES");
  }

  const todayIst = getHospitalDateKey(now);
  const admissionDayKey = /^\d{4}-\d{2}-\d{2}$/.test(
    params.input.admissionDate.trim()
  )
    ? params.input.admissionDate.trim()
    : getHospitalDateKey(parsedAdmissionDate);
  // If admitting for today, stamp exact current time so calendar day & bill timestamp match IST right now
  const admissionDate =
    admissionDayKey === todayIst ? now : parsedAdmissionDate;
  const initialStatus =
    admissionDayKey > todayIst
      ? BedBookingStatus.BOOKED
      : BedBookingStatus.OCCUPIED;

  try {
    return await prisma.$transaction(async (tx) => {
      const patient = await tx.user.findFirst({
        where: {
          id: params.input.patientId,
          role: Role.PATIENT,
          isActive: true,
        },
        select: { id: true },
      });
      if (!patient) throw new Error("PATIENT_NOT_FOUND");

      // Strictly enforce: Receptionist routine bed booking only accepts doctor-admitted patients
      const pendingAdmission = await tx.admissionRequest.findFirst({
        where: {
          hospitalId: params.hospitalId,
          patientId: patient.id,
          status: AdmissionRequestStatus.PENDING_BED,
        },
        orderBy: { requestedAt: "desc" },
        select: { id: true },
      });
      if (!pendingAdmission) {
        throw new Error("PATIENT_NOT_ADMITTED_BY_DOCTOR");
      }

      const doctor = await tx.doctorProfile.findFirst({
        where: {
          id: params.input.doctorId,
          hospitalId: params.hospitalId,
          user: { isActive: true },
        },
        select: { id: true },
      });
      if (!doctor) throw new Error("DOCTOR_NOT_IN_HOSPITAL");

      const bed = await tx.hospitalBed.findFirst({
        where: {
          id: params.input.bedId,
          hospitalId: params.hospitalId,
        },
        select: { id: true, wardType: true, status: true, bedNumber: true },
      });
      if (!bed) throw new Error("BED_NOT_FOUND");
      if (bed.wardType !== (params.input.wardType as BedType)) {
        throw new Error("BED_WARD_MISMATCH");
      }

      // Atomic conditional lock prevents double booking under concurrent requests
      const locked = await tx.$executeRaw`
        UPDATE "beds"
        SET "status" = 'OCCUPIED'::"BedStatus", "updatedAt" = NOW()
        WHERE "id" = ${bed.id}
          AND "hospitalId" = ${params.hospitalId}
          AND "status" = 'AVAILABLE'::"BedStatus"
      `;
      if (locked !== 1) throw new Error("BED_NOT_AVAILABLE");

      const created = await tx.bedBooking.create({
        data: {
          bookingNumber: buildBookingNumber("BED"),
          hospitalId: params.hospitalId,
          patientId: patient.id,
          bedId: bed.id,
          doctorId: doctor.id,
          bookingType: BedBookingType.ROUTINE,
          priority: null,
          status: initialStatus,
          admissionDate,
          expectedDischargeDate,
          reason: params.input.reason,
          notes: params.input.notes || null,
          bookedById: params.receptionistUserId,
          bookedByRole: Role.RECEPTIONIST,
        },
        include: BOOKING_INCLUDE,
      });

      // Mark this doctor admission request ALLOTTED so the patient is removed from the pending list
      const allottedNow = new Date();
      await tx.admissionRequest.update({
        where: { id: pendingAdmission.id },
        data: {
          status: AdmissionRequestStatus.ALLOTTED,
          bedBookingId: created.id,
          allottedAt: allottedNow,
        },
      });
      await tx.admissionRequest.updateMany({
        where: {
          hospitalId: params.hospitalId,
          patientId: patient.id,
          status: AdmissionRequestStatus.PENDING_BED,
        },
        data: {
          status: AdmissionRequestStatus.ALLOTTED,
          allottedAt: allottedNow,
        },
      });

      await syncLegacyBedCategoryCounter(tx, params.hospitalId, bed.wardType);

      // Immediately create the patient's Provisional Bill with Day 1 Bed, Day 1 Nursing & Doctor Consultancy Fee
      await ensureProvisionalBillForBookingTx(tx, {
        hospitalId: params.hospitalId,
        bedBookingId: created.id,
        actorUserId: params.receptionistUserId,
      });

      await tx.auditLog.create({
        data: {
          actorId: params.receptionistUserId,
          actorRole: Role.RECEPTIONIST,
          action: "ROUTINE_BED_BOOKED",
          entityType: "BedBooking",
          entityId: created.id,
          metadata: {
            hospitalId: params.hospitalId,
            bookingNumber: created.bookingNumber,
            bedNumber: bed.bedNumber,
            wardType: bed.wardType,
            status: initialStatus,
            patientId: patient.id,
            doctorId: doctor.id,
          },
        },
      });

      return formatBedBookingRow(created);
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new Error("BED_NOT_AVAILABLE");
    }
    throw error;
  }
}

/**
 * Doctor: immediately book an Emergency or ICU bed (with optional Quick Add New Patient).
 */
export async function createEmergencyBedBooking(params: {
  hospitalId: string;
  doctorUserId: string;
  doctorProfileId: string;
  input: CreateEmergencyBedBookingInput;
}): Promise<BedBookingView> {
  const now = new Date();

  try {
    return await prisma.$transaction(async (tx) => {
      let patientId: string;

      if (params.input.patientMode === "new" && params.input.newPatient) {
        const resolved = await resolveOrCreatePatientForWalkIn(tx, {
          hospitalId: params.hospitalId,
          patientName: params.input.newPatient.name,
          patientPhone: params.input.newPatient.phone,
        });
        patientId = resolved.patientId;

        await tx.patientProfile.upsert({
          where: { userId: patientId },
          create: {
            userId: patientId,
            dateOfBirth: dateOfBirthFromAge(params.input.newPatient.age, now),
            gender: params.input.newPatient.gender,
          },
          update: {
            dateOfBirth: dateOfBirthFromAge(params.input.newPatient.age, now),
            gender: params.input.newPatient.gender,
          },
        });
      } else {
        const existingPatient = await tx.user.findFirst({
          where: {
            id: params.input.patientId!,
            role: Role.PATIENT,
            isActive: true,
          },
          select: { id: true },
        });
        if (!existingPatient) throw new Error("PATIENT_NOT_FOUND");
        patientId = existingPatient.id;
      }

      const bed = await tx.hospitalBed.findFirst({
        where: {
          id: params.input.bedId,
          hospitalId: params.hospitalId,
        },
        select: { id: true, wardType: true, bedNumber: true },
      });
      if (!bed) throw new Error("BED_NOT_FOUND");
      if (bed.wardType !== (params.input.wardType as BedType)) {
        throw new Error("BED_WARD_MISMATCH");
      }

      const locked = await tx.$executeRaw`
        UPDATE "beds"
        SET "status" = 'OCCUPIED'::"BedStatus", "updatedAt" = NOW()
        WHERE "id" = ${bed.id}
          AND "hospitalId" = ${params.hospitalId}
          AND "status" = 'AVAILABLE'::"BedStatus"
      `;
      if (locked !== 1) throw new Error("BED_NOT_AVAILABLE");

      const created = await tx.bedBooking.create({
        data: {
          bookingNumber: buildBookingNumber("EBD"),
          hospitalId: params.hospitalId,
          patientId,
          bedId: bed.id,
          doctorId: params.doctorProfileId,
          bookingType: BedBookingType.EMERGENCY,
          priority: params.input.priority as BedBookingPriority,
          status: BedBookingStatus.OCCUPIED,
          admissionDate: now,
          expectedDischargeDate: null,
          reason: params.input.reason,
          notes: params.input.notes || null,
          bookedById: params.doctorUserId,
          bookedByRole: Role.DOCTOR,
        },
        include: BOOKING_INCLUDE,
      });

      // Also mark any pending doctor admission request for this patient ALLOTTED
      await tx.admissionRequest.updateMany({
        where: {
          hospitalId: params.hospitalId,
          patientId,
          status: AdmissionRequestStatus.PENDING_BED,
        },
        data: {
          status: AdmissionRequestStatus.ALLOTTED,
          allottedAt: now,
        },
      });

      await syncLegacyBedCategoryCounter(tx, params.hospitalId, bed.wardType);

      // Immediately create the patient's Provisional Bill with Day 1 Bed, Day 1 Nursing & Doctor Consultancy Fee
      await ensureProvisionalBillForBookingTx(tx, {
        hospitalId: params.hospitalId,
        bedBookingId: created.id,
        actorUserId: params.doctorUserId,
      });

      await tx.auditLog.create({
        data: {
          actorId: params.doctorUserId,
          actorRole: Role.DOCTOR,
          action: "EMERGENCY_BED_BOOKED",
          entityType: "BedBooking",
          entityId: created.id,
          metadata: {
            hospitalId: params.hospitalId,
            bookingNumber: created.bookingNumber,
            bedNumber: bed.bedNumber,
            wardType: bed.wardType,
            priority: params.input.priority,
            patientId,
            quickAddedPatient: params.input.patientMode === "new",
          },
        },
      });

      return formatBedBookingRow(created);
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new Error("BED_NOT_AVAILABLE");
    }
    throw error;
  }
}

/**
 * Receptionist or Doctor: transfer an active booking atomically to another available bed.
 */
export async function transferBedBooking(params: {
  bookingId: string;
  hospitalId: string;
  actorUserId: string;
  actorRole: "RECEPTIONIST" | "DOCTOR";
  input: TransferBedBookingInput;
}): Promise<BedBookingView> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.bedBooking.findFirst({
        where: { id: params.bookingId, hospitalId: params.hospitalId },
        include: { bed: { select: { id: true, bedNumber: true, wardType: true } } },
      });
      if (!existing) throw new Error("BOOKING_NOT_FOUND");
      if (!ACTIVE_BOOKING_STATUSES.includes(existing.status)) {
        throw new Error("BOOKING_NOT_ACTIVE");
      }
      if (existing.bedId === params.input.targetBedId) {
        throw new Error("SAME_BED_TRANSFER");
      }

      const targetBed = await tx.hospitalBed.findFirst({
        where: {
          id: params.input.targetBedId,
          hospitalId: params.hospitalId,
        },
        select: { id: true, bedNumber: true, wardType: true, wardLabel: true },
      });
      if (!targetBed) throw new Error("TARGET_BED_NOT_FOUND");

      // Lock target bed first to prevent race conditions / double booking
      const lockedTarget = await tx.$executeRaw`
        UPDATE "beds"
        SET "status" = 'OCCUPIED'::"BedStatus", "updatedAt" = NOW()
        WHERE "id" = ${targetBed.id}
          AND "hospitalId" = ${params.hospitalId}
          AND "status" = 'AVAILABLE'::"BedStatus"
      `;
      if (lockedTarget !== 1) throw new Error("BED_NOT_AVAILABLE");

      // Mark old booking TRANSFERRED & release old bed
      const transferNote = params.input.notes?.trim()
        ? `Transferred to ${targetBed.bedNumber}: ${params.input.notes.trim()}`
        : `Transferred to ${targetBed.bedNumber}`;
      const mergedOldNotes = existing.notes
        ? `${existing.notes}\n${transferNote}`
        : transferNote;

      await tx.bedBooking.update({
        where: { id: existing.id },
        data: {
          status: BedBookingStatus.TRANSFERRED,
          notes: mergedOldNotes,
        },
      });

      await tx.hospitalBed.update({
        where: { id: existing.bedId },
        data: { status: BedStatus.AVAILABLE },
      });

      const prefix =
        existing.bookingType === BedBookingType.EMERGENCY ? "EBD" : "BED";

      const newBooking = await tx.bedBooking.create({
        data: {
          bookingNumber: buildBookingNumber(prefix),
          hospitalId: params.hospitalId,
          patientId: existing.patientId,
          bedId: targetBed.id,
          doctorId: existing.doctorId,
          bookingType: existing.bookingType,
          priority: existing.priority,
          status: existing.status,
          admissionDate: existing.admissionDate,
          expectedDischargeDate: existing.expectedDischargeDate,
          reason: existing.reason,
          notes: params.input.notes?.trim() || existing.notes,
          bookedById: params.actorUserId,
          bookedByRole: params.actorRole as Role,
          transferredFromBedId: existing.bedId,
          transferredFromBookingId: existing.id,
        },
        include: BOOKING_INCLUDE,
      });

      await syncLegacyBedCategoryCounter(
        tx,
        params.hospitalId,
        existing.bed.wardType
      );
      if (targetBed.wardType !== existing.bed.wardType) {
        await syncLegacyBedCategoryCounter(
          tx,
          params.hospitalId,
          targetBed.wardType
        );
      }

      // Carry over any open Provisional Bill from the old booking to the transferred booking
      await tx.bill.updateMany({
        where: {
          hospitalId: params.hospitalId,
          bedBookingId: existing.id,
          status: BillStatus.PROVISIONAL,
          isLocked: false,
        },
        data: {
          bedBookingId: newBooking.id,
          admissionNumberSnapshot: newBooking.bookingNumber,
          bedLabelSnapshot: `${targetBed.bedNumber} (${targetBed.wardLabel})`,
        },
      });
      await ensureProvisionalBillForBookingTx(tx, {
        hospitalId: params.hospitalId,
        bedBookingId: newBooking.id,
        actorUserId: params.actorUserId,
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorUserId,
          actorRole: params.actorRole as Role,
          action: "BED_BOOKING_TRANSFERRED",
          entityType: "BedBooking",
          entityId: newBooking.id,
          metadata: {
            hospitalId: params.hospitalId,
            previousBookingId: existing.id,
            fromBed: existing.bed.bedNumber,
            toBed: targetBed.bedNumber,
          },
        },
      });

      return formatBedBookingRow(newBooking);
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new Error("BED_NOT_AVAILABLE");
    }
    throw error;
  }
}

/**
 * Receptionist or Doctor: discharge an active booking and release the bed immediately.
 */
export async function dischargeBedBooking(params: {
  bookingId: string;
  hospitalId: string;
  actorUserId: string;
  actorRole: "RECEPTIONIST" | "DOCTOR";
  notes?: string;
}): Promise<BedBookingView> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.bedBooking.findFirst({
      where: { id: params.bookingId, hospitalId: params.hospitalId },
      include: { bed: { select: { id: true, bedNumber: true, wardType: true } } },
    });
    if (!existing) throw new Error("BOOKING_NOT_FOUND");
    if (!ACTIVE_BOOKING_STATUSES.includes(existing.status)) {
      throw new Error("BOOKING_NOT_ACTIVE");
    }

    const now = new Date();
    const noteTrimmed = params.notes?.trim() ?? "";
    const mergedNotes = noteTrimmed
      ? existing.notes
        ? `${existing.notes}\nDischarge: ${noteTrimmed}`
        : `Discharge: ${noteTrimmed}`
      : existing.notes;

    const updated = await tx.bedBooking.update({
      where: { id: existing.id },
      data: {
        status: BedBookingStatus.DISCHARGED,
        actualDischargeDate: now,
        notes: mergedNotes,
      },
      include: BOOKING_INCLUDE,
    });

    await tx.hospitalBed.update({
      where: { id: existing.bedId },
      data: { status: BedStatus.AVAILABLE },
    });

    await syncLegacyBedCategoryCounter(
      tx,
      params.hospitalId,
      existing.bed.wardType
    );

    // Ensure the patient's Provisional Bill exists and is updated with final stay days,
    // Doctor Consultancy Fee, discharge timestamp, and all dispatched Pharmacy orders
    await ensureProvisionalBillForBookingTx(tx, {
      hospitalId: params.hospitalId,
      bedBookingId: existing.id,
      actorUserId: params.actorUserId,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.actorUserId,
        actorRole: params.actorRole as Role,
        action: "BED_BOOKING_DISCHARGED",
        entityType: "BedBooking",
        entityId: updated.id,
        metadata: {
          hospitalId: params.hospitalId,
          bookingNumber: updated.bookingNumber,
          bedNumber: existing.bed.bedNumber,
        },
      },
    });

    return formatBedBookingRow(updated);
  });
}

/**
 * Receptionist or Doctor: cancel an active booking and release the bed immediately.
 */
export async function cancelBedBooking(params: {
  bookingId: string;
  hospitalId: string;
  actorUserId: string;
  actorRole: "RECEPTIONIST" | "DOCTOR";
  notes?: string;
}): Promise<BedBookingView> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.bedBooking.findFirst({
      where: { id: params.bookingId, hospitalId: params.hospitalId },
      include: { bed: { select: { id: true, bedNumber: true, wardType: true } } },
    });
    if (!existing) throw new Error("BOOKING_NOT_FOUND");
    if (!ACTIVE_BOOKING_STATUSES.includes(existing.status)) {
      throw new Error("BOOKING_NOT_ACTIVE");
    }

    const now = new Date();
    const noteTrimmed = params.notes?.trim() ?? "";
    const mergedNotes = noteTrimmed
      ? existing.notes
        ? `${existing.notes}\nCancelled: ${noteTrimmed}`
        : `Cancelled: ${noteTrimmed}`
      : existing.notes;

    const updated = await tx.bedBooking.update({
      where: { id: existing.id },
      data: {
        status: BedBookingStatus.CANCELLED,
        cancelledAt: now,
        notes: mergedNotes,
      },
      include: BOOKING_INCLUDE,
    });

    await tx.hospitalBed.update({
      where: { id: existing.bedId },
      data: { status: BedStatus.AVAILABLE },
    });

    await syncLegacyBedCategoryCounter(
      tx,
      params.hospitalId,
      existing.bed.wardType
    );

    await tx.auditLog.create({
      data: {
        actorId: params.actorUserId,
        actorRole: params.actorRole as Role,
        action: "BED_BOOKING_CANCELLED",
        entityType: "BedBooking",
        entityId: updated.id,
        metadata: {
          hospitalId: params.hospitalId,
          bookingNumber: updated.bookingNumber,
          bedNumber: existing.bed.bedNumber,
        },
      },
    });

    return formatBedBookingRow(updated);
  });
}
