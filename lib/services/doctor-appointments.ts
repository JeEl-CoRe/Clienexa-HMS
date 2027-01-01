import { prisma } from "@/lib/db";
import { compareAcceptedQueueOrder } from "@/lib/queue-order";
import { ensurePendingBillForOpdAppointmentTx } from "@/lib/services/billing";
import { computeAgeFromDob } from "@/lib/services/patient-identity";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";
import {
  hasAnyVitals,
  toNumericWeight,
  type AppointmentVitalsInfo,
} from "@/lib/vitals";
import {
  AdmissionRequestStatus,
  AppointmentStatus,
  AppointmentType,
  BedBookingStatus,
  Role,
} from "@/lib/generated/prisma/client";

export interface DoctorAppointmentItem {
  id: string;
  appointmentNumber: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "COMPLETED";
  scheduledAt: string;
  reason: string | null;
  notes: string | null;
  handledAt: string | null;
  createdAt: string;
  prescriptionsCount: number;
  patient: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    age: number | null;
    gender: string | null;
    bloodGroup: string | null;
    allergies: string | null;
  };
  vitals: AppointmentVitalsInfo;
}

export interface DoctorQueueSummary {
  acceptedCount: number;
  waitingAfterCurrentCount: number;
  completedCount: number;
  assignedPatientsCount: number;
  issuedPrescriptionsCount: number;
}

/**
 * Finds the single active (#1 FIFO) ACCEPTED appointment for this doctor
 * using the shared calendar-day + queue-admission-time (handledAt) comparator.
 */
export async function getDoctorCurrentAcceptedAppointment(params: {
  doctorProfileId: string;
  hospitalId: string;
}): Promise<{ id: string; patientId: string } | null> {
  const acceptedRows = await prisma.appointment.findMany({
    where: {
      doctorId: params.doctorProfileId,
      hospitalId: params.hospitalId,
      type: AppointmentType.DOCTOR,
      status: AppointmentStatus.ACCEPTED,
    },
    select: {
      id: true,
      patientId: true,
      scheduledAt: true,
      handledAt: true,
      createdAt: true,
    },
  });

  if (acceptedRows.length === 0) return null;
  acceptedRows.sort(compareAcceptedQueueOrder);
  return { id: acceptedRows[0].id, patientId: acceptedRows[0].patientId };
}

export async function listDoctorAppointments(params: {
  doctorProfileId: string;
  doctorUserId: string;
  hospitalId: string;
}): Promise<{
  appointments: DoctorAppointmentItem[];
  summary: DoctorQueueSummary;
}> {
  const [
    acceptedRows,
    completedRows,
    completedPatients,
    issuedPrescriptionsCount,
  ] = await Promise.all([
    // Strictly FIFO for active accepted queue: earliest booking is #1 (current patient)
    prisma.appointment.findMany({
      where: {
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
        type: AppointmentType.DOCTOR,
        status: AppointmentStatus.ACCEPTED,
      },
      orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      include: {
        patient: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            patientProfile: {
              select: {
                dateOfBirth: true,
                gender: true,
                bloodGroup: true,
                allergies: true,
                vitalBp: true,
                vitalPulse: true,
                vitalWeightKg: true,
                vitalSugar: true,
                vitalsRecordedAt: true,
                vitalsAppointmentId: true,
              },
            },
          },
        },
        _count: {
          select: { prescriptions: true },
        },
      },
    }),
    // Completed consultations (most recently completed first)
    prisma.appointment.findMany({
      where: {
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
        type: AppointmentType.DOCTOR,
        status: AppointmentStatus.COMPLETED,
      },
      orderBy: [{ handledAt: "desc" }, { createdAt: "desc" }],
      include: {
        patient: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            patientProfile: {
              select: {
                dateOfBirth: true,
                gender: true,
                bloodGroup: true,
                allergies: true,
                vitalBp: true,
                vitalPulse: true,
                vitalWeightKg: true,
                vitalSugar: true,
                vitalsRecordedAt: true,
                vitalsAppointmentId: true,
              },
            },
          },
        },
        _count: {
          select: { prescriptions: true },
        },
      },
    }),
    prisma.appointment.findMany({
      where: {
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
        status: AppointmentStatus.COMPLETED,
      },
      select: { patientId: true },
      distinct: ["patientId"],
    }),
    prisma.prescription.count({
      where: {
        prescribedById: params.doctorUserId,
        hospitalId: params.hospitalId,
      },
    }),
  ]);

  // STRICT ONE-PATIENT-AT-A-TIME: sort ACCEPTED queue by shared FIFO order
  // (calendar day -> handledAt/queue admission time -> createdAt -> id)
  // so no new App or Walk-In booking ever jumps ahead of earlier queued patients.
  const orderedAccepted = [...acceptedRows].sort(compareAcceptedQueueOrder);
  const currentAccepted = orderedAccepted[0] ?? null;
  const visibleRows = currentAccepted
    ? [currentAccepted, ...completedRows]
    : completedRows;

  const visiblePatientIds = new Set(completedPatients.map((p) => p.patientId));
  if (currentAccepted) {
    visiblePatientIds.add(currentAccepted.patient.id);
  }

  return {
    appointments: visibleRows.map((row) => ({
      id: row.id,
      appointmentNumber: row.appointmentNumber,
      status: row.status,
      scheduledAt: row.scheduledAt.toISOString(),
      reason: row.reason,
      notes: row.notes,
      handledAt: row.handledAt ? row.handledAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      prescriptionsCount: row._count.prescriptions,
      patient: {
        id: row.patient.id,
        name: row.patient.name,
        email: row.patient.email,
        phone: row.patient.phone,
        age: computeAgeFromDob(row.patient.patientProfile?.dateOfBirth),
        gender: row.patient.patientProfile?.gender ?? null,
        bloodGroup: row.patient.patientProfile?.bloodGroup ?? null,
        allergies: row.patient.patientProfile?.allergies ?? null,
      },
      vitals: {
        bp: row.patient.patientProfile?.vitalBp ?? null,
        pulse: row.patient.patientProfile?.vitalPulse ?? null,
        weightKg: toNumericWeight(row.patient.patientProfile?.vitalWeightKg),
        sugar: row.patient.patientProfile?.vitalSugar ?? null,
        recordedAt: row.patient.patientProfile?.vitalsRecordedAt
          ? row.patient.patientProfile.vitalsRecordedAt.toISOString()
          : null,
        recordedForThisVisit:
          row.patient.patientProfile?.vitalsAppointmentId === row.id &&
          hasAnyVitals({
            bp: row.patient.patientProfile?.vitalBp ?? null,
            pulse: row.patient.patientProfile?.vitalPulse ?? null,
            weightKg: toNumericWeight(row.patient.patientProfile?.vitalWeightKg),
            sugar: row.patient.patientProfile?.vitalSugar ?? null,
          }),
      },
    })),
    summary: {
      acceptedCount: acceptedRows.length,
      waitingAfterCurrentCount: Math.max(0, acceptedRows.length - 1),
      completedCount: completedRows.length,
      assignedPatientsCount: visiblePatientIds.size,
      issuedPrescriptionsCount,
    },
  };
}

