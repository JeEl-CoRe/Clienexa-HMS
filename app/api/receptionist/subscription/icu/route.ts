import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { purchaseIcuAddon } from "@/lib/services/subscriptions";

export async function POST(request: Request): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 }
    );
  }

  const guard = await requireApiRole(["RECEPTIONIST"], {
    allowWithoutActiveSubscription: true,
  });
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Receptionist account is not linked to a hospital." },
      { status: 400 }
    );
  }

  try {
    const subscription = await purchaseIcuAddon({
      hospitalId: guard.user.hospitalId,
      userId: guard.user.id,
    });
    return NextResponse.json({ subscription }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "NO_ACTIVE_PLAN") {
        return NextResponse.json(
          { error: "Activate a Monthly or Yearly plan before adding the Emergency & ICU module." },
          { status: 409 }
        );
      }
      if (error.message === "HOSPITAL_NO_ICU_BEDS") {
        return NextResponse.json(
          {
            error:
              "Your hospital was connected without ICU beds. Emergency & ICU features require ICU beds configured on your hospital.",
          },
          { status: 400 }
        );
      }
      if (error.message === "ICU_ALREADY_ACTIVE") {
        return NextResponse.json(
          { error: "The Emergency & ICU Module is already active on your current plan." },
          { status: 409 }
        );
      }
    }
    console.error("Purchase ICU addon error:", error);
    return NextResponse.json(
      { error: "Unable to activate ICU module right now." },
      { status: 500 }
    );
  }
}
