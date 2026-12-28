import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { dischargeBedBooking } from "@/lib/services/bed-bookings";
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

  const guard = await requireApiRole(["RECEPTIONIST", "DOCTOR"]);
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
  try {
    const booking = await dischargeBedBooking({
      bookingId: id,
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      actorRole: guard.user.role as "RECEPTIONIST" | "DOCTOR",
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
