import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { getHospitalBedBookingDashboard } from "@/lib/services/bed-bookings";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST", "DOCTOR"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Your account is not linked to a connected hospital." },
      { status: 400 }
    );
  }

  const dashboard = await getHospitalBedBookingDashboard(guard.user.hospitalId);
  return NextResponse.json(dashboard, { status: 200 });
}
