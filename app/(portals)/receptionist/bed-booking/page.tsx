import * as React from "react";
import { BedBookingWorkspace } from "@/components/bed-booking/bed-booking-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";

async function ReceptionistBedBookingContent(): Promise<React.JSX.Element> {
  const user = await requireRole("RECEPTIONIST");

  if (!user.hospitalId) {
    return (
      <Card className="rounded-2xl border border-surface-border bg-surface py-6 ring-0">
        <CardContent className="px-6 text-sm text-copy-muted">
          No connected hospital is linked to your receptionist account.
        </CardContent>
      </Card>
    );
  }

  const initialData = await getHospitalBedBookingDashboard(user.hospitalId);
  return (
    <BedBookingWorkspace
      mode="RECEPTIONIST"
      hospitalName={user.hospitalName ?? "Your Hospital"}
      initialData={initialData}
    />
  );
}

export default function ReceptionistBedBookingPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-64 animate-pulse" />}
    >
      <ReceptionistBedBookingContent />
    </React.Suspense>
  );
}
