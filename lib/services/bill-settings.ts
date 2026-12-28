import { prisma } from "@/lib/db";
import type { GstRatesConfig } from "@/lib/billing/calculations";
import type { UpdateBillSettingsInput } from "@/lib/validators/billing";
import { Role } from "@/lib/generated/prisma/client";

export interface BillSettingsView extends GstRatesConfig {
  id: string | null;
  hospitalId: string;
  logoUrl: string | null;
  signatureUrl: string | null;
  hospitalName: string;
  address: string;
  phone: string;
  email: string;
  regNo: string;
  gstin: string;
  billPrefix: string;
  nextBillSeq: number;
  bankName: string;
  bankAccountName: string;
  bankAccountNo: string;
  bankIfsc: string;
  upiId: string;
  terms: string;
  footerNote: string;
  nursingRatePerDay: number;
  defaultOtRate: number;
  defaultLabRate: number;
  defaultConsultationFee: number;
  defaultCosmeticRate: number;
  defaultMedicinePrice: number;
  updatedAt: string | null;
}

export interface BillHospitalSnapshot {
  logoUrl: string | null;
  signatureUrl: string | null;
  hospitalName: string;
  address: string;
  phone: string;
  email: string;
  regNo: string;
  gstin: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNo: string;
  bankIfsc: string;
  upiId: string;
  terms: string;
  footerNote: string;
}

const DEFAULT_TERMS = [
  "1. This bill must be settled in full at the time of discharge.",
  "2. Please retain this original bill for insurance/reimbursement claims.",
  "3. Subject to local jurisdiction only.",
].join("\n");

function dec(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value);
  if (value && typeof value === "object" && "toNumber" in value) {
    return (value as { toNumber: () => number }).toNumber();
  }
  return 0;
}

export function extractHospitalSnapshot(s: BillSettingsView): BillHospitalSnapshot {
  return {
    logoUrl: s.logoUrl,
    signatureUrl: s.signatureUrl,
    hospitalName: s.hospitalName,
    address: s.address,
    phone: s.phone,
    email: s.email,
    regNo: s.regNo,
    gstin: s.gstin,
    bankName: s.bankName,
    bankAccountName: s.bankAccountName,
    bankAccountNo: s.bankAccountNo,
    bankIfsc: s.bankIfsc,
    upiId: s.upiId,
    terms: s.terms,
    footerNote: s.footerNote,
  };
}

export function extractGstConfig(s: BillSettingsView): GstRatesConfig {
  return {
    roomGstThreshold: s.roomGstThreshold,
    consultationGstRate: s.consultationGstRate,
    testsGstRate: s.testsGstRate,
    nursingGstRate: s.nursingGstRate,
    otGstRate: s.otGstRate,
    icuRoomGstRate: s.icuRoomGstRate,
    standardRoomGstOverThresholdRate: s.standardRoomGstOverThresholdRate,
    inpatientPharmacyGstRate: s.inpatientPharmacyGstRate,
    outpatientMedicineGstDefaultRate: s.outpatientMedicineGstDefaultRate,
    cosmeticGstRate: s.cosmeticGstRate,
  };
}

