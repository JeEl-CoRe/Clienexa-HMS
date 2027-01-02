import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  createDoctorOtRequest,
  listDoctorOtBookings,
} from "@/lib/services/operation-theater";
import { createDoctorOtRequestSchema } from "@/lib/validators/ot";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["DOCTOR"], { requiredModule: "OT" });
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId || !guard.user.doctorProfileId) {
    return NextResponse.json(
      { error: "Doctor account is not linked to a hospital profile." },
      { status: 400 }
    );
  }

  const bookings = await listDoctorOtBookings({
    hospitalId: guard.user.hospitalId,
    doctorProfileId: guard.user.doctorProfileId,
  });
  return NextResponse.json({ bookings }, { status: 200 });
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 }
    );
  }

  const guard = await requireApiRole(["DOCTOR"], { requiredModule: "OT" });
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId || !guard.user.doctorProfileId) {
    return NextResponse.json(
      { error: "Doctor account is not linked to a hospital profile." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createDoctorOtRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid OT surgery request" },
      { status: 400 }
    );
  }

  try {
    const booking = await createDoctorOtRequest({
      hospitalId: guard.user.hospitalId,
      doctorProfileId: guard.user.doctorProfileId,
      doctorUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ booking }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "PATIENT_NOT_FOUND") {
      return NextResponse.json({ error: "Patient was not found." }, { status: 404 });
    }
    console.error("Doctor OT request error:", error);
    return NextResponse.json(
      { error: "Unable to submit OT surgery request right now." },
      { status: 500 }
    );
  }
}
