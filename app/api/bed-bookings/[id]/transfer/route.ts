import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { transferBedBooking } from "@/lib/services/bed-bookings";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";
import { transferBedBookingSchema } from "@/lib/validators/bed-booking";

export async function POST(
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = transferBedBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid transfer details" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const [existingBooking, targetBed, sub] = await Promise.all([
    prisma.bedBooking.findFirst({
      where: { id, hospitalId: guard.user.hospitalId },
      select: { bed: { select: { wardType: true } } },
    }),
    prisma.hospitalBed.findFirst({
      where: {
        id: parsed.data.targetBedId,
        hospitalId: guard.user.hospitalId,
      },
      select: { wardType: true },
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

  if (targetBed?.wardType === "ICU" && !sub.hasIcu) {
    return NextResponse.json(
      {
        code: "MODULE_LOCKED",
        error:
          "ICU Module is locked on your hospital's current plan. Purchase the ICU Module to transfer patients into ICU beds.",
      },
      { status: 403 }
    );
  }
  if (targetBed && targetBed.wardType !== "ICU" && !sub.hasBedBooking) {
    return NextResponse.json(
      {
        code: "MODULE_LOCKED",
        error:
          "Bed Booking Module is locked on your hospital's current plan. Purchase Bed Booking to transfer patients into normal ward beds.",
      },
      { status: 403 }
    );
  }

  try {
    const booking = await transferBedBooking({
      bookingId: id,
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      actorRole: "RECEPTIONIST",
      input: parsed.data,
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
          { error: "Only active (BOOKED / OCCUPIED) bookings can be transferred." },
          { status: 409 }
        );
      }
      if (error.message === "SAME_BED_TRANSFER") {
        return NextResponse.json(
          { error: "Choose a different bed to transfer this patient." },
          { status: 400 }
        );
      }
      if (error.message === "TARGET_BED_NOT_FOUND") {
        return NextResponse.json(
          { error: "Selected target bed does not belong to your hospital." },
          { status: 404 }
        );
      }
      if (error.message === "BED_NOT_AVAILABLE") {
        return NextResponse.json(
          {
            error:
              "Target bed is already occupied or under maintenance. Choose another available bed.",
          },
          { status: 409 }
        );
      }
    }
    console.error("Transfer bed booking error:", error);
    return NextResponse.json(
      { error: "Unable to transfer bed right now." },
      { status: 500 }
    );
  }
}
