-- CreateEnum
CREATE TYPE "BedBookingType" AS ENUM ('ROUTINE', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "BedBookingStatus" AS ENUM ('BOOKED', 'OCCUPIED', 'TRANSFERRED', 'DISCHARGED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BedBookingPriority" AS ENUM ('CRITICAL', 'HIGH');

-- CreateTable
CREATE TABLE "beds" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "categoryBedId" TEXT,
    "bedNumber" TEXT NOT NULL,
    "wardType" "BedType" NOT NULL,
    "wardLabel" TEXT NOT NULL,
    "pricePerDay" INTEGER NOT NULL,
    "status" "BedStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "beds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bed_bookings" (
    "id" TEXT NOT NULL,
    "bookingNumber" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "bedId" TEXT NOT NULL,
    "doctorId" TEXT,
    "booking_type" "BedBookingType" NOT NULL,
    "priority" "BedBookingPriority",
    "status" "BedBookingStatus" NOT NULL DEFAULT 'OCCUPIED',
    "admissionDate" TIMESTAMP(3) NOT NULL,
    "expectedDischargeDate" TIMESTAMP(3),
    "actualDischargeDate" TIMESTAMP(3),
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "booked_by" TEXT NOT NULL,
    "bookedByRole" "Role" NOT NULL,
    "transferredFromBedId" TEXT,
    "transferredFromBookingId" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bed_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "beds_hospitalId_wardType_status_idx" ON "beds"("hospitalId", "wardType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "beds_hospitalId_bedNumber_key" ON "beds"("hospitalId", "bedNumber");

-- CreateIndex
CREATE UNIQUE INDEX "bed_bookings_bookingNumber_key" ON "bed_bookings"("bookingNumber");

-- CreateIndex
CREATE INDEX "bed_bookings_hospitalId_status_idx" ON "bed_bookings"("hospitalId", "status");

-- CreateIndex
CREATE INDEX "bed_bookings_hospitalId_booking_type_idx" ON "bed_bookings"("hospitalId", "booking_type");

-- CreateIndex
CREATE INDEX "bed_bookings_patientId_idx" ON "bed_bookings"("patientId");

-- CreateIndex
CREATE INDEX "bed_bookings_bedId_idx" ON "bed_bookings"("bedId");

-- Database-level double-booking guard: at most one active (BOOKED or OCCUPIED) booking per bed
CREATE UNIQUE INDEX "bed_bookings_one_active_per_bed_idx"
  ON "bed_bookings" ("bedId")
  WHERE "status" IN ('BOOKED', 'OCCUPIED');

-- AddForeignKey
ALTER TABLE "beds" ADD CONSTRAINT "beds_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds" ADD CONSTRAINT "beds_categoryBedId_fkey" FOREIGN KEY ("categoryBedId") REFERENCES "Bed"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_bookings" ADD CONSTRAINT "bed_bookings_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_bookings" ADD CONSTRAINT "bed_bookings_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_bookings" ADD CONSTRAINT "bed_bookings_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_bookings" ADD CONSTRAINT "bed_bookings_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "DoctorProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_bookings" ADD CONSTRAINT "bed_bookings_booked_by_fkey" FOREIGN KEY ("booked_by") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_bookings" ADD CONSTRAINT "bed_bookings_transferredFromBedId_fkey" FOREIGN KEY ("transferredFromBedId") REFERENCES "beds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bed_bookings" ADD CONSTRAINT "bed_bookings_transferredFromBookingId_fkey" FOREIGN KEY ("transferredFromBookingId") REFERENCES "bed_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Non-destructive backfill: populate individual physical beds from existing ward category counters
INSERT INTO "beds" (
    "id",
    "hospitalId",
    "categoryBedId",
    "bedNumber",
    "wardType",
    "wardLabel",
    "pricePerDay",
    "status",
    "createdAt",
    "updatedAt"
)
SELECT
    'pbed_' || substr(md5(b."id" || ':' || gs::text), 1, 20),
    b."hospitalId",
    b."id",
    CASE b."type"
        WHEN 'GENERAL' THEN 'G-' || (100 + gs)::text
        WHEN 'SEMI_PRIVATE' THEN 'SP-' || (200 + gs)::text
        WHEN 'PRIVATE' THEN 'P-' || (300 + gs)::text
        WHEN 'ICU' THEN 'ICU-' || lpad(gs::text, 2, '0')
        WHEN 'EMERGENCY' THEN 'EMG-' || lpad(gs::text, 2, '0')
    END,
    b."type",
    COALESCE(
        NULLIF(b."ward", ''),
        CASE b."type"
            WHEN 'GENERAL' THEN 'General Ward'
            WHEN 'SEMI_PRIVATE' THEN 'Semi-Private Wing'
            WHEN 'PRIVATE' THEN 'Private Suites'
            WHEN 'ICU' THEN 'Intensive Care Unit'
            WHEN 'EMERGENCY' THEN 'Emergency Bay'
        END
    ),
    b."pricePerDay",
    CASE
        WHEN gs <= b."occupiedCount" THEN 'OCCUPIED'::"BedStatus"
        WHEN gs <= b."occupiedCount" + b."maintenanceCount" THEN 'MAINTENANCE'::"BedStatus"
        ELSE 'AVAILABLE'::"BedStatus"
    END,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Bed" b
CROSS JOIN LATERAL generate_series(1, GREATEST(b."totalCount", 0)) AS gs
ON CONFLICT ("hospitalId", "bedNumber") DO NOTHING;
