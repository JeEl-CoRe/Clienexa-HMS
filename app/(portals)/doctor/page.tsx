import * as React from "react";
import { ConsultationQueue } from "@/components/doctor/consultation-queue";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guards";
import { listDoctorAdmittedPatients } from "@/lib/services/doctor-admitted";
import { listDoctorAppointments } from "@/lib/services/doctor-appointments";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function DoctorDashboardContent(): Promise<React.JSX.Element> {
  const user = await requireRole("DOCTOR");

  if (!user.doctorProfileId || !user.hospitalId) {
    return (
      <Card className="rounded-2xl border border-surface-border bg-surface py-6 ring-0">
        <CardContent className="px-6 text-sm text-copy-muted">
          No connected hospital doctor profile is linked to your account.
        </CardContent>
      </Card>
    );
  }

  const sub = await getHospitalSubscriptionState(user.hospitalId);
  const canViewAdmitted = sub.hasBedBooking || sub.hasIcu;

  const [{ appointments, summary }, rawAdmittedPatients] = await Promise.all([
    listDoctorAppointments({
      doctorProfileId: user.doctorProfileId,
      doctorUserId: user.id,
      hospitalId: user.hospitalId,
    }),
    canViewAdmitted
      ? listDoctorAdmittedPatients({
          doctorProfileId: user.doctorProfileId,
          doctorUserId: user.id,
          hospitalId: user.hospitalId,
        })
      : Promise.resolve([]),
  ]);

  const admittedPatients = rawAdmittedPatients.filter((item) =>
    item.bed.wardType === "ICU" ? sub.hasIcu : sub.hasBedBooking
  );

  const todayIsoDate = new Date().toISOString().slice(0, 10);

  return (
    <ConsultationQueue
      initialAppointments={appointments}
      initialSummary={summary}
      initialAdmittedPatients={admittedPatients}
      todayIsoDate={todayIsoDate}
      hasBedBooking={sub.hasBedBooking}
      hasIcu={sub.hasIcu}
    />
  );
}

export default function DoctorPortalPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-surface-border bg-surface" />
      }
    >
      <DoctorDashboardContent />
    </React.Suspense>
  );
}
