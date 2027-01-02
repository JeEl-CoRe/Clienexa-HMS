import * as React from "react";
import { redirect } from "next/navigation";
import { AppointmentQueue } from "@/components/receptionist/appointment-queue";
import { computeAvailableBedCount } from "@/lib/beds";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import {
  listHospitalAppointments,
  listHospitalDoctors,
} from "@/lib/services/receptionist-appointments";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function ReceptionistQueueContent(): Promise<React.JSX.Element> {
  const user = await requireRole("RECEPTIONIST");
  if (user.hospitalId) {
    const sub = await getHospitalSubscriptionState(user.hospitalId);
    if (!sub.hasActivePlan) {
      redirect("/receptionist/choose-plan");
    }
    const hospitalId = user.hospitalId;
    const showAvailableBeds = sub.hasBedBooking || sub.hasIcu;
    const excludedTypes: ("EMERGENCY" | "GENERAL" | "SEMI_PRIVATE" | "PRIVATE" | "ICU")[] = [
      "EMERGENCY",
      ...(!sub.hasBedBooking
        ? (["GENERAL", "SEMI_PRIVATE", "PRIVATE"] as const)
        : []),
      ...(!sub.hasIcu ? (["ICU"] as const) : []),
    ];

    const [hospitalBeds, appointments, doctors] = await Promise.all([
      showAvailableBeds
        ? prisma.bed.findMany({
            where: {
              hospitalId,
              type: {
                notIn: excludedTypes,
              },
            },
            select: {
              totalCount: true,
              occupiedCount: true,
              maintenanceCount: true,
            },
          })
        : Promise.resolve([]),
      listHospitalAppointments(hospitalId),
      listHospitalDoctors(hospitalId),
    ]);

    const availableBeds = hospitalBeds.reduce(
      (sum, bed) => sum + computeAvailableBedCount(bed),
      0
    );

    return (
      <AppointmentQueue
        initialAppointments={appointments}
        initialDoctors={doctors}
        initialAvailableBeds={availableBeds}
        showAvailableBeds={showAvailableBeds}
        receptionistName={user.name}
      />
    );
  }

  return (
    <AppointmentQueue
      initialAppointments={[]}
      initialDoctors={[]}
      initialAvailableBeds={0}
      showAvailableBeds={false}
      receptionistName={user.name}
    />
  );
}

export default function ReceptionistPortalPage(): React.JSX.Element {
  return (
    <React.Suspense
      fallback={
        <div className="glass-card h-64 animate-pulse" />
      }
    >
      <ReceptionistQueueContent />
    </React.Suspense>
  );
}
