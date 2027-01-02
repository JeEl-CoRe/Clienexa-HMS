-- AlterEnum
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'HOSPITAL';

-- AlterTable: add single-use tracking columns to HospitalInviteCode (preserves all existing codes and data)
ALTER TABLE "HospitalInviteCode" ALTER COLUMN "maxUses" SET DEFAULT 1;
ALTER TABLE "HospitalInviteCode" ADD COLUMN IF NOT EXISTS "usedAt" TIMESTAMP(3);
ALTER TABLE "HospitalInviteCode" ADD COLUMN IF NOT EXISTS "usedByUserId" TEXT;
ALTER TABLE "HospitalInviteCode" ADD COLUMN IF NOT EXISTS "createdById" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalInviteCode_createdById_idx" ON "HospitalInviteCode"("createdById");
CREATE INDEX IF NOT EXISTS "HospitalInviteCode_usedByUserId_idx" ON "HospitalInviteCode"("usedByUserId");
