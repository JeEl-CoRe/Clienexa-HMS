import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { listDoctorAdmittedPatients } from "@/lib/services/doctor-admitted";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["DOCTOR"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.doctorProfileId || !guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Doctor account is not linked to a hospital profile." },
      { status: 400 }
    );
  }

  const admittedPatients = await listDoctorAdmittedPatients({
    doctorProfileId: guard.user.doctorProfileId,
    doctorUserId: guard.user.id,
    hospitalId: guard.user.hospitalId,
  });

  return NextResponse.json({ admittedPatients }, { status: 200 });
}