export async function getHospitalBillSettings(
  hospitalId: string
): Promise<BillSettingsView> {
  const [hospital, existing] = await Promise.all([
    prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: {
        name: true,
        addressLine: true,
        area: true,
        city: true,
        state: true,
        postalCode: true,
        phone: true,
        email: true,
        licenseNumber: true,
      },
    }),
    prisma.billSetting.findUnique({ where: { hospitalId } }),
  ]);

  if (existing) {
    return {
      id: existing.id,
      hospitalId: existing.hospitalId,
      logoUrl: existing.logoUrl,
      signatureUrl: existing.signatureUrl,
      hospitalName: existing.hospitalName,
      address: existing.address,
      phone: existing.phone,
      email: existing.email ?? "",
      regNo: existing.regNo ?? "",
      gstin: existing.gstin ?? "",
      billPrefix: existing.billPrefix,
      nextBillSeq: existing.nextBillSeq,
      bankName: existing.bankName ?? "",
      bankAccountName: existing.bankAccountName ?? "",
      bankAccountNo: existing.bankAccountNo ?? "",
      bankIfsc: existing.bankIfsc ?? "",
      upiId: existing.upiId ?? "",
      terms: existing.terms ?? "",
      footerNote: existing.footerNote ?? "",
      nursingRatePerDay: existing.nursingRatePerDay,
      defaultOtRate: existing.defaultOtRate,
      defaultLabRate: existing.defaultLabRate,
      defaultConsultationFee: existing.defaultConsultationFee,
      defaultCosmeticRate: existing.defaultCosmeticRate,
      defaultMedicinePrice: existing.defaultMedicinePrice,
      roomGstThreshold: existing.roomGstThreshold,
      consultationGstRate: dec(existing.consultationGstRate),
      testsGstRate: dec(existing.testsGstRate),
      nursingGstRate: dec(existing.nursingGstRate),
      otGstRate: dec(existing.otGstRate),
      icuRoomGstRate: dec(existing.icuRoomGstRate),
      standardRoomGstOverThresholdRate: dec(
        existing.standardRoomGstOverThresholdRate
      ),
      inpatientPharmacyGstRate: dec(existing.inpatientPharmacyGstRate),
      outpatientMedicineGstDefaultRate: dec(
        existing.outpatientMedicineGstDefaultRate
      ),
      cosmeticGstRate: dec(existing.cosmeticGstRate),
      updatedAt: existing.updatedAt.toISOString(),
    };
  }

  const fullAddress = [
    hospital.addressLine,
    hospital.area,
    hospital.city,
    hospital.state,
    hospital.postalCode,
  ]
    .filter(Boolean)
    .join(", ");

  return {
    id: null,
    hospitalId,
    logoUrl: null,
    signatureUrl: null,
    hospitalName: hospital.name,
    address: fullAddress,
    phone: hospital.phone,
    email: hospital.email ?? "",
    regNo: hospital.licenseNumber ?? "",
    gstin: "",
    billPrefix: "INV",
    nextBillSeq: 1,
    bankName: "",
    bankAccountName: hospital.name,
    bankAccountNo: "",
    bankIfsc: "",
    upiId: "",
    terms: DEFAULT_TERMS,
    footerNote: "Thank you for trusting us with your care. Wish you a speedy recovery.",
    nursingRatePerDay: 500,
    defaultOtRate: 15000,
    defaultLabRate: 600,
    defaultConsultationFee: 500,
    defaultCosmeticRate: 25000,
    defaultMedicinePrice: 120,
    roomGstThreshold: 5000,
    consultationGstRate: 0,
    testsGstRate: 0,
    nursingGstRate: 0,
    otGstRate: 0,
    icuRoomGstRate: 0,
    standardRoomGstOverThresholdRate: 5,
    inpatientPharmacyGstRate: 0,
    outpatientMedicineGstDefaultRate: 5,
    cosmeticGstRate: 18,
    updatedAt: null,
  };
}

