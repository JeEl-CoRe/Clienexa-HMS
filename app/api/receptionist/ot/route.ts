import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  createReceptionistOtBooking,
  getHospitalOtDashboard,
} from "@/lib/services/operation-theater";
import { createReceptionistOtBookingSchema } from "@/lib/validators/ot";

export async function GET(): Promise<NextResponse> {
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

  const dashboard = await getHospitalOtDashboard(guard.user.hospitalId);
  return NextResponse.json(dashboard, { status: 200 });
}

export async function POST(request: Request): Promise<NextResponse> {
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

  const parsed = createReceptionistOtBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid OT booking input" },
      { status: 400 }
    );
  }

  try {
    const booking = await createReceptionistOtBooking({
      hospitalId: guard.user.hospitalId,
      receptionistUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ booking }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "PATIENT_NOT_FOUND") {
        return NextResponse.json({ error: "Selected patient was not found." }, { status: 404 });
      }
      if (error.message === "DOCTOR_NOT_IN_HOSPITAL") {
        return NextResponse.json({ error: "Selected surgeon does not belong to your hospital." }, { status: 400 });
      }
      if (error.message === "OT_ROOM_NOT_FOUND") {
        return NextResponse.json({ error: "Selected OT room was not found." }, { status: 404 });
      }
      if (error.message === "OT_ROOM_MAINTENANCE") {
        return NextResponse.json({ error: "This OT room is currently under maintenance." }, { status: 409 });
      }
      if (error.message === "OT_ROOM_CONFLICT") {
        return NextResponse.json(
          {
            error:
              "OT room slot conflict: another surgery or sterilization turnaround overlaps this time window.",
          },
          { status: 409 }
        );
      }
      if (error.message === "SURGEON_SLOT_CONFLICT") {
        return NextResponse.json(
          {
            error:
              "Surgeon schedule conflict: the selected doctor is already booked in another OT during this time.",
          },
          { status: 409 }
        );
      }
      if (error.message === "POST_OP_BED_LOCKED") {
        return NextResponse.json(
          {
            code: "MODULE_LOCKED",
            error:
              "Selected post-op bed category is not enabled on your hospital's subscription plan.",
          },
          { status: 403 }
        );
      }
      if (error.message === "POST_OP_BED_UNAVAILABLE") {
        return NextResponse.json(
          { error: "Selected post-op bed is no longer available." },
          { status: 409 }
        );
      }
    }
    console.error("Create OT booking error:", error);
    return NextResponse.json(
      { error: "Unable to schedule Operation Theater right now." },
      { status: 500 }
    );
  }
}
