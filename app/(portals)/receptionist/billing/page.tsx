import * as React from "react";
import { BillingWorkspace } from "@/components/billing/billing-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getReceptionistBillingDashboard } from "@/lib/services/billing";

async function BillingContent(): Promise<React.JSX.Element> {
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

  const data = await getReceptionistBillingDashboard(user.hospitalId);
  return (
    <BillingWorkspace
      initialAdmitted={data.admittedPatients}
      initialOutpatients={data.outpatients}
      initialBills={data.bills}
      initialSettings={data.settings}
    />
  );
}

export default function ReceptionistBillingPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-64 animate-pulse" />}
    >
      <BillingContent />
    </React.Suspense>
  );
}
