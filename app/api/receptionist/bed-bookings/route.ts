import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { createRoutineBedBooking } from "@/lib/services/bed-bookings";
import { hospitalHasIcuAccess } from "@/lib/services/subscriptions";
import { createRoutineBedBookingSchema } from "@/lib/validators/bed-booking";

export async function POST(request: Request): Promise<NextResponse> {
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
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createRoutineBedBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bed booking input" },
      { status: 400 }
    );
  }

  if (parsed.data.wardType === "ICU") {
    const hasIcu = await hospitalHasIcuAccess(guard.user.hospitalId);
    if (!hasIcu) {
      return NextResponse.json(
        {
          error:
            "ICU Module is locked on your current plan. Purchase the ICU Module from My Subscription to book ICU beds.",
        },
        { status: 403 }
      );
    }
  }

  try {
    const booking = await createRoutineBedBooking({
      hospitalId: guard.user.hospitalId,
      receptionistUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ booking }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "PATIENT_NOT_FOUND") {
        return NextResponse.json(
          { error: "Selected patient account was not found." },
          { status: 404 }
        );
      }
      if (error.message === "PATIENT_NOT_ADMITTED_BY_DOCTOR") {
        return NextResponse.json(
          {
            error:
              "Only patients marked 'Admit the Patient' by a doctor can be allotted a bed.",
          },
          { status: 400 }
        );
      }
      if (error.message === "DOCTOR_NOT_IN_HOSPITAL") {
        return NextResponse.json(
          { error: "Selected doctor does not belong to your hospital." },
          { status: 400 }
        );
      }
      if (error.message === "BED_NOT_FOUND") {
        return NextResponse.json(
          { error: "Selected bed does not belong to your hospital." },
          { status: 404 }
        );
      }
      if (error.message === "BED_WARD_MISMATCH") {
        return NextResponse.json(
          { error: "Selected bed does not match the chosen ward type." },
          { status: 400 }
        );
      }
      if (error.message === "BED_NOT_AVAILABLE") {
        return NextResponse.json(
          {
            error:
              "This bed is already occupied or booked. Choose another available bed.",
          },
          { status: 409 }
        );
      }
      if (error.message === "INVALID_DATES") {
        return NextResponse.json(
          { error: "Invalid admission or expected discharge date." },
          { status: 400 }
        );
      }
    }
    console.error("Create routine bed booking error:", error);
    return NextResponse.json(
      { error: "Unable to create routine bed booking right now." },
      { status: 500 }
    );
  }
}
