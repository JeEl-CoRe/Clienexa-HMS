import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { Role } from "@/lib/generated/prisma/client";
import { purchaseSubscriptionAddon } from "@/lib/services/subscriptions";

const addonSchema = z.object({
  addonCode: z.enum(["ICU", "OT"]),
});

export async function POST(request: Request): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const guard = await requireApiRole(["HOSPITAL"], {
    allowWithoutActiveSubscription: true,
  });
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Hospital account is not linked to a hospital." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = addonSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid module code" },
      { status: 400 }
    );
  }

  try {
    const subscription = await purchaseSubscriptionAddon({
      hospitalId: guard.user.hospitalId,
      userId: guard.user.id,
      actorRole: Role.HOSPITAL,
      addonCode: parsed.data.addonCode,
    });
    return NextResponse.json({ subscription }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "NO_ACTIVE_PLAN") {
        return NextResponse.json(
          { error: "Activate a Monthly or Yearly plan before adding modules." },
          { status: 409 }
        );
      }
      if (error.message === "HOSPITAL_NO_ICU_BEDS") {
        return NextResponse.json(
          { error: "Configure ICU beds before adding the ICU Module." },
          { status: 400 }
        );
      }
      if (error.message === "HOSPITAL_NO_OT_ROOMS") {
        return NextResponse.json(
          { error: "Configure OT rooms before adding the OT Module." },
          { status: 400 }
        );
      }
      if (
        error.message === "ADDON_ALREADY_ACTIVE" ||
        error.message === "ICU_ALREADY_ACTIVE"
      ) {
        return NextResponse.json(
          { error: "This add-on module is already active on your current plan." },
          { status: 409 }
        );
      }
    }
    console.error("Hospital addon purchase error:", error);
    return NextResponse.json(
      { error: "Unable to activate add-on module right now." },
      { status: 500 }
    );
  }
}
