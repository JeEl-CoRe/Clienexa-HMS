import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { updateDispensedPharmacyPayment } from "@/lib/services/pharmacy-prescriptions";
import { settlePharmacyPaymentSchema } from "@/lib/validators/pharmacy";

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const parsed = settlePharmacyPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payment update." },
      { status: 400 }
    );
  }

  const { id } = await context.params;

  try {
    const result = await updateDispensedPharmacyPayment({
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
      if (error.message === "NOT_DISPENSED_YET") {
        return NextResponse.json(
          { error: "Dispense this order first before updating payment." },
          { status: 409 }
        );
      }
    }

    console.error("Pharmacy payment update error:", error);
    return NextResponse.json(
      { error: "Unable to update pharmacy payment right now." },
      { status: 500 }
    );
  }
}