export async function completeDoctorAppointment(params: {
  appointmentId: string;
  doctorProfileId: string;
  doctorUserId: string;
  hospitalId: string;
  notes?: string;
}): Promise<{
  id: string;
  appointmentNumber: string;
  status: "COMPLETED";
  notes: string | null;
  remainingInQueue: number;
}> {
  const sub = await getHospitalSubscriptionState(params.hospitalId);
  const shouldCreateOpdBill = !sub.hasBedBooking;

  return prisma.$transaction(async (tx) => {
    // Strictly scoped to this doctor's profile & hospital (prevents cross-doctor/hospital IDOR)
    const existing = await tx.appointment.findFirst({
      where: {
        id: params.appointmentId,
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
      },
      select: {
        id: true,
        appointmentNumber: true,
        status: true,
        notes: true,
        patientId: true,
      },
    });

    if (!existing) {
      throw new Error("APPOINTMENT_NOT_FOUND");
    }

    if (existing.status !== AppointmentStatus.ACCEPTED) {
      throw new Error("ONLY_ACCEPTED_CAN_COMPLETE");
    }

    // Strict FIFO enforcement: doctor can only complete the #1 current active patient
    const activeAccepted = await tx.appointment.findMany({
      where: {
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
        type: AppointmentType.DOCTOR,
        status: AppointmentStatus.ACCEPTED,
      },
      select: {
        id: true,
        scheduledAt: true,
        handledAt: true,
        createdAt: true,
      },
    });
    activeAccepted.sort(compareAcceptedQueueOrder);
    const currentFirst = activeAccepted[0] ?? null;

    if (!currentFirst || currentFirst.id !== existing.id) {
      throw new Error("NOT_CURRENT_QUEUE_PATIENT");
    }

    const trimmedNotes = params.notes?.trim() ?? "";
    const finalNotes = trimmedNotes !== "" ? trimmedNotes : existing.notes;

    const updated = await tx.appointment.update({
      where: { id: existing.id },
      data: {
        status: AppointmentStatus.COMPLETED,
        notes: finalNotes,
        handledAt: new Date(),
      },
      select: {
        id: true,
        appointmentNumber: true,
        notes: true,
      },
    });

    if (shouldCreateOpdBill) {
      await ensurePendingBillForOpdAppointmentTx(tx, {
        hospitalId: params.hospitalId,
        appointmentId: updated.id,
        actorUserId: params.doctorUserId,
      });
    }

    const remainingInQueue = await tx.appointment.count({
      where: {
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
        type: AppointmentType.DOCTOR,
        status: AppointmentStatus.ACCEPTED,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.doctorUserId,
        actorRole: Role.DOCTOR,
        action: "APPOINTMENT_COMPLETED_BY_DOCTOR",
        entityType: "Appointment",
        entityId: updated.id,
        metadata: {
          hospitalId: params.hospitalId,
          doctorProfileId: params.doctorProfileId,
          patientId: existing.patientId,
          appointmentNumber: updated.appointmentNumber,
          remainingInQueue,
        },
      },
    });

    return {
      id: updated.id,
      appointmentNumber: updated.appointmentNumber,
      status: "COMPLETED",
      notes: updated.notes,
      remainingInQueue,
    };
  });
}

