import { prisma } from "@/lib/db";
import { round2 } from "@/lib/billing/calculations";
import { syncOpenInpatientBillForPatientTx } from "@/lib/services/billing";
import type {
  DispenseOrderInput,
  SettlePharmacyPaymentInput,
} from "@/lib/validators/pharmacy";
import {
  BedBookingStatus,
  PaymentMode,
  PharmacyPaymentStatus,
  PrescriptionStatus,
  Role,
} from "@/lib/generated/prisma/client";

function num(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value);
  if (value && typeof value === "object" && "toNumber" in value) {
    return (value as { toNumber: () => number }).toNumber();
  }
  return 0;
}

export interface PharmacyPrescriptionItemRow {
  id: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  unitPrice: number | null;
  instructions: string | null;
  isOutOfStock: boolean;
  isDispensed: boolean;
  dispensedAt: string | null;
  dispensedByName: string | null;
}

export interface PharmacyPrescriptionRecord {
  id: string;
  appointmentNumber: string | null;
  diagnosis: string;
  notes: string | null;
  fileUrl: string | null;
  status: "PENDING_DISPENSE" | "PARTIALLY_DISPENSED" | "DISPENSED";
  hasOutOfStock: boolean;
  outOfStockCount: number;
  isAdmitted: boolean;
  admittedBedLabel: string | null;
  pharmacyBillAmount: number;
  pharmacyPaidAmount: number;
  pharmacyDueAmount: number;
  pharmacyPaymentStatus: "PAID" | "PARTIAL" | "DUE";
  pharmacyPaymentMode: "CASH" | "UPI" | "CARD" | "INSURANCE" | null;
  pharmacyPaymentRef: string | null;
  pharmacyPaidAt: string | null;
  createdAt: string;
  updatedAt: string;
  patient: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  };
  prescribedBy: {
    id: string;
    name: string;
    role: string;
  };
  items: PharmacyPrescriptionItemRow[];
}

export interface PharmacySummary {
  pendingOrders: number;
  outOfStockOrders: number;
  outOfStockItems: number;
  pendingItems: number;
  completedOrders: number;
}

export type PharmacyView = "queue" | "history" | "all";

