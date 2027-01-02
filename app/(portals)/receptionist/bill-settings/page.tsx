import * as React from "react";
import { redirect } from "next/navigation";
import { BillSettingsWorkspace } from "@/components/billing/bill-settings-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalBillSettings } from "@/lib/services/bill-settings";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function BillSettingsContent(): Promise<React.JSX.Element> {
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

  const settings = await getHospitalBillSettings(user.hospitalId);
  return (
    <BillSettingsWorkspace
      initialSettings={settings}
      hasBedBooking={sub.hasBedBooking}
      hasIcu={sub.hasIcu}
      hasOt={sub.hasOt}
    />
  );
}

export default function ReceptionistBillSettingsPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-64 animate-pulse" />}
    >
      <BillSettingsContent />
    </React.Suspense>
  );
}
