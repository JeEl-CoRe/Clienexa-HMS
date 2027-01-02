import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { dischargeBedBooking } from "@/lib/services/bed-bookings";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";
import { bedBookingActionNotesSchema } from "@/lib/validators/bed-booking";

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
      { error: "Your account is not linked to a connected hospital." },
      { status: 400 }
    );
  }

  let notes = "";
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed = bedBookingActionNotesSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid discharge notes" },
          { status: 400 }
        );
      }
      notes = parsed.data.notes ?? "";
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const { id } = await context.params;
  const [existingBooking, sub] = await Promise.all([
    prisma.bedBooking.findFirst({
      where: { id, hospitalId: guard.user.hospitalId },
      select: { bed: { select: { wardType: true } } },
    }),
    getHospitalSubscriptionState(guard.user.hospitalId),
  ]);
  if (existingBooking) {
    if (existingBooking.bed.wardType === "ICU" && !sub.hasIcu) {
      return NextResponse.json(
        {
          code: "MODULE_LOCKED",
          error:
            "Emergency & ICU Module is locked on your hospital's current plan.",
        },
        { status: 403 }
      );
    }
    if (existingBooking.bed.wardType !== "ICU" && !sub.hasBedBooking) {
      return NextResponse.json(
        {
          code: "MODULE_LOCKED",
          error:
            "Bed Booking Module is locked on your hospital's current plan.",
        },
        { status: 403 }
      );
    }
  }

  try {
    const booking = await dischargeBedBooking({
      bookingId: id,
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      actorRole: "RECEPTIONIST",
      notes,
    });
    return NextResponse.json({ booking }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "BOOKING_NOT_FOUND") {
        return NextResponse.json(
          { error: "Bed booking not found in your hospital." },
          { status: 404 }
        );
      }
      if (error.message === "BOOKING_NOT_ACTIVE") {
        return NextResponse.json(
          { error: "Only active bookings can be discharged." },
          { status: 409 }
        );
      }
    }
    console.error("Discharge bed booking error:", error);
    return NextResponse.json(
      { error: "Unable to discharge bed booking right now." },
      { status: 500 }
    );
  }
}
