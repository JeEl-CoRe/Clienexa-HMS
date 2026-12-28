import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { createEmergencyBedBooking } from "@/lib/services/bed-bookings";
import { createEmergencyBedBookingSchema } from "@/lib/validators/bed-booking";

export async function POST(request: Request): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 }
    );
  }

  const guard = await requireApiRole(["DOCTOR"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId || !guard.user.doctorProfileId) {
    return NextResponse.json(
      { error: "Doctor account is not linked to a connected hospital." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createEmergencyBedBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid emergency booking input",
      },
      { status: 400 }
    );
  }

  try {
    const booking = await createEmergencyBedBooking({
      hospitalId: guard.user.hospitalId,
      doctorUserId: guard.user.id,
      doctorProfileId: guard.user.doctorProfileId,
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
              "This bed is already occupied or booked. Select another available bed.",
          },
          { status: 409 }
        );
      }
    }
    console.error("Create emergency bed booking error:", error);
    return NextResponse.json(
      { error: "Unable to book emergency bed right now." },
      { status: 500 }
    );
  }
}
