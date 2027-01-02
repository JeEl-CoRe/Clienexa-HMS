import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Your account is not linked to a connected hospital." },
      { status: 400 }
    );
  }

  const sub = await getHospitalSubscriptionState(guard.user.hospitalId);
  if (!sub.hasBedBooking && !sub.hasIcu) {
    return NextResponse.json(
      {
        code: "MODULE_LOCKED",
        error:
          "Bed Booking and Emergency & ICU modules are not enabled on your hospital's plan.",
      },
      { status: 403 }
    );
  }

  const dashboard = await getHospitalBedBookingDashboard(guard.user.hospitalId);

  const isEntitledWard = (wardType: string): boolean =>
    wardType === "ICU" ? sub.hasIcu : wardType !== "EMERGENCY" && sub.hasBedBooking;

  const beds = dashboard.beds.filter((b) => isEntitledWard(b.wardType));
  const bookings = dashboard.bookings.filter((b) =>
    isEntitledWard(b.bed.wardType)
  );

  const summary = {
    ...dashboard.summary,
    totalBeds: beds.length,
    availableBeds: beds.filter((b) => b.status === "AVAILABLE").length,
    occupiedBeds: beds.filter((b) => b.status === "OCCUPIED").length,
    maintenanceBeds: beds.filter((b) => b.status === "MAINTENANCE").length,
    routineActiveBookings: bookings.filter(
      (b) =>
        b.bed.wardType !== "ICU" &&
        (b.status === "BOOKED" || b.status === "OCCUPIED")
    ).length,
    emergencyActiveBookings: bookings.filter(
      (b) =>
        b.bed.wardType === "ICU" &&
        (b.status === "BOOKED" || b.status === "OCCUPIED")
    ).length,
  };

  return NextResponse.json(
    {
      ...dashboard,
      beds,
      bookings,
      summary,
      hasBedBooking: sub.hasBedBooking,
      hasIcu: sub.hasIcu,
    },
    { status: 200 }
  );
}
