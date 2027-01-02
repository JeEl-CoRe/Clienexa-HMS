import * as React from "react";
import { HospitalDashboardOverview } from "@/components/hospital-portal/dashboard-overview";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalOverview } from "@/lib/services/hospital-dashboard";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function HospitalOverviewContent(): Promise<React.JSX.Element> {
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

  const [overview, subscription] = await Promise.all([
    getHospitalOverview(user.hospitalId),
    getHospitalSubscriptionState(user.hospitalId),
  ]);

  return (
    <HospitalDashboardOverview
      overview={overview}
      subscription={subscription}
    />
  );
}

export default function HospitalDashboardPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-72 animate-pulse" />}
    >
      <HospitalOverviewContent />
    </React.Suspense>
  );
}
