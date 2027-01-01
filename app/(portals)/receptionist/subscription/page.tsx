import * as React from "react";
import { MySubscriptionView } from "@/components/subscription/my-subscription-view";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function MySubscriptionContent(): Promise<React.JSX.Element> {
  const user = await requireRole("RECEPTIONIST", {
    allowWithoutActiveSubscription: true,
  });
  if (!user.hospitalId) {
    return (
      <Card className="rounded-2xl border border-surface-border bg-surface py-6 ring-0">
        <CardContent className="px-6 text-sm text-copy-muted">
          No hospital is linked to your receptionist account.
        </CardContent>
      </Card>
    );
  }

  const sub = await getHospitalSubscriptionState(user.hospitalId);
  return <MySubscriptionView initialSubscription={sub} />;
}

export default function ReceptionistSubscriptionPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-72 animate-pulse" />}
    >
      <MySubscriptionContent />
    </React.Suspense>
  );
}
