-- CreateEnum
CREATE TYPE "PharmacyPaymentStatus" AS ENUM ('PAID', 'PARTIAL', 'DUE');

-- AlterTable: Prescription pharmacy billing & payment tracking
ALTER TABLE "Prescription"
  ADD COLUMN "pharmacyBillAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "pharmacyPaidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "pharmacyPaymentStatus" "PharmacyPaymentStatus" NOT NULL DEFAULT 'DUE',
  ADD COLUMN "pharmacyPaymentMode" "PaymentMode",
  ADD COLUMN "pharmacyPaymentRef" TEXT,
  ADD COLUMN "pharmacyPaidAt" TIMESTAMP(3);

-- AlterTable: PrescriptionItem optional per-unit price recorded at dispense
ALTER TABLE "PrescriptionItem"
  ADD COLUMN "unitPrice" DECIMAL(12,2);

-- AlterTable: payments auto-sync deduplication & pharmacy payment flag
ALTER TABLE "payments"
  ADD COLUMN "isPharmacyPayment" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "sourceRef" TEXT;

-- CreateIndex: prevent duplicate auto-synced pharmacy payments on the same bill
CREATE UNIQUE INDEX "payments_billId_sourceRef_key" ON "payments"("billId", "sourceRef");
