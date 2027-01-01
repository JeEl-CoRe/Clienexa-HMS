import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { listDoctorAdmittedPatients } from "@/lib/services/doctor-admitted";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["DOCTOR"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.doctorProfileId || !guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Doctor account is not linked to a hospital profile." },
      { status: 400 }
    );
  }

  const sub = await getHospitalSubscriptionState(guard.user.hospitalId);
  if (!sub.hasBedBooking && !sub.hasIcu) {
    return NextResponse.json(
      {
        code: "MODULE_LOCKED",
        error:
          "Inpatient admission modules are not enabled on your hospital's current plan.",
      },
      { status: 403 }
    );
  }

  const rawAdmittedPatients = await listDoctorAdmittedPatients({
    doctorProfileId: guard.user.doctorProfileId,
    doctorUserId: guard.user.id,
    hospitalId: guard.user.hospitalId,
  });

  const admittedPatients = rawAdmittedPatients.filter((item) =>
    item.bed.wardType === "ICU" ? sub.hasIcu : sub.hasBedBooking
  );

  return NextResponse.json({ admittedPatients }, { status: 200 });
}
