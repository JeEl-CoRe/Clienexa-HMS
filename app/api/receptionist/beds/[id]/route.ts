import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { updateHospitalBedById } from "@/lib/services/receptionist-beds";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";
import { updateBedPriceSchema } from "@/lib/validators/bed";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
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

  const parsed = updateBedPriceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bed category input" },
      { status: 400 }
    );
  }

  const { id } = await context.params;

  const targetBed = await prisma.bed.findFirst({
    where: { id, hospitalId: guard.user.hospitalId },
    select: { type: true },
  });
  if (targetBed) {
    const sub = await getHospitalSubscriptionState(guard.user.hospitalId);
    if (targetBed.type === "ICU" && !sub.hasIcu) {
      return NextResponse.json(
        {
          code: "MODULE_LOCKED",
          error:
            "ICU Module is locked on your current plan. Purchase the ICU Module from My Subscription to manage ICU beds.",
        },
        { status: 403 }
      );
    }
    if (targetBed.type !== "ICU" && !sub.hasBedBooking) {
      return NextResponse.json(
        {
          code: "MODULE_LOCKED",
          error:
            "Bed Booking Module is locked on your current plan. Purchase Bed Booking from My Subscription to manage inpatient ward beds.",
        },
        { status: 403 }
      );
    }
  }

  try {
    const category = await updateHospitalBedById({
      bedId: id,
      hospitalId: guard.user.hospitalId,
      receptionistUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ category }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "BED_NOT_FOUND") {
      return NextResponse.json(
        { error: "Bed category not found in your hospital." },
        { status: 404 }
      );
    }
    if (error instanceof Error && error.message === "INVALID_BED_COUNTS") {
      return NextResponse.json(
        {
          error:
            "Occupied + Maintenance beds cannot exceed Total beds for this category.",
        },
        { status: 400 }
      );
    }

    console.error("Update receptionist bed category error:", error);
    return NextResponse.json(
      { error: "Unable to update bed category right now." },
      { status: 500 }
    );
  }
}
