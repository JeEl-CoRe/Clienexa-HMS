import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  listHospitalBedCategories,
  upsertHospitalBedCategory,
} from "@/lib/services/receptionist-beds";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";
import { upsertBedCategorySchema } from "@/lib/validators/bed";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Receptionist account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const [categories, sub] = await Promise.all([
    listHospitalBedCategories(guard.user.hospitalId),
    getHospitalSubscriptionState(guard.user.hospitalId),
  ]);
  if (!sub.hasBedBooking && !sub.hasIcu) {
    return NextResponse.json(
      {
        code: "MODULE_LOCKED",
        error:
          "Bed Pricing requires either the Bed Booking or Emergency & ICU subscription module.",
      },
      { status: 403 }
    );
  }
  const visible = categories.filter((c) =>
    c.type === "ICU" ? sub.hasIcu : sub.hasBedBooking
  );
  return NextResponse.json(
    { categories: visible, hasBedBooking: sub.hasBedBooking, hasIcu: sub.hasIcu },
    { status: 200 }
  );
}

export async function PUT(request: Request): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 }
    );
  }

  const guard = await requireApiRole(["RECEPTIONIST"]);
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
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const parsed = upsertBedCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bed category input" },
      { status: 400 }
    );
  }

  const sub = await getHospitalSubscriptionState(guard.user.hospitalId);
  if (parsed.data.type === "ICU" && !sub.hasIcu) {
    return NextResponse.json(
      {
        code: "MODULE_LOCKED",
        error:
          "ICU Module is locked on your current plan. Purchase the ICU Module from My Subscription to manage ICU beds.",
      },
      { status: 403 }
    );
  }
  if (parsed.data.type !== "ICU" && !sub.hasBedBooking) {
    return NextResponse.json(
      {
        code: "MODULE_LOCKED",
        error:
          "Bed Booking Module is locked on your current plan. Purchase Bed Booking from My Subscription to manage inpatient ward beds.",
      },
      { status: 403 }
    );
  }

  try {
    const category = await upsertHospitalBedCategory({
      hospitalId: guard.user.hospitalId,
      receptionistUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ category }, { status: 200 });
  } catch (error: unknown) {
    console.error("Upsert receptionist bed category error:", error);
    return NextResponse.json(
      { error: "Unable to save bed category right now." },
      { status: 500 }
    );
  }
}