export async function saveHospitalBillSettings(params: {
  hospitalId: string;
  actorUserId: string;
  input: UpdateBillSettingsInput;
}): Promise<BillSettingsView> {
  const { input, hospitalId, actorUserId } = params;

  await prisma.$transaction(async (tx) => {
    const saved = await tx.billSetting.upsert({
      where: { hospitalId },
      create: {
        hospitalId,
        hospitalName: input.hospitalName,
        address: input.address,
        phone: input.phone,
        email: input.email || null,
        regNo: input.regNo || null,
        gstin: input.gstin || null,
        billPrefix: input.billPrefix.toUpperCase(),
        bankName: input.bankName || null,
        bankAccountName: input.bankAccountName || null,
        bankAccountNo: input.bankAccountNo || null,
        bankIfsc: input.bankIfsc || null,
        upiId: input.upiId || null,
        terms: input.terms || null,
        footerNote: input.footerNote || null,
        nursingRatePerDay: input.nursingRatePerDay,
        defaultOtRate: input.defaultOtRate,
        defaultLabRate: input.defaultLabRate,
        defaultConsultationFee: input.defaultConsultationFee,
        defaultCosmeticRate: input.defaultCosmeticRate,
        defaultMedicinePrice: input.defaultMedicinePrice,
        roomGstThreshold: input.roomGstThreshold,
        consultationGstRate: input.consultationGstRate,
        testsGstRate: input.testsGstRate,
        nursingGstRate: input.nursingGstRate,
        otGstRate: input.otGstRate,
        icuRoomGstRate: input.icuRoomGstRate,
        standardRoomGstOverThresholdRate: input.standardRoomGstOverThresholdRate,
        inpatientPharmacyGstRate: input.inpatientPharmacyGstRate,
        outpatientMedicineGstDefaultRate: input.outpatientMedicineGstDefaultRate,
        cosmeticGstRate: input.cosmeticGstRate,
      },
      update: {
        hospitalName: input.hospitalName,
        address: input.address,
        phone: input.phone,
        email: input.email || null,
        regNo: input.regNo || null,
        gstin: input.gstin || null,
        billPrefix: input.billPrefix.toUpperCase(),
        bankName: input.bankName || null,
        bankAccountName: input.bankAccountName || null,
        bankAccountNo: input.bankAccountNo || null,
        bankIfsc: input.bankIfsc || null,
        upiId: input.upiId || null,
        terms: input.terms || null,
        footerNote: input.footerNote || null,
        nursingRatePerDay: input.nursingRatePerDay,
        defaultOtRate: input.defaultOtRate,
        defaultLabRate: input.defaultLabRate,
        defaultConsultationFee: input.defaultConsultationFee,
        defaultCosmeticRate: input.defaultCosmeticRate,
        defaultMedicinePrice: input.defaultMedicinePrice,
        roomGstThreshold: input.roomGstThreshold,
        consultationGstRate: input.consultationGstRate,
        testsGstRate: input.testsGstRate,
        nursingGstRate: input.nursingGstRate,
        otGstRate: input.otGstRate,
        icuRoomGstRate: input.icuRoomGstRate,
        standardRoomGstOverThresholdRate: input.standardRoomGstOverThresholdRate,
        inpatientPharmacyGstRate: input.inpatientPharmacyGstRate,
        outpatientMedicineGstDefaultRate: input.outpatientMedicineGstDefaultRate,
        cosmeticGstRate: input.cosmeticGstRate,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: actorUserId,
        actorRole: Role.RECEPTIONIST,
        action: "BILL_SETTINGS_UPDATED",
        entityType: "BillSetting",
        entityId: saved.id,
        metadata: {
          hospitalId,
          billPrefix: saved.billPrefix,
          gstin: saved.gstin,
          roomGstThreshold: saved.roomGstThreshold,
        },
      },
    });
  });

  return getHospitalBillSettings(hospitalId);
}

export async function updateBillSettingAssetUrl(params: {
  hospitalId: string;
  kind: "logo" | "signature";
  assetUrl: string | null;
}): Promise<BillSettingsView> {
  const current = await getHospitalBillSettings(params.hospitalId);
  await prisma.billSetting.upsert({
    where: { hospitalId: params.hospitalId },
    create: {
      hospitalId: params.hospitalId,
      hospitalName: current.hospitalName,
      address: current.address,
      phone: current.phone,
      email: current.email || null,
      regNo: current.regNo || null,
      gstin: current.gstin || null,
      billPrefix: current.billPrefix,
      terms: current.terms || null,
      footerNote: current.footerNote || null,
      ...(params.kind === "logo"
        ? { logoUrl: params.assetUrl }
        : { signatureUrl: params.assetUrl }),
    },
    update:
      params.kind === "logo"
        ? { logoUrl: params.assetUrl }
        : { signatureUrl: params.assetUrl },
  });
  return getHospitalBillSettings(params.hospitalId);
}
