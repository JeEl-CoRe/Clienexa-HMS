-- CreateEnum
CREATE TYPE "SubscriptionPlanCode" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SubscriptionAddonCode" AS ENUM ('ICU');

-- AlterTable
ALTER TABLE "Hospital" ADD COLUMN     "ownerId" TEXT;

-- AlterTable
ALTER TABLE "StaffProfile" ADD COLUMN     "isOwner" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "planCode" "SubscriptionPlanCode" NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "basePrice" INTEGER NOT NULL,
    "totalPrice" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paymentMode" TEXT NOT NULL DEFAULT 'DEMO',
    "paymentRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_addons" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "addonCode" "SubscriptionAddonCode" NOT NULL,
    "price" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "purchasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_addons_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "subscriptions_hospitalId_status_expiresAt_idx" ON "subscriptions"("hospitalId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_addons_subscriptionId_addonCode_key" ON "subscription_addons"("subscriptionId", "addonCode");

-- AddForeignKey
ALTER TABLE "Hospital" ADD CONSTRAINT "Hospital_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_addons" ADD CONSTRAINT "subscription_addons_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Safe non-destructive backfill: mark existing receptionists as owners of their hospitals
UPDATE "StaffProfile" sp
SET "isOwner" = true
WHERE sp."department" = 'RECEPTION'::"StaffDepartment";

UPDATE "Hospital" h
SET "ownerId" = sub."userId"
FROM (
  SELECT DISTINCT ON ("hospitalId") "hospitalId", "userId"
  FROM "StaffProfile"
  WHERE "department" = 'RECEPTION'::"StaffDepartment"
  ORDER BY "hospitalId", "id"
) sub
WHERE h."id" = sub."hospitalId"
  AND h."ownerId" IS NULL;

-- Safe non-destructive backfill: give every existing hospital an ACTIVE Yearly plan including ICU
INSERT INTO "subscriptions" (
    "id",
    "hospitalId",
    "ownerUserId",
    "planCode",
    "status",
    "basePrice",
    "totalPrice",
    "currency",
    "startsAt",
    "expiresAt",
    "paymentMode",
    "paymentRef",
    "createdAt",
    "updatedAt"
)
SELECT
    'sub_legacy_' || substr(md5(h."id"), 1, 18),
    h."id",
    h."ownerId",
    'YEARLY'::"SubscriptionPlanCode",
    'ACTIVE'::"SubscriptionStatus",
    9999,
    12998,
    'INR',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP + INTERVAL '1 year',
    'DEMO',
    'LEGACY-DEFAULT-PLAN',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Hospital" h
WHERE NOT EXISTS (
    SELECT 1 FROM "subscriptions" s WHERE s."hospitalId" = h."id"
);

INSERT INTO "subscription_addons" (
    "id",
    "subscriptionId",
    "addonCode",
    "price",
    "isActive",
    "purchasedAt",
    "createdAt"
)
SELECT
    'subadd_icu_' || substr(md5(s."id"), 1, 18),
    s."id",
    'ICU'::"SubscriptionAddonCode",
    2999,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "subscriptions" s
WHERE s."paymentRef" = 'LEGACY-DEFAULT-PLAN'
ON CONFLICT ("subscriptionId", "addonCode") DO NOTHING;
