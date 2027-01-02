import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { containsIcuBillingTerm } from "@/lib/billing/calculations";
import { addBillLineItem } from "@/lib/services/billing";
import { hospitalHasIcuAccess } from "@/lib/services/subscriptions";
import { addBillItemSchema } from "@/lib/validators/billing";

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

  const parsed = addBillItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid charge item" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  if (
    containsIcuBillingTerm(parsed.data.particulars) ||
    containsIcuBillingTerm(parsed.data.code)
  ) {
    const hasIcu = await hospitalHasIcuAccess(guard.user.hospitalId);
    if (!hasIcu) {
      return NextResponse.json(
        {
          code: "MODULE_LOCKED",
          error:
            "ICU Module is locked on your current plan. Purchase the ICU Module from My Subscription to add ICU charges.",
        },
        { status: 403 }
      );
    }
  }

  try {
    const bill = await addBillLineItem({
      billId: id,
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ bill }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "BILL_NOT_FOUND") {
        return NextResponse.json({ error: "Bill not found." }, { status: 404 });
      }
      if (error.message === "BILL_LOCKED") {
        return NextResponse.json(
          { error: "Final or cancelled bills are locked and cannot be edited." },
          { status: 409 }
        );
      }
      if (error.message === "ICU_MODULE_LOCKED") {
        return NextResponse.json(
          {
            code: "MODULE_LOCKED",
            error:
              "ICU Module is locked on your current plan. Purchase the ICU Module from My Subscription to add ICU charges.",
          },
          { status: 403 }
        );
      }
      if (error.message === "BED_BOOKING_MODULE_LOCKED") {
        return NextResponse.json(
          {
            code: "MODULE_LOCKED",
            error:
              "Bed Booking Module is locked on your current plan. Purchase Bed Booking from My Subscription to add inpatient bed charges.",
          },
          { status: 403 }
        );
      }
      if (error.message === "OT_MODULE_LOCKED") {
        return NextResponse.json(
          {
            code: "MODULE_LOCKED",
            error:
              "Operation Theater (OT) Module is locked on your current plan. Purchase OT from My Subscription to add OT charges.",
          },
          { status: 403 }
        );
      }
      if (error.message === "OPD_BILLING_ONLY") {
        return NextResponse.json(
          {
            code: "OPD_BILLING_ONLY",
            error:
              "OPD-only billing supports doctor consultancy fees (with medicines displayed as paid/read-only).",
          },
          { status: 403 }
        );
      }
      if (error.message === "PHARMACY_AUTO_ONLY") {
        return NextResponse.json(
          {
            error:
              "Pharmacy charges are added automatically when Hospital Pharmacy dispatches an order and cannot be added manually.",
          },
          { status: 400 }
        );
      }
    }
    console.error("Add bill item error:", error);
    return NextResponse.json(
      { error: "Unable to add charge item right now." },
      { status: 500 }
    );
  }
}
