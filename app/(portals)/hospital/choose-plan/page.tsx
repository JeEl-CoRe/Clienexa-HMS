import * as React from "react";
import { ChoosePlanView } from "@/components/subscription/choose-plan-view";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function HospitalChoosePlanContent(): Promise<React.JSX.Element> {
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
  return (
    <ChoosePlanView
      hospitalName={sub.hospitalName}
      currentSubscription={sub}
    />
  );
}

export default function HospitalChoosePlanPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-96 animate-pulse" />}
    >
      <HospitalChoosePlanContent />
    </React.Suspense>
  );
}
