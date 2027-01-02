import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST", "DOCTOR", "PHARMACY"], {
    allowWithoutActiveSubscription: true,
  });
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const subscription = await getHospitalSubscriptionState(guard.user.hospitalId);
  return NextResponse.json({ subscription }, { status: 200 });
}
