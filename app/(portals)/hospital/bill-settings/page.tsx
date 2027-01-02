import * as React from "react";
import { BillSettingsWorkspace } from "@/components/billing/bill-settings-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalBillSettings } from "@/lib/services/bill-settings";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function HospitalBillSettingsContent(): Promise<React.JSX.Element> {
  const user = await requireRole("HOSPITAL");
  if (!user.hospitalId) {
    return (
      <Card className="rounded-2xl border border-surface-border bg-surface py-6 ring-0">
        <CardContent className="px-6 text-sm text-copy-muted">
          No hospital is linked to this owner account.
        </CardContent>
      </Card>
    );
  }

  const [sub, settings] = await Promise.all([
    getHospitalSubscriptionState(user.hospitalId),
    getHospitalBillSettings(user.hospitalId),
  ]);

  return (
    <BillSettingsWorkspace
      initialSettings={settings}
      hasBedBooking={sub.hasBedBooking}
      hasIcu={sub.hasIcu}
      hasOt={sub.hasOt}
    />
  );
}

export default function HospitalBillSettingsPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-72 animate-pulse" />}
    >
      <HospitalBillSettingsContent />
    </React.Suspense>
  );
}
