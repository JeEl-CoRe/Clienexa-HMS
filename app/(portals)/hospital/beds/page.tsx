import * as React from "react";
import { HospitalBedsManager } from "@/components/hospital-portal/beds-manager";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { listHospitalBedsForManager } from "@/lib/services/hospital-dashboard";

async function HospitalBedsContent(): Promise<React.JSX.Element> {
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

  const data = await listHospitalBedsForManager(user.hospitalId);
  return (
    <HospitalBedsManager
      initialHasIcu={data.hasIcu}
      initialWards={data.wards}
      initialBeds={data.beds}
    />
  );
}

export default function HospitalBedsPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-72 animate-pulse" />}
    >
      <HospitalBedsContent />
    </React.Suspense>
  );
}
