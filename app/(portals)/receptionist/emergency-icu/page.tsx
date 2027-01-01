import * as React from "react";
import { EmergencyIcuWorkspace } from "@/components/bed-booking/emergency-icu-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";

async function EmergencyIcuContent(): Promise<React.JSX.Element> {
  // Dual Gate enforced centrally via requireRole:
  // active plan + Emergency & ICU subscription add-on + ICU beds configured on hospital
  const user = await requireRole("RECEPTIONIST", { requiredModule: "ICU" });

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
    <EmergencyIcuWorkspace
      hospitalName={user.hospitalName ?? "Your Hospital"}
      initialData={initialData}
    />
  );
}

export default function ReceptionistEmergencyIcuPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-64 animate-pulse" />}
    >
      <EmergencyIcuContent />
    </React.Suspense>
  );
}
