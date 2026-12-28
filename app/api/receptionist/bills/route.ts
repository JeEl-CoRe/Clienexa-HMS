import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  createOrOpenHospitalBill,
  getReceptionistBillingDashboard,
} from "@/lib/services/billing";
import { createBillSchema } from "@/lib/validators/billing";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Receptionist account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const dashboard = await getReceptionistBillingDashboard(guard.user.hospitalId);
  return NextResponse.json(dashboard, { status: 200 });
}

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

  const parsed = createBillSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bill details" },
      { status: 400 }
    );
  }

  try {
    const bill = await createOrOpenHospitalBill({
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      bedBookingId: parsed.data.bedBookingId || undefined,
      patientId: parsed.data.patientId || undefined,
      isOutpatientSale: parsed.data.isOutpatientSale,
      notes: parsed.data.notes,
    });
    return NextResponse.json({ bill }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "ADMISSION_NOT_FOUND") {
        return NextResponse.json(
          { error: "Admission not found in your hospital." },
          { status: 404 }
        );
      }
      if (error.message === "PATIENT_NOT_FOUND") {
        return NextResponse.json(
          { error: "Patient account not found." },
          { status: 404 }
        );
      }
    }
    console.error("Create bill error:", error);
    return NextResponse.json(
      { error: "Unable to create or load bill right now." },
      { status: 500 }
    );
  }
}
