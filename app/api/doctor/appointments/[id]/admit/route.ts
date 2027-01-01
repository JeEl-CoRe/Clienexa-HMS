import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { admitDoctorAppointment } from "@/lib/services/doctor-appointments";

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

  const guard = await requireApiRole(["DOCTOR"], {
    requiredModule: "BED_BOOKING",
  });
  if (!guard.ok) return guard.response;

  if (!guard.user.doctorProfileId || !guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Doctor account is not linked to a hospital profile." },
      { status: 400 }
    );
  }

  let reason: string | undefined;
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawText) as { reason?: unknown };
      if (typeof parsed.reason === "string") {
        reason = parsed.reason.slice(0, 300);
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 }
      );
    }
  }

  const { id } = await context.params;

  try {
    const result = await admitDoctorAppointment({
      appointmentId: id,
      doctorProfileId: guard.user.doctorProfileId,
      doctorUserId: guard.user.id,
      hospitalId: guard.user.hospitalId,
      reason,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "APPOINTMENT_NOT_FOUND") {
        return NextResponse.json(
          { error: "Appointment not found in your practice." },
          { status: 404 }
        );
      }
      if (error.message === "ONLY_ACCEPTED_CAN_COMPLETE") {
        return NextResponse.json(
          {
            error:
              "Only active accepted consultations can be recommended for admission.",
          },
          { status: 409 }
        );
      }
      if (error.message === "NOT_CURRENT_QUEUE_PATIENT") {
        return NextResponse.json(
          {
            error:
              "Complete or admit your current active consultation first.",
          },
          { status: 409 }
        );
      }
    }

    console.error("Doctor admit appointment error:", error);
    return NextResponse.json(
      { error: "Unable to admit patient right now." },
      { status: 500 }
    );
  }
}
