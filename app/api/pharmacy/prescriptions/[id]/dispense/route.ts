import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { dispensePrescriptionOrder } from "@/lib/services/pharmacy-prescriptions";
import { dispenseOrderSchema } from "@/lib/validators/pharmacy";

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

  const guard = await requireApiRole(["PHARMACY"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Pharmacy account is not linked to a hospital." },
      { status: 400 }
    );
  }

  let rawBody: unknown = {};
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const text = await request.text();
      if (text.trim().length > 0) {
        rawBody = JSON.parse(text);
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }
  }

  const parsed = dispenseOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Invalid pharmacy billing/payment data.",
      },
      { status: 400 }
    );
  }

  const { id } = await context.params;

  try {
    const result = await dispensePrescriptionOrder({
      prescriptionId: id,
      hospitalId: guard.user.hospitalId,
      pharmacistUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "PRESCRIPTION_NOT_FOUND") {
        return NextResponse.json(
          { error: "Prescription order not found in your hospital." },
          { status: 404 }
        );
      }
      if (error.message === "ALREADY_FULLY_DISPENSED") {
        return NextResponse.json(
          { error: "This prescription order has already been dispensed." },
          { status: 409 }
        );
      }
    }

    console.error("Pharmacy dispense order error:", error);
    return NextResponse.json(
      { error: "Unable to dispense this order right now." },
      { status: 500 }
    );
  }
}
