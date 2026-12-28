import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  getHospitalBillDetail,
  updateProvisionalBill,
} from "@/lib/services/billing";
import { updateBillSchema } from "@/lib/validators/billing";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Receptionist account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const bill = await getHospitalBillDetail({
    billId: id,
    hospitalId: guard.user.hospitalId,
  });

  if (!bill) {
    return NextResponse.json(
      { error: "Bill not found in your hospital." },
      { status: 404 }
    );
  }

  return NextResponse.json({ bill }, { status: 200 });
}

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

  const parsed = updateBillSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bill update" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const bill = await updateProvisionalBill({
      billId: id,
      hospitalId: guard.user.hospitalId,
      input: parsed.data,
    });
    return NextResponse.json({ bill }, { status: 200 });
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
    }
    console.error("Update bill error:", error);
    return NextResponse.json(
      { error: "Unable to update bill right now." },
      { status: 500 }
    );
  }
}