export interface AdmitDoctorAppointmentResult {
  id: string;
  appointmentNumber: string;
  status: "COMPLETED";
  patientId: string;
  patientName: string;
  admissionRequestId: string | null;
  alreadyInBed: boolean;
  remainingInQueue: number;
}

/**
 * Completes the doctor's active #1 consultation and creates a PENDING_BED
 * admission request so the patient appears in Receptionist Bed Booking.
 */
export async function admitDoctorAppointment(params: {
  appointmentId: string;
  doctorProfileId: string;
  doctorUserId: string;
  hospitalId: string;
  reason?: string;
}): Promise<AdmitDoctorAppointmentResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.appointment.findFirst({
      where: {
        id: params.appointmentId,
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
      },
      select: {
        id: true,
        appointmentNumber: true,
        status: true,
        reason: true,
        notes: true,
        patientId: true,
        patient: { select: { name: true } },
      },
    });

    if (!existing) {
      throw new Error("APPOINTMENT_NOT_FOUND");
    }

    if (existing.status !== AppointmentStatus.ACCEPTED) {
      throw new Error("ONLY_ACCEPTED_CAN_COMPLETE");
    }

    // Strict FIFO enforcement: doctor can only complete/admit the #1 current active patient
    const activeAccepted = await tx.appointment.findMany({
      where: {
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
        type: AppointmentType.DOCTOR,
        status: AppointmentStatus.ACCEPTED,
      },
      select: {
        id: true,
        scheduledAt: true,
        handledAt: true,
        createdAt: true,
      },
    });
    activeAccepted.sort(compareAcceptedQueueOrder);
    const currentFirst = activeAccepted[0] ?? null;

    if (!currentFirst || currentFirst.id !== existing.id) {
      throw new Error("NOT_CURRENT_QUEUE_PATIENT");
    }

    const now = new Date();
    const admissionReason =
      params.reason?.trim() ||
      existing.reason?.trim() ||
      "Recommended for inpatient admission by doctor";

    const updated = await tx.appointment.update({
      where: { id: existing.id },
      data: {
        status: AppointmentStatus.COMPLETED,
        handledAt: now,
      },
      select: {
        id: true,
        appointmentNumber: true,
      },
    });

    // Check if patient is already admitted to an active bed at this hospital
    const activeBed = await tx.bedBooking.findFirst({
      where: {
        hospitalId: params.hospitalId,
        patientId: existing.patientId,
        status: { in: [BedBookingStatus.BOOKED, BedBookingStatus.OCCUPIED] },
      },
      select: { id: true },
    });

    let admissionRequestId: string | null = null;
    if (!activeBed) {
      const existingPending = await tx.admissionRequest.findFirst({
        where: {
          hospitalId: params.hospitalId,
          patientId: existing.patientId,
          status: AdmissionRequestStatus.PENDING_BED,
        },
        select: { id: true },
      });

      if (existingPending) {
        const refreshed = await tx.admissionRequest.update({
          where: { id: existingPending.id },
          data: {
            doctorId: params.doctorProfileId,
            appointmentId: existing.id,
            reason: admissionReason,
            requestedAt: now,
          },
          select: { id: true },
        });
        admissionRequestId = refreshed.id;
      } else {
        const createdReq = await tx.admissionRequest.create({
          data: {
            hospitalId: params.hospitalId,
            patientId: existing.patientId,
            doctorId: params.doctorProfileId,
            appointmentId: existing.id,
            status: AdmissionRequestStatus.PENDING_BED,
            reason: admissionReason,
            requestedAt: now,
          },
          select: { id: true },
        });
        admissionRequestId = createdReq.id;
      }
    }

    const remainingInQueue = await tx.appointment.count({
      where: {
        doctorId: params.doctorProfileId,
        hospitalId: params.hospitalId,
        type: AppointmentType.DOCTOR,
        status: AppointmentStatus.ACCEPTED,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.doctorUserId,
        actorRole: Role.DOCTOR,
        action: "PATIENT_ADMITTED_BY_DOCTOR",
        entityType: "AdmissionRequest",
        entityId: admissionRequestId ?? updated.id,
        metadata: {
          hospitalId: params.hospitalId,
          doctorProfileId: params.doctorProfileId,
          patientId: existing.patientId,
          appointmentId: updated.id,
          appointmentNumber: updated.appointmentNumber,
          alreadyInBed: Boolean(activeBed),
          remainingInQueue,
        },
      },
    });

    return {
      id: updated.id,
      appointmentNumber: updated.appointmentNumber,
      status: "COMPLETED",
      patientId: existing.patientId,
      patientName: existing.patient.name,
      admissionRequestId,
      alreadyInBed: Boolean(activeBed),
      remainingInQueue,
    };
  });
}
