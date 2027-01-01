import * as React from "react";
import { redirect } from "next/navigation";
import { BedPricingManager } from "@/components/receptionist/bed-pricing-manager";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { listHospitalBedCategories } from "@/lib/services/receptionist-beds";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function ReceptionistBedsContent(): Promise<React.JSX.Element> {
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
  if (!sub.hasBedBooking && !sub.hasIcu) {
    redirect("/receptionist");
  }

  const rawCategories = await listHospitalBedCategories(user.hospitalId);
  const categories = rawCategories.filter((c) =>
    c.type === "ICU" ? sub.hasIcu : sub.hasBedBooking
  );

  return (
    <BedPricingManager
      hospitalName={user.hospitalName ?? "Your Hospital"}
      initialCategories={categories}
    />
  );
}

export default function ReceptionistBedsPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-surface-border bg-surface" />
      }
    >
      <ReceptionistBedsContent />
    </React.Suspense>
  );
}
