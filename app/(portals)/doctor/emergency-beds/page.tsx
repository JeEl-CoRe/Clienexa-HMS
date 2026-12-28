import * as React from "react";
import { BedBookingWorkspace } from "@/components/bed-booking/bed-booking-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";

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

  const initialData = await getHospitalBedBookingDashboard(user.hospitalId);
  return (
    <BedBookingWorkspace
      mode="DOCTOR"
      hospitalName={user.hospitalName ?? "Your Hospital"}
      initialData={initialData}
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
