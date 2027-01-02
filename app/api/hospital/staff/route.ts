import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { listHospitalStaffAndCodes } from "@/lib/services/hospital-dashboard";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["HOSPITAL"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Hospital account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const data = await listHospitalStaffAndCodes(guard.user.hospitalId);
  return NextResponse.json(data, { status: 200 });
}
