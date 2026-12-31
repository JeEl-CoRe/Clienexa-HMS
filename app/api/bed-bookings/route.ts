import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";
import { hospitalHasIcuAccess } from "@/lib/services/subscriptions";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST", "DOCTOR"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Your account is not linked to a connected hospital." },
      { status: 400 }
    );
  }

  const [dashboard, hasIcu] = await Promise.all([
    getHospitalBedBookingDashboard(guard.user.hospitalId),
    hospitalHasIcuAccess(guard.user.hospitalId),
  ]);

  const beds = hasIcu
    ? dashboard.beds
    : dashboard.beds.filter((b) => b.wardType !== "ICU");

  const summary = {
    ...dashboard.summary,
    totalBeds: beds.length,
    availableBeds: beds.filter((b) => b.status === "AVAILABLE").length,
    occupiedBeds: beds.filter((b) => b.status === "OCCUPIED").length,
    maintenanceBeds: beds.filter((b) => b.status === "MAINTENANCE").length,
  };

  return NextResponse.json(
    { ...dashboard, beds, summary, hasIcu },
    { status: 200 }
  );
}
