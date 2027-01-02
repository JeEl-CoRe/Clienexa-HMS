import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { completeDoctorOtSurgery } from "@/lib/services/operation-theater";
import { doctorCompleteOtSchema } from "@/lib/validators/ot";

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

  const guard = await requireApiRole(["DOCTOR"], { requiredModule: "OT" });
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId || !guard.user.doctorProfileId) {
    return NextResponse.json(
      { error: "Doctor account is not linked to a hospital profile." },
      { status: 400 }
    );
  }

  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = doctorCompleteOtSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid completion details" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const booking = await completeDoctorOtSurgery({
      hospitalId: guard.user.hospitalId,
      bookingId: id,
      doctorProfileId: guard.user.doctorProfileId,
      doctorUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ booking }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "OT_BOOKING_NOT_FOUND") {
        return NextResponse.json(
          { error: "Surgery case not found in your OT schedule." },
          { status: 404 }
        );
      }
      if (error.message === "INVALID_OT_TRANSITION") {
        return NextResponse.json(
          { error: "Only surgeries currently In Surgery can be completed." },
          { status: 409 }
        );
      }
    }
    console.error("Doctor complete OT error:", error);
    return NextResponse.json(
      { error: "Unable to complete surgery right now." },
      { status: 500 }
    );
  }
}
