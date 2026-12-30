import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { syncBillAutoCharges } from "@/lib/services/billing";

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

  const { id } = await context.params;
  try {
    const result = await syncBillAutoCharges({
      billId: id,
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "BILL_NOT_FOUND") {
        return NextResponse.json({ error: "Bill not found." }, { status: 404 });
      }
      if (error.message === "BILL_LOCKED") {
        return NextResponse.json(
          { error: "Cannot sync charges on a locked final or cancelled bill." },
          { status: 409 }
        );
      }
    }
    console.error("Sync charges error:", error);
    return NextResponse.json(
      { error: "Unable to sync charges right now." },
      { status: 500 }
    );
  }
}
