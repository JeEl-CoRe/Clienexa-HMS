import * as React from "react";
import { OperationTheaterWorkspace } from "@/components/ot/operation-theater-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalOtDashboard } from "@/lib/services/operation-theater";

async function OperationTheaterContent(): Promise<React.JSX.Element> {
  // Dual Gate enforced centrally via requireRole:
  // active plan + Operation Theater add-on + OT rooms configured on hospital
  const user = await requireRole("RECEPTIONIST", { requiredModule: "OT" });

  if (!user.hospitalId) {
    return (
      <Card className="rounded-2xl border border-surface-border bg-surface py-6 ring-0">
        <CardContent className="px-6 text-sm text-copy-muted">
          No connected hospital is linked to your receptionist account.
        </CardContent>
      </Card>
    );
  }

  const initialData = await getHospitalOtDashboard(user.hospitalId);

  return (
    <OperationTheaterWorkspace
      hospitalName={user.hospitalName ?? "Your Hospital"}
      initialData={initialData}
    />
  );
}

export default function ReceptionistOperationTheaterPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<div className="glass-card h-72 animate-pulse" />}
    >
      <OperationTheaterContent />
    </React.Suspense>
  );
}
