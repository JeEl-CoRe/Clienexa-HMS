import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  createOrOpenHospitalBill,
  getReceptionistBillingDashboard,
} from "@/lib/services/billing";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";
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

  const [dashboard, sub] = await Promise.all([
    getReceptionistBillingDashboard(guard.user.hospitalId),
    getHospitalSubscriptionState(guard.user.hospitalId),
  ]);
  return NextResponse.json(
    {
      ...dashboard,
      billingMode: sub.billingMode,
      hasBedBooking: sub.hasBedBooking,
      hasIcu: sub.hasIcu,
      hasOt: sub.hasOt,
    },
    { status: 200 }
  );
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
      bedBookingId: parsed.data.bedBookingId,
      appointmentId: parsed.data.appointmentId,
      otBookingId: parsed.data.otBookingId,
      notes: parsed.data.notes,
    });
    return NextResponse.json({ bill }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "OT_MODULE_LOCKED") {
        return NextResponse.json(
          {
            code: "MODULE_LOCKED",
            error:
              "Operation Theater (OT) Module is locked on your hospital's current plan.",
          },
          { status: 403 }
        );
      }
      if (error.message === "OT_BOOKING_NOT_COMPLETED") {
        return NextResponse.json(
          { error: "Only completed OT surgeries can be billed." },
          { status: 400 }
        );
      }
      if (error.message === "ADMISSION_NOT_FOUND") {
        return NextResponse.json(
          { error: "Admission not found in your hospital." },
          { status: 404 }
        );
      }
      if (error.message === "PATIENT_NOT_DISCHARGED") {
        return NextResponse.json(
          {
            error:
              "Only discharged patients can be billed. Discharge the patient in Bed Booking first.",
          },
          { status: 400 }
        );
      }
      if (error.message === "APPOINTMENT_NOT_COMPLETED") {
        return NextResponse.json(
          {
            error:
              "Only completed OPD consultations can be billed.",
          },
          { status: 400 }
        );
      }
      if (error.message === "OPD_BILL_NOT_ALLOWED_FOR_IPD_HOSPITAL") {
        return NextResponse.json(
          {
            error:
              "Hospitals with Bed Booking enabled bill discharged inpatient stays.",
          },
          { status: 403 }
        );
      }
      if (error.message === "ICU_MODULE_LOCKED") {
        return NextResponse.json(
          {
            code: "MODULE_LOCKED",
            error:
              "Emergency & ICU Module is locked on your hospital's current plan.",
          },
          { status: 403 }
        );
      }
      if (error.message === "BED_BOOKING_MODULE_LOCKED") {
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
    console.error("Create bill error:", error);
    return NextResponse.json(
      { error: "Unable to create or load bill right now." },
      { status: 500 }
    );
  }
}
