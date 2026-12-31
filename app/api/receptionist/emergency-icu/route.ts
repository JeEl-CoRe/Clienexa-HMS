import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { createDirectIcuBooking } from "@/lib/services/bed-bookings";
import { hospitalHasIcuAccess } from "@/lib/services/subscriptions";
import { createDirectIcuBookingSchema } from "@/lib/validators/bed-booking";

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
      { error: "Receptionist account is not linked to a connected hospital." },
      { status: 400 }
    );
  }

  // Dual Gate: requires BOTH Emergency & ICU subscription add-on AND ICU beds configured on the hospital
  const hasIcu = await hospitalHasIcuAccess(guard.user.hospitalId);
  if (!hasIcu) {
    return NextResponse.json(
      {
        error:
          "Emergency & ICU is unavailable for your hospital. Both ICU beds and the Emergency & ICU subscription module are required.",
      },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createDirectIcuBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid ICU admission details",
      },
      { status: 400 }
    );
  }

  try {
    const booking = await createDirectIcuBooking({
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
      if (error.message === "DOCTOR_NOT_IN_HOSPITAL") {
        return NextResponse.json(
          { error: "Selected attending doctor does not belong to your hospital." },
          { status: 400 }
        );
      }
      if (error.message === "BED_NOT_FOUND") {
        return NextResponse.json(
          { error: "Selected ICU bed does not belong to your hospital." },
          { status: 404 }
        );
      }
      if (error.message === "BED_NOT_ICU") {
        return NextResponse.json(
          { error: "Only ICU beds can be booked from Emergency & ICU." },
          { status: 400 }
        );
      }
      if (error.message === "BED_NOT_AVAILABLE") {
        return NextResponse.json(
          {
            error:
              "This ICU bed is already occupied or under maintenance. Select another available ICU bed.",
          },
          { status: 409 }
        );
      }
    }
    console.error("Create direct ICU booking error:", error);
    return NextResponse.json(
      { error: "Unable to book ICU bed right now." },
      { status: 500 }
    );
  }
}
