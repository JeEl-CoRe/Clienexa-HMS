import * as React from "react";
import { BedBookingWorkspace } from "@/components/bed-booking/bed-booking-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function DoctorEmergencyBedsContent(): Promise<React.JSX.Element> {
  const user = await requireRole("DOCTOR");

  if (!user.hospitalId || !user.doctorProfileId) {
    return (
      <Card className="rounded-2xl border border-surface-border bg-surface py-6 ring-0">
        <CardContent className="px-6 text-sm text-copy-muted">
          No connected hospital doctor profile is linked to your account.
        </CardContent>
      </Card>
    );
  }

  const [rawData, sub] = await Promise.all([
    getHospitalBedBookingDashboard(user.hospitalId),
    getHospitalSubscriptionState(user.hospitalId),
  ]);

  const beds = sub.hasIcu
    ? rawData.beds
    : rawData.beds.filter((b) => b.wardType !== "ICU");

  const initialData = {
    ...rawData,
    beds,
    summary: {
      ...rawData.summary,
      totalBeds: beds.length,
      availableBeds: beds.filter((b) => b.status === "AVAILABLE").length,
      occupiedBeds: beds.filter((b) => b.status === "OCCUPIED").length,
      maintenanceBeds: beds.filter((b) => b.status === "MAINTENANCE").length,
    },
  };

  return (
    <BedBookingWorkspace
      mode="DOCTOR"
      hospitalName={user.hospitalName ?? "Your Hospital"}
      initialData={initialData}
      hasIcu={sub.hasIcu}
    />
  );
}

export default function DoctorEmergencyBedsPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-64 animate-pulse" />}
    >
      <DoctorEmergencyBedsContent />
    </React.Suspense>
  );
}
