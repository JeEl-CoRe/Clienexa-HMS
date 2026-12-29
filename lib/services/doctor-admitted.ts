import { getBedCategoryLabel } from "@/lib/beds";
import { prisma } from "@/lib/db";
import { computeAgeFromDob } from "@/lib/services/patient-identity";
import { toNumericWeight, type PatientVitalsSnapshot } from "@/lib/vitals";
import { BedBookingStatus, BedType } from "@/lib/generated/prisma/client";

export interface AdmittedPatientPrescriptionItem {
  id: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  instructions: string | null;
  isOutOfStock: boolean;
  isDispensed: boolean;
}

export interface AdmittedPatientPrescription {
  id: string;
  diagnosis: string;
  notes: string | null;
  fileUrl: string | null;
  status: "PENDING_DISPENSE" | "PARTIALLY_DISPENSED" | "DISPENSED";
  prescribedByName: string;
  createdAt: string;
  items: AdmittedPatientPrescriptionItem[];
}

export interface AdmittedPatientItem {
  bookingId: string;
  bookingNumber: string;
  bookingType: "ROUTINE" | "EMERGENCY";
  priority: "CRITICAL" | "HIGH" | null;
  status: "BOOKED" | "OCCUPIED";
  admissionDate: string;
  expectedDischargeDate: string | null;
  reason: string;
  notes: string | null;
  bed: {
    id: string;
    bedNumber: string;
    wardType: BedType;
    wardTypeLabel: string;
    wardLabel: string;
    pricePerDay: number;
  };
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
  vitals: PatientVitalsSnapshot;
  prescriptions: AdmittedPatientPrescription[];
}

/**
 * Lists all currently admitted patients (BOOKED or OCCUPIED beds) in this doctor's hospital
 * assigned to this doctor (or booked by this doctor / unassigned), along with all prescriptions
 * issued during their inpatient stay so the doctor can write multiple prescriptions as needed.
 */
export async function listDoctorAdmittedPatients(params: {
  doctorProfileId: string;
  doctorUserId: string;
  hospitalId: string;
}): Promise<AdmittedPatientItem[]> {
  const bookings = await prisma.bedBooking.findMany({
    where: {
      hospitalId: params.hospitalId,
      status: { in: [BedBookingStatus.BOOKED, BedBookingStatus.OCCUPIED] },
      OR: [
        { doctorId: params.doctorProfileId },
        { bookedById: params.doctorUserId },
        { doctorId: null },
      ],
    },
    orderBy: [{ admissionDate: "desc" }, { createdAt: "desc" }],
    include: {
      bed: {
        select: {
          id: true,
          bedNumber: true,
          wardType: true,
          wardLabel: true,
          pricePerDay: true,
        },
      },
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
            },
          },
        },
      },
    },
  });

  if (bookings.length === 0) return [];

  const patientIds = Array.from(new Set(bookings.map((b) => b.patient.id)));
  const prescriptions = await prisma.prescription.findMany({
    where: {
      hospitalId: params.hospitalId,
      patientId: { in: patientIds },
    },
    orderBy: { createdAt: "desc" },
    include: {
      prescribedBy: { select: { name: true } },
      items: {
        orderBy: { medicineName: "asc" },
        select: {
          id: true,
          medicineName: true,
          dosage: true,
          frequency: true,
          duration: true,
          quantity: true,
          instructions: true,
          isOutOfStock: true,
          isDispensed: true,
        },
      },
    },
  });

  const rxByPatient = new Map<string, typeof prescriptions>();
  for (const rx of prescriptions) {
    const list = rxByPatient.get(rx.patientId) ?? [];
    list.push(rx);
    rxByPatient.set(rx.patientId, list);
  }

  return bookings.map((b) => {
    // Include prescriptions issued from the start of admission day onward (so day-1 prescriptions always appear)
    const admissionDayStart = new Date(b.admissionDate);
    admissionDayStart.setUTCHours(0, 0, 0, 0);
    const createdDayStart = new Date(b.createdAt);
    createdDayStart.setUTCHours(0, 0, 0, 0);
    const cutoffMs = Math.min(
      admissionDayStart.getTime(),
      createdDayStart.getTime()
    );

    const patientRxList = (rxByPatient.get(b.patient.id) ?? []).filter(
      (rx) => rx.createdAt.getTime() >= cutoffMs
    );

    return {
      bookingId: b.id,
      bookingNumber: b.bookingNumber,
      bookingType: b.bookingType,
      priority: b.priority,
      status: b.status === BedBookingStatus.BOOKED ? "BOOKED" : "OCCUPIED",
      admissionDate: b.admissionDate.toISOString(),
      expectedDischargeDate: b.expectedDischargeDate
        ? b.expectedDischargeDate.toISOString()
        : null,
      reason: b.reason,
      notes: b.notes,
      bed: {
        id: b.bed.id,
        bedNumber: b.bed.bedNumber,
        wardType: b.bed.wardType,
        wardTypeLabel: getBedCategoryLabel(b.bed.wardType),
        wardLabel: b.bed.wardLabel,
        pricePerDay: b.bed.pricePerDay,
      },
      patient: {
        id: b.patient.id,
        name: b.patient.name,
        email: b.patient.email,
        phone: b.patient.phone,
        age: computeAgeFromDob(b.patient.patientProfile?.dateOfBirth),
        gender: b.patient.patientProfile?.gender ?? null,
        bloodGroup: b.patient.patientProfile?.bloodGroup ?? null,
        allergies: b.patient.patientProfile?.allergies ?? null,
      },
      vitals: {
        bp: b.patient.patientProfile?.vitalBp ?? null,
        pulse: b.patient.patientProfile?.vitalPulse ?? null,
        weightKg: toNumericWeight(b.patient.patientProfile?.vitalWeightKg),
        sugar: b.patient.patientProfile?.vitalSugar ?? null,
      },
      prescriptions: patientRxList.map((rx) => ({
        id: rx.id,
        diagnosis: rx.diagnosis,
        notes: rx.notes,
        fileUrl: rx.fileUrl,
        status: rx.status,
        prescribedByName: rx.prescribedBy.name,
        createdAt: rx.createdAt.toISOString(),
        items: rx.items,
      })),
    };
  });
}