export async function listPharmacyPrescriptions(params: {
  hospitalId: string;
  view?: PharmacyView;
}): Promise<{
  prescriptions: PharmacyPrescriptionRecord[];
  summary: PharmacySummary;
  defaultMedicinePrice: number;
}> {
  const view = params.view ?? "queue";
  const statusFilter =
    view === "queue"
      ? {
          in: [
            PrescriptionStatus.PENDING_DISPENSE,
            PrescriptionStatus.PARTIALLY_DISPENSED,
          ],
        }
      : view === "history"
        ? PrescriptionStatus.DISPENSED
        : undefined;

  const [
    rows,
    activeOrders,
    completedOrders,
    pendingItems,
    totalOutOfStockOrders,
    totalOutOfStockItems,
    activeBookings,
    billSetting,
  ] = await Promise.all([
    prisma.prescription.findMany({
      where: {
        hospitalId: params.hospitalId,
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      orderBy:
        view === "history" ? [{ updatedAt: "desc" }] : [{ createdAt: "desc" }],
      include: {
        patient: {
          select: { id: true, name: true, email: true, phone: true },
        },
        prescribedBy: {
          select: { id: true, name: true, role: true },
        },
        appointment: {
          select: { appointmentNumber: true },
        },
        items: {
          orderBy: [{ medicineName: "asc" }],
          include: {
            dispensedBy: { select: { name: true } },
          },
        },
      },
    }),
    prisma.prescription.findMany({
      where: {
        hospitalId: params.hospitalId,
        status: {
          in: [
            PrescriptionStatus.PENDING_DISPENSE,
            PrescriptionStatus.PARTIALLY_DISPENSED,
          ],
        },
      },
      select: {
        id: true,
        items: { select: { isOutOfStock: true } },
      },
    }),
    prisma.prescription.count({
      where: {
        hospitalId: params.hospitalId,
        status: PrescriptionStatus.DISPENSED,
      },
    }),
    prisma.prescriptionItem.count({
      where: {
        isDispensed: false,
        prescription: {
          hospitalId: params.hospitalId,
          status: {
            in: [
              PrescriptionStatus.PENDING_DISPENSE,
              PrescriptionStatus.PARTIALLY_DISPENSED,
            ],
          },
        },
      },
    }),
    prisma.prescription.count({
      where: {
        hospitalId: params.hospitalId,
        items: { some: { isOutOfStock: true } },
      },
    }),
    prisma.prescriptionItem.count({
      where: {
        isOutOfStock: true,
        prescription: { hospitalId: params.hospitalId },
      },
    }),
    prisma.bedBooking.findMany({
      where: {
        hospitalId: params.hospitalId,
        status: { in: [BedBookingStatus.BOOKED, BedBookingStatus.OCCUPIED] },
      },
      select: {
        patientId: true,
        bed: { select: { bedNumber: true, wardLabel: true } },
      },
    }),
    prisma.billSetting.findUnique({
      where: { hospitalId: params.hospitalId },
      select: { defaultMedicinePrice: true },
    }),
  ]);

  const defaultMedicinePrice = billSetting?.defaultMedicinePrice ?? 120;
  const admittedByPatient = new Map<string, string>();
  for (const booking of activeBookings) {
    admittedByPatient.set(
      booking.patientId,
      `${booking.bed.bedNumber} (${booking.bed.wardLabel})`
    );
  }

  const activeOutOfStockOrders = activeOrders.filter((o) =>
    o.items.some((i) => i.isOutOfStock)
  ).length;
  const readyOrders = activeOrders.length - activeOutOfStockOrders;

  const mapped: PharmacyPrescriptionRecord[] = rows.map((rx) => {
    const outOfStockCount = rx.items.filter((i) => i.isOutOfStock).length;
    const admittedBedLabel = admittedByPatient.get(rx.patient.id) ?? null;

    // For legacy dispensed orders where pharmacyBillAmount was not stored yet, compute fallback
    const storedBillAmount = round2(num(rx.pharmacyBillAmount));
    const computedFallback = round2(
      rx.items
        .filter((i) => i.isDispensed && !i.isOutOfStock)
        .reduce(
          (sum, i) =>
            sum +
            (i.unitPrice !== null ? num(i.unitPrice) : defaultMedicinePrice) *
              i.quantity,
          0
        )
    );
    const pharmacyBillAmount =
      storedBillAmount > 0 ? storedBillAmount : computedFallback;
    // All dispatched orders are paid at Pharmacy (view-only on Hospital Bill)
    const pharmacyPaidAmount =
      rx.status === PrescriptionStatus.DISPENSED
        ? pharmacyBillAmount
        : round2(num(rx.pharmacyPaidAmount));
    const pharmacyDueAmount =
      rx.status === PrescriptionStatus.DISPENSED
        ? 0
        : round2(Math.max(0, pharmacyBillAmount - pharmacyPaidAmount));

    return {
      id: rx.id,
      appointmentNumber: rx.appointment?.appointmentNumber ?? null,
      diagnosis: rx.diagnosis,
      notes: rx.notes,
      fileUrl: rx.fileUrl,
      status: rx.status,
      hasOutOfStock: outOfStockCount > 0,
      outOfStockCount,
      isAdmitted: admittedBedLabel !== null,
      admittedBedLabel,
      pharmacyBillAmount,
      pharmacyPaidAmount,
      pharmacyDueAmount,
      pharmacyPaymentStatus:
        rx.status === PrescriptionStatus.DISPENSED
          ? PharmacyPaymentStatus.PAID
          : rx.pharmacyPaymentStatus,
      pharmacyPaymentMode: rx.pharmacyPaymentMode,
      pharmacyPaymentRef: rx.pharmacyPaymentRef,
      pharmacyPaidAt: rx.pharmacyPaidAt ? rx.pharmacyPaidAt.toISOString() : null,
      createdAt: rx.createdAt.toISOString(),
      updatedAt: rx.updatedAt.toISOString(),
      patient: rx.patient,
      prescribedBy: {
        id: rx.prescribedBy.id,
        name: rx.prescribedBy.name,
        role: rx.prescribedBy.role,
      },
      items: rx.items.map((item) => ({
        id: item.id,
        medicineName: item.medicineName,
        dosage: item.dosage,
        frequency: item.frequency,
        duration: item.duration,
        quantity: item.quantity,
        unitPrice: item.unitPrice !== null ? num(item.unitPrice) : null,
        instructions: item.instructions,
        isOutOfStock: item.isOutOfStock,
        isDispensed: item.isDispensed,
        dispensedAt: item.dispensedAt ? item.dispensedAt.toISOString() : null,
        dispensedByName: item.dispensedBy?.name ?? null,
      })),
    };
  });

  if (view === "queue") {
    // Show ready-to-dispense orders first, then out-of-stock hold orders, newest first within each group
    mapped.sort((a, b) => {
      const aHold = a.hasOutOfStock ? 1 : 0;
      const bHold = b.hasOutOfStock ? 1 : 0;
      if (aHold !== bHold) return aHold - bHold;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }

  return {
    prescriptions: mapped,
    summary: {
      pendingOrders: readyOrders,
      outOfStockOrders: totalOutOfStockOrders,
      outOfStockItems: totalOutOfStockItems,
      pendingItems,
      completedOrders,
    },
    defaultMedicinePrice,
  };
}

export async function setPrescriptionItemOutOfStock(params: {
  prescriptionId: string;
  itemId: string;
  hospitalId: string;
  pharmacistUserId: string;
  isOutOfStock: boolean;
}): Promise<{
  prescriptionId: string;
  itemId: string;
  medicineName: string;
  isOutOfStock: boolean;
  outOfStockCount: number;
}> {
  return prisma.$transaction(async (tx) => {
    const prescription = await tx.prescription.findFirst({
      where: {
        id: params.prescriptionId,
        hospitalId: params.hospitalId,
      },
      include: {
        items: {
          select: {
            id: true,
            medicineName: true,
            isOutOfStock: true,
            isDispensed: true,
          },
        },
      },
    });

    if (!prescription) {
      throw new Error("PRESCRIPTION_NOT_FOUND");
    }

    if (prescription.status === PrescriptionStatus.DISPENSED) {
      throw new Error("ALREADY_FULLY_DISPENSED");
    }

    const targetItem = prescription.items.find((i) => i.id === params.itemId);
    if (!targetItem) {
      throw new Error("ITEM_NOT_FOUND");
    }

    await tx.prescriptionItem.update({
      where: { id: targetItem.id },
      data: params.isOutOfStock
        ? {
            isOutOfStock: true,
            isDispensed: false,
            dispensedAt: null,
            dispensedById: null,
          }
        : {
            isOutOfStock: false,
          },
    });

    const outOfStockCount = prescription.items.reduce((count, item) => {
      const nextFlag =
        item.id === targetItem.id ? params.isOutOfStock : item.isOutOfStock;
      return count + (nextFlag ? 1 : 0);
    }, 0);

    await tx.auditLog.create({
      data: {
        actorId: params.pharmacistUserId,
        actorRole: Role.PHARMACY,
        action: params.isOutOfStock
          ? "PHARMACY_ITEM_MARKED_OUT_OF_STOCK"
          : "PHARMACY_ITEM_RESTOCKED",
        entityType: "Prescription",
        entityId: prescription.id,
        metadata: {
          hospitalId: params.hospitalId,
          itemId: targetItem.id,
          medicineName: targetItem.medicineName,
          isOutOfStock: params.isOutOfStock,
          outOfStockCount,
        },
      },
    });

    return {
      prescriptionId: prescription.id,
      itemId: targetItem.id,
      medicineName: targetItem.medicineName,
      isOutOfStock: params.isOutOfStock,
      outOfStockCount,
    };
  });
}

function resolvePharmacyPaymentValues(params: {
  billAmount: number;
  requestedStatus: "PAID" | "PARTIAL" | "DUE";
  requestedPaidAmount?: number;
  requestedMode?: "CASH" | "UPI" | "CARD" | "INSURANCE";
  requestedRef?: string;
  now: Date;
}): {
  pharmacyPaidAmount: number;
  pharmacyDueAmount: number;
  pharmacyPaymentStatus: PharmacyPaymentStatus;
  pharmacyPaymentMode: PaymentMode | null;
  pharmacyPaymentRef: string | null;
  pharmacyPaidAt: Date | null;
} {
  const safeTotal = round2(Math.max(0, params.billAmount));
  let paid = 0;

  if (params.requestedStatus === "PAID") {
    paid = safeTotal;
  } else if (params.requestedStatus === "PARTIAL") {
    paid = round2(
      Math.min(safeTotal, Math.max(0, params.requestedPaidAmount ?? 0))
    );
  } else {
    paid = 0;
  }

  const due = round2(Math.max(0, safeTotal - paid));
  const status: PharmacyPaymentStatus =
    safeTotal > 0 && paid >= safeTotal
      ? PharmacyPaymentStatus.PAID
      : paid > 0
        ? PharmacyPaymentStatus.PARTIAL
        : PharmacyPaymentStatus.DUE;

  return {
    pharmacyPaidAmount: paid,
    pharmacyDueAmount: due,
    pharmacyPaymentStatus: status,
    pharmacyPaymentMode:
      paid > 0 ? ((params.requestedMode ?? "CASH") as PaymentMode) : null,
    pharmacyPaymentRef:
      paid > 0 && params.requestedRef?.trim()
        ? params.requestedRef.trim()
        : null,
    pharmacyPaidAt: paid > 0 ? params.now : null,
  };
}

export async function dispensePrescriptionOrder(params: {
  prescriptionId: string;
  hospitalId: string;
  pharmacistUserId: string;
  input?: DispenseOrderInput;
}): Promise<{
  prescriptionId: string;
  dispensedItemsCount: number;
  notReceivedItemsCount: number;
  prescriptionStatus: "DISPENSED";
  pharmacyBillAmount: number;
  pharmacyPaidAmount: number;
  pharmacyDueAmount: number;
  pharmacyPaymentStatus: "PAID" | "PARTIAL" | "DUE";
  syncedToOpenBill: boolean;
  dispensedAt: string;
}> {
  return prisma.$transaction(async (tx) => {
    // Strictly scoped to pharmacist's assigned hospitalId (cross-hospital IDOR prevention)
    const [prescription, billSetting] = await Promise.all([
      tx.prescription.findFirst({
        where: {
          id: params.prescriptionId,
          hospitalId: params.hospitalId,
        },
        include: {
          items: {
            select: {
              id: true,
              quantity: true,
              unitPrice: true,
              isOutOfStock: true,
              isDispensed: true,
            },
          },
        },
      }),
      tx.billSetting.findUnique({
        where: { hospitalId: params.hospitalId },
        select: { defaultMedicinePrice: true },
      }),
    ]);

    if (!prescription) {
      throw new Error("PRESCRIPTION_NOT_FOUND");
    }

    if (prescription.status === PrescriptionStatus.DISPENSED) {
      throw new Error("ALREADY_FULLY_DISPENSED");
    }

    const defaultMedicinePrice = billSetting?.defaultMedicinePrice ?? 120;
    const priceOverrideMap = new Map<string, number>();
    for (const entry of params.input?.itemUnitPrices ?? []) {
      priceOverrideMap.set(entry.itemId, round2(Math.max(0, entry.unitPrice)));
    }

    const notReceivedItemsCount = prescription.items.filter(
      (i) => i.isOutOfStock
    ).length;
    const inStockItems = prescription.items.filter((i) => !i.isOutOfStock);

    const now = new Date();
    let dispensedItemsCount = 0;
    let pharmacyBillAmount = 0;

    // Dispense all in-stock medicines and persist their exact unit prices
    for (const item of inStockItems) {
      const unitPrice =
        priceOverrideMap.get(item.id) ??
        (item.unitPrice !== null ? num(item.unitPrice) : defaultMedicinePrice);
      pharmacyBillAmount = round2(pharmacyBillAmount + unitPrice * item.quantity);

      await tx.prescriptionItem.update({
        where: { id: item.id },
        data: {
          unitPrice,
          isDispensed: true,
          dispensedAt: now,
          dispensedById: params.pharmacistUserId,
        },
      });
      if (!item.isDispensed) {
        dispensedItemsCount += 1;
      }
    }

    if (inStockItems.length === 0 && params.input?.orderTotalOverride !== undefined) {
      pharmacyBillAmount = round2(Math.max(0, params.input.orderTotalOverride));
    }

    if (notReceivedItemsCount > 0) {
      await tx.prescriptionItem.updateMany({
        where: {
          prescriptionId: prescription.id,
          isOutOfStock: true,
        },
        data: {
          isDispensed: false,
          dispensedAt: null,
          dispensedById: null,
        },
      });
    }

    // Patient pays directly at the pharmacy counter; always record 100% PAID so Hospital Bill shows pharmacy for view-only with ₹0 balance due
    const payment = resolvePharmacyPaymentValues({
      billAmount: pharmacyBillAmount,
      requestedStatus: "PAID",
      requestedPaidAmount: pharmacyBillAmount,
      requestedMode: params.input?.paymentMode,
      requestedRef: params.input?.paymentRef,
      now,
    });

    await tx.prescription.update({
      where: { id: prescription.id },
      data: {
        status: PrescriptionStatus.DISPENSED,
        pharmacyBillAmount,
        pharmacyPaidAmount: payment.pharmacyPaidAmount,
        pharmacyPaymentStatus: payment.pharmacyPaymentStatus,
        pharmacyPaymentMode: payment.pharmacyPaymentMode,
        pharmacyPaymentRef: payment.pharmacyPaymentRef,
        pharmacyPaidAt: payment.pharmacyPaidAt,
      },
    });

    // Live-sync into the patient's open PROVISIONAL inpatient bill (if admitted & bill open)
    const syncedToOpenBill = await syncOpenInpatientBillForPatientTx(tx, {
      hospitalId: params.hospitalId,
      patientId: prescription.patientId,
      actorUserId: params.pharmacistUserId,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.pharmacistUserId,
        actorRole: Role.PHARMACY,
        action: "PHARMACY_ORDER_DISPENSED",
        entityType: "Prescription",
        entityId: prescription.id,
        metadata: {
          hospitalId: params.hospitalId,
          dispensedItemsCount,
          notReceivedItemsCount,
          pharmacyBillAmount,
          pharmacyPaidAmount: payment.pharmacyPaidAmount,
          pharmacyDueAmount: payment.pharmacyDueAmount,
          pharmacyPaymentStatus: payment.pharmacyPaymentStatus,
          syncedToOpenBill,
        },
      },
    });

    return {
      prescriptionId: prescription.id,
      dispensedItemsCount,
      notReceivedItemsCount,
      prescriptionStatus: "DISPENSED",
      pharmacyBillAmount,
      pharmacyPaidAmount: payment.pharmacyPaidAmount,
      pharmacyDueAmount: payment.pharmacyDueAmount,
      pharmacyPaymentStatus: payment.pharmacyPaymentStatus,
      syncedToOpenBill,
      dispensedAt: now.toISOString(),
    };
  });
}

export async function updateDispensedPharmacyPayment(params: {
  prescriptionId: string;
  hospitalId: string;
  pharmacistUserId: string;
  input: SettlePharmacyPaymentInput;
}): Promise<{
  prescriptionId: string;
  pharmacyBillAmount: number;
  pharmacyPaidAmount: number;
  pharmacyDueAmount: number;
  pharmacyPaymentStatus: "PAID" | "PARTIAL" | "DUE";
  syncedToOpenBill: boolean;
}> {
  return prisma.$transaction(async (tx) => {
    const [prescription, billSetting] = await Promise.all([
      tx.prescription.findFirst({
        where: {
          id: params.prescriptionId,
          hospitalId: params.hospitalId,
        },
        include: {
          items: {
            where: { isDispensed: true, isOutOfStock: false },
            select: { quantity: true, unitPrice: true },
          },
        },
      }),
      tx.billSetting.findUnique({
        where: { hospitalId: params.hospitalId },
        select: { defaultMedicinePrice: true },
      }),
    ]);

    if (!prescription) {
      throw new Error("PRESCRIPTION_NOT_FOUND");
    }
    if (prescription.status !== PrescriptionStatus.DISPENSED) {
      throw new Error("NOT_DISPENSED_YET");
    }

    const defaultMedicinePrice = billSetting?.defaultMedicinePrice ?? 120;
    const storedBillAmount = round2(num(prescription.pharmacyBillAmount));
    const computedFallback = round2(
      prescription.items.reduce(
        (sum, i) =>
          sum +
          (i.unitPrice !== null ? num(i.unitPrice) : defaultMedicinePrice) *
            i.quantity,
        0
      )
    );
    const pharmacyBillAmount =
      storedBillAmount > 0 ? storedBillAmount : computedFallback;

    const now = new Date();
    const payment = resolvePharmacyPaymentValues({
      billAmount: pharmacyBillAmount,
      requestedStatus: params.input.paymentStatus,
      requestedPaidAmount: params.input.paidAmount,
      requestedMode: params.input.paymentMode,
      requestedRef: params.input.paymentRef,
      now,
    });

    await tx.prescription.update({
      where: { id: prescription.id },
      data: {
        pharmacyBillAmount,
        pharmacyPaidAmount: payment.pharmacyPaidAmount,
        pharmacyPaymentStatus: payment.pharmacyPaymentStatus,
        pharmacyPaymentMode: payment.pharmacyPaymentMode,
        pharmacyPaymentRef: payment.pharmacyPaymentRef,
        pharmacyPaidAt: payment.pharmacyPaidAt,
      },
    });

    // Update auto-synced pharmacy payment in-place on any open PROVISIONAL inpatient bill
    const syncedToOpenBill = await syncOpenInpatientBillForPatientTx(tx, {
      hospitalId: params.hospitalId,
      patientId: prescription.patientId,
      actorUserId: params.pharmacistUserId,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.pharmacistUserId,
        actorRole: Role.PHARMACY,
        action: "PHARMACY_PAYMENT_UPDATED",
        entityType: "Prescription",
        entityId: prescription.id,
        metadata: {
          hospitalId: params.hospitalId,
          pharmacyBillAmount,
          pharmacyPaidAmount: payment.pharmacyPaidAmount,
          pharmacyDueAmount: payment.pharmacyDueAmount,
          pharmacyPaymentStatus: payment.pharmacyPaymentStatus,
          syncedToOpenBill,
        },
      },
    });

    return {
      prescriptionId: prescription.id,
      pharmacyBillAmount,
      pharmacyPaidAmount: payment.pharmacyPaidAmount,
      pharmacyDueAmount: payment.pharmacyDueAmount,
      pharmacyPaymentStatus: payment.pharmacyPaymentStatus,
      syncedToOpenBill,
    };
  });
}
