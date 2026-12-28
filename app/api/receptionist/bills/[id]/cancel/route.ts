import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { cancelHospitalBill } from "@/lib/services/billing";
import { cancelBillSchema } from "@/lib/validators/billing";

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

  const parsed = cancelBillSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Cancellation reason is required" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const bill = await cancelHospitalBill({
      billId: id,
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      reason: parsed.data.reason,
    });
    return NextResponse.json({ bill }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "BILL_NOT_FOUND") {
        return NextResponse.json({ error: "Bill not found." }, { status: 404 });
      }
      if (error.message === "BILL_ALREADY_CANCELLED") {
        return NextResponse.json(
          { error: "This bill is already cancelled." },
          { status: 409 }
        );
      }
    }
    console.error("Cancel bill error:", error);
    return NextResponse.json(
      { error: "Unable to cancel bill right now." },
      { status: 500 }
    );
  }
}
