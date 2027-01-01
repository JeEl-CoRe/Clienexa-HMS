import {
  BED_CATEGORIES,
  BED_CATEGORY_MAP,
  computeAvailableBedCount,
  deriveBedCategoryStatus,
  formatPhysicalBedNumber,
  type BedCategoryType,
} from "@/lib/beds";
import { prisma } from "@/lib/db";
import { invalidateHospitalEntitlements } from "@/lib/services/subscriptions";
import type {
  UpdateBedPriceInput,
  UpsertBedCategoryInput,
} from "@/lib/validators/bed";
import { BedStatus, BedType, Prisma, Role } from "@/lib/generated/prisma/client";

async function syncPhysicalBedsFromCategory(
  tx: Prisma.TransactionClient,
  params: {
    hospitalId: string;
    categoryBedId: string;
    type: BedCategoryType;
    wardLabel: string;
    pricePerDay: number;
    targetTotalCount: number;
  }
): Promise<void> {
  // Always keep pricing and ward label synchronized on existing physical beds
  await tx.hospitalBed.updateMany({
    where: {
      hospitalId: params.hospitalId,
      wardType: params.type as BedType,
    },
    data: {
      categoryBedId: params.categoryBedId,
      wardLabel: params.wardLabel,
      pricePerDay: params.pricePerDay,
    },
  });

  const existingBeds = await tx.hospitalBed.findMany({
    where: {
      hospitalId: params.hospitalId,
      wardType: params.type as BedType,
    },
    orderBy: { bedNumber: "asc" },
    select: { id: true, bedNumber: true, status: true },
  });

  // Add new AVAILABLE physical beds when capacity increases
  if (params.targetTotalCount > existingBeds.length) {
    const existingNumbers = new Set(existingBeds.map((b) => b.bedNumber));
    const toCreate: Array<{
      hospitalId: string;
      categoryBedId: string;
      bedNumber: string;
      wardType: BedType;
      wardLabel: string;
      pricePerDay: number;
      status: BedStatus;
    }> = [];

    let idx = 1;
    while (existingBeds.length + toCreate.length < params.targetTotalCount) {
      const candidate = formatPhysicalBedNumber(params.type, idx);
      if (!existingNumbers.has(candidate)) {
        existingNumbers.add(candidate);
        toCreate.push({
          hospitalId: params.hospitalId,
          categoryBedId: params.categoryBedId,
          bedNumber: candidate,
          wardType: params.type as BedType,
          wardLabel: params.wardLabel,
          pricePerDay: params.pricePerDay,
          status: BedStatus.AVAILABLE,
        });
      }
      idx += 1;
    }

    if (toCreate.length > 0) {
      await tx.hospitalBed.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
    }
  }
}

export interface ReceptionistBedCategoryItem {
  id: string | null;
  type: BedCategoryType;
  label: string;
  ward: string;
  pricePerDay: number;
  totalCount: number;
  occupiedCount: number;
  maintenanceCount: number;
  availableCount: number;
  status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE";
  updatedAt: string | null;
}

export async function listHospitalBedCategories(
  hospitalId: string
): Promise<ReceptionistBedCategoryItem[]> {
  const rows = await prisma.bed.findMany({
    where: { hospitalId },
  });

  const byType = new Map(rows.map((r) => [r.type, r]));

  return BED_CATEGORIES.filter((meta) => meta.type !== "EMERGENCY").map(
    (meta) => {
    const existing = byType.get(meta.type as BedType);
    if (!existing) {
      return {
        id: null,
        type: meta.type,
        label: meta.label,
        ward: meta.defaultWard,
        pricePerDay: meta.defaultPricePerDay,
        totalCount: 0,
        occupiedCount: 0,
        maintenanceCount: 0,
        availableCount: 0,
        status: "OCCUPIED",
        updatedAt: null,
      };
    }

    const availableCount = computeAvailableBedCount(existing);
    return {
      id: existing.id,
      type: existing.type as BedCategoryType,
      label: meta.label,
      ward: existing.ward ?? meta.defaultWard,
      pricePerDay: existing.pricePerDay,
      totalCount: existing.totalCount,
      occupiedCount: existing.occupiedCount,
      maintenanceCount: existing.maintenanceCount,
      availableCount,
      status: deriveBedCategoryStatus(existing),
      updatedAt: existing.updatedAt.toISOString(),
    };
  });
}

