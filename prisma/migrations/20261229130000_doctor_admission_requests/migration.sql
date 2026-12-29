-- CreateEnum
CREATE TYPE "AdmissionRequestStatus" AS ENUM ('PENDING_BED', 'ALLOTTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "admission_requests" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "status" "AdmissionRequestStatus" NOT NULL DEFAULT 'PENDING_BED',
    "reason" TEXT,
    "bedBookingId" TEXT,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "allottedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admission_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admission_requests_appointmentId_key" ON "admission_requests"("appointmentId");
CREATE UNIQUE INDEX "admission_requests_bedBookingId_key" ON "admission_requests"("bedBookingId");
CREATE INDEX "admission_requests_hospitalId_status_idx" ON "admission_requests"("hospitalId", "status");
CREATE INDEX "admission_requests_patientId_status_idx" ON "admission_requests"("patientId", "status");

-- AddForeignKey
ALTER TABLE "admission_requests" ADD CONSTRAINT "admission_requests_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "admission_requests" ADD CONSTRAINT "admission_requests_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "admission_requests" ADD CONSTRAINT "admission_requests_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "DoctorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "admission_requests" ADD CONSTRAINT "admission_requests_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "admission_requests" ADD CONSTRAINT "admission_requests_bedBookingId_fkey" FOREIGN KEY ("bedBookingId") REFERENCES "bed_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
