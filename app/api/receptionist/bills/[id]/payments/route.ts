import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { addBillPayment } from "@/lib/services/billing";
import { addPaymentSchema } from "@/lib/validators/billing";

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

  const parsed = addPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payment details" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const bill = await addBillPayment({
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
      if (error.message === "BILL_CANCELLED") {
        return NextResponse.json(
          { error: "Cannot record payment on a cancelled bill." },
          { status: 409 }
        );
      }
    }
    console.error("Add payment error:", error);
    return NextResponse.json(
      { error: "Unable to record payment right now." },
      { status: 500 }
    );
  }
}