export async function upsertHospitalBedCategory(params: {
  hospitalId: string;
  receptionistUserId: string;
  input: UpsertBedCategoryInput;
}): Promise<ReceptionistBedCategoryItem> {
  const meta = BED_CATEGORY_MAP[params.input.type];
  const wardName = params.input.ward?.trim() || meta.defaultWard;
  const derivedStatus = deriveBedCategoryStatus(params.input) as BedStatus;

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.bed.findUnique({
      where: {
        hospitalId_type: {
          hospitalId: params.hospitalId,
          type: params.input.type as BedType,
        },
      },
    });

    const saved = existing
      ? await tx.bed.update({
          where: { id: existing.id },
          data: {
            ward: wardName,
            pricePerDay: params.input.pricePerDay,
            totalCount: params.input.totalCount,
            occupiedCount: params.input.occupiedCount,
            maintenanceCount: params.input.maintenanceCount,
            status: derivedStatus,
          },
        })
      : await tx.bed.create({
          data: {
            hospitalId: params.hospitalId,
            bedNumber: params.input.type,
            ward: wardName,
            type: params.input.type as BedType,
            pricePerDay: params.input.pricePerDay,
            totalCount: params.input.totalCount,
            occupiedCount: params.input.occupiedCount,
            maintenanceCount: params.input.maintenanceCount,
            status: derivedStatus,
          },
        });

    await syncPhysicalBedsFromCategory(tx, {
      hospitalId: params.hospitalId,
      categoryBedId: saved.id,
      type: saved.type as BedCategoryType,
      wardLabel: saved.ward ?? meta.defaultWard,
      pricePerDay: saved.pricePerDay,
      targetTotalCount: saved.totalCount,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.receptionistUserId,
        actorRole: Role.RECEPTIONIST,
        action: existing ? "BED_CATEGORY_UPDATED" : "BED_CATEGORY_CREATED",
        entityType: "Bed",
        entityId: saved.id,
        metadata: {
          hospitalId: params.hospitalId,
          type: saved.type,
          previousTotal: existing?.totalCount ?? 0,
          newTotal: saved.totalCount,
          occupiedCount: saved.occupiedCount,
          maintenanceCount: saved.maintenanceCount,
          availableCount: computeAvailableBedCount(saved),
          previousPricePerDay: existing?.pricePerDay ?? null,
          newPricePerDay: saved.pricePerDay,
        },
      },
    });

    return {
      id: saved.id,
      type: saved.type as BedCategoryType,
      label: meta.label,
      ward: saved.ward ?? meta.defaultWard,
      pricePerDay: saved.pricePerDay,
      totalCount: saved.totalCount,
      occupiedCount: saved.occupiedCount,
      maintenanceCount: saved.maintenanceCount,
      availableCount: computeAvailableBedCount(saved),
      status: deriveBedCategoryStatus(saved),
      updatedAt: saved.updatedAt.toISOString(),
    };
  });

  invalidateHospitalEntitlements(params.hospitalId);
  return result;
}

export async function updateHospitalBedById(params: {
  bedId: string;
  hospitalId: string;
  receptionistUserId: string;
  input: UpdateBedPriceInput;
}): Promise<ReceptionistBedCategoryItem> {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.bed.findFirst({
      where: {
        id: params.bedId,
        hospitalId: params.hospitalId,
      },
    });

    if (!existing) {
      throw new Error("BED_NOT_FOUND");
    }

    const totalCount = params.input.totalCount ?? existing.totalCount;
    const occupiedCount = params.input.occupiedCount ?? existing.occupiedCount;
    const maintenanceCount =
      params.input.maintenanceCount ?? existing.maintenanceCount;

    if (occupiedCount + maintenanceCount > totalCount) {
      throw new Error("INVALID_BED_COUNTS");
    }

    const meta = BED_CATEGORY_MAP[existing.type as BedCategoryType];
    const derivedStatus = deriveBedCategoryStatus({
      totalCount,
      occupiedCount,
      maintenanceCount,
    }) as BedStatus;

    const updated = await tx.bed.update({
      where: { id: existing.id },
      data: {
        pricePerDay: params.input.pricePerDay,
        totalCount,
        occupiedCount,
        maintenanceCount,
        ward:
          params.input.ward !== undefined
            ? params.input.ward.trim() || meta.defaultWard
            : existing.ward,
        status: derivedStatus,
      },
    });

    await syncPhysicalBedsFromCategory(tx, {
      hospitalId: params.hospitalId,
      categoryBedId: updated.id,
      type: updated.type as BedCategoryType,
      wardLabel: updated.ward ?? meta.defaultWard,
      pricePerDay: updated.pricePerDay,
      targetTotalCount: updated.totalCount,
    });

    await tx.auditLog.create({
      data: {
        actorId: params.receptionistUserId,
        actorRole: Role.RECEPTIONIST,
        action: "BED_CATEGORY_UPDATED",
        entityType: "Bed",
        entityId: updated.id,
        metadata: {
          hospitalId: params.hospitalId,
          type: updated.type,
          totalCount: updated.totalCount,
          occupiedCount: updated.occupiedCount,
          maintenanceCount: updated.maintenanceCount,
          pricePerDay: updated.pricePerDay,
        },
      },
    });

    return {
      id: updated.id,
      type: updated.type as BedCategoryType,
      label: meta.label,
      ward: updated.ward ?? meta.defaultWard,
      pricePerDay: updated.pricePerDay,
      totalCount: updated.totalCount,
      occupiedCount: updated.occupiedCount,
      maintenanceCount: updated.maintenanceCount,
      availableCount: computeAvailableBedCount(updated),
      status: deriveBedCategoryStatus(updated),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });

  invalidateHospitalEntitlements(params.hospitalId);
  return result;
}
