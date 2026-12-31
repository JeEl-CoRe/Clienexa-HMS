import * as React from "react";
import { redirect } from "next/navigation";
import { EmergencyIcuWorkspace } from "@/components/bed-booking/emergency-icu-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function EmergencyIcuContent(): Promise<React.JSX.Element> {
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

  const sub = await getHospitalSubscriptionState(user.hospitalId);
  if (!sub.hasActivePlan) {
    redirect("/receptionist/choose-plan");
  }
  // Dual Gate: requires BOTH Emergency & ICU subscription add-on AND ICU beds configured on the hospital
  if (!sub.hasIcu) {
    redirect("/receptionist/bed-booking");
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
