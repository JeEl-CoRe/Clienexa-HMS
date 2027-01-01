import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { activateSubscriptionPlan } from "@/lib/services/subscriptions";

const activateSchema = z.object({
  planCode: z.enum(["MONTHLY", "YEARLY"]),
  includeIcu: z.boolean().default(false),
});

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = activateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid subscription plan" },
      { status: 400 }
    );
  }

  try {
    const subscription = await activateSubscriptionPlan({
      hospitalId: guard.user.hospitalId,
      userId: guard.user.id,
      planCode: parsed.data.planCode,
      includeIcu: parsed.data.includeIcu,
    });
    return NextResponse.json({ subscription }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "HOSPITAL_NO_ICU_BEDS") {
      return NextResponse.json(
        {
          error:
            "Your hospital was connected without ICU beds. Emergency & ICU features require ICU beds configured on your hospital.",
        },
        { status: 400 }
      );
    }
    console.error("Activate subscription error:", error);
    return NextResponse.json(
      { error: "Unable to activate subscription plan right now." },
      { status: 500 }
    );
  }
}
