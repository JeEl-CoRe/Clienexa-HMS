import * as React from "react";
import { MySubscriptionView } from "@/components/subscription/my-subscription-view";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function HospitalPlanContent(): Promise<React.JSX.Element> {
  const user = await requireRole("HOSPITAL", {
    allowWithoutActiveSubscription: true,
  });
  if (!user.hospitalId) {
    return (
      <Card className="rounded-2xl border border-surface-border bg-surface py-6 ring-0">
        <CardContent className="px-6 text-sm text-copy-muted">
          No hospital is linked to this owner account.
        </CardContent>
      </Card>
    );
  }

  const sub = await getHospitalSubscriptionState(user.hospitalId);
  return <MySubscriptionView initialSubscription={sub} />;
}

export default function HospitalPlanPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-72 animate-pulse" />}
    >
      <HospitalPlanContent />
    </React.Suspense>
  );
}
