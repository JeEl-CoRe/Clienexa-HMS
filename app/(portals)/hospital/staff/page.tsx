import * as React from "react";
import { HospitalStaffManager } from "@/components/hospital-portal/staff-manager";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { listHospitalStaffAndCodes } from "@/lib/services/hospital-dashboard";

async function HospitalStaffContent(): Promise<React.JSX.Element> {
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

  const data = await listHospitalStaffAndCodes(user.hospitalId);
  return (
    <HospitalStaffManager
      initialStaff={data.staff}
      initialCodes={data.codes}
    />
  );
}

export default function HospitalStaffPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-72 animate-pulse" />}
    >
      <HospitalStaffContent />
    </React.Suspense>
  );
}
