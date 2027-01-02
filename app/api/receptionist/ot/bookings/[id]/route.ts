import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { performOtBookingAction } from "@/lib/services/operation-theater";
import { otBookingActionSchema } from "@/lib/validators/ot";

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

  const guard = await requireApiRole(["RECEPTIONIST"], {
    requiredModule: "OT",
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

  const parsed = otBookingActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid OT action payload" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const booking = await performOtBookingAction({
      hospitalId: guard.user.hospitalId,
      bookingId: id,
      actorUserId: guard.user.id,
      actorRole: "RECEPTIONIST",
      input: parsed.data,
    });
    return NextResponse.json({ booking }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "OT_BOOKING_NOT_FOUND") {
        return NextResponse.json({ error: "OT booking not found." }, { status: 404 });
      }
      if (error.message === "OT_ROOM_NOT_FOUND") {
        return NextResponse.json({ error: "Selected OT room not found." }, { status: 404 });
      }
      if (error.message === "OT_ROOM_REQUIRED") {
        return NextResponse.json({ error: "Assign an OT room before starting surgery." }, { status: 400 });
      }
      if (error.message === "OT_ROOM_MAINTENANCE") {
        return NextResponse.json({ error: "This OT room is under maintenance." }, { status: 409 });
      }
      if (error.message === "OT_ROOM_BUSY") {
        return NextResponse.json({ error: "This OT room is currently occupied by an active surgery." }, { status: 409 });
      }
      if (error.message === "OT_ROOM_STERILIZING") {
        return NextResponse.json(
          { error: "This OT room is currently undergoing sterilization turnaround." },
          { status: 409 }
        );
      }
      if (error.message === "OT_ROOM_CONFLICT") {
        return NextResponse.json(
          { error: "OT room conflict: another surgery or sterilization turnaround overlaps this slot." },
          { status: 409 }
        );
      }
      if (error.message === "SURGEON_SLOT_CONFLICT") {
        return NextResponse.json(
          { error: "Surgeon conflict: the doctor is already scheduled in another OT during this time." },
          { status: 409 }
        );
      }
      if (error.message === "POST_OP_BED_LOCKED") {
        return NextResponse.json(
          { code: "MODULE_LOCKED", error: "Selected post-op bed category is locked on your plan." },
          { status: 403 }
        );
      }
      if (error.message === "POST_OP_BED_UNAVAILABLE") {
        return NextResponse.json(
          { error: "Selected post-op bed is no longer available." },
          { status: 409 }
        );
      }
      if (error.message === "INVALID_OT_TRANSITION") {
        return NextResponse.json(
          { error: "This action is not valid for the surgery's current status." },
          { status: 409 }
        );
      }
    }
    console.error("OT booking action error:", error);
    return NextResponse.json(
      { error: "Unable to update OT booking right now." },
      { status: 500 }
    );
  }
}
