import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  deleteBillLineItem,
  updateBillLineItem,
} from "@/lib/services/billing";
import { updateBillItemSchema } from "@/lib/validators/billing";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; itemId: string }> }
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

  const parsed = updateBillItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid charge item update" },
      { status: 400 }
    );
  }

  const { id, itemId } = await context.params;
  try {
    const bill = await updateBillLineItem({
      billId: id,
      itemId,
      hospitalId: guard.user.hospitalId,
      input: parsed.data,
    });
    return NextResponse.json({ bill }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "BILL_NOT_FOUND") {
        return NextResponse.json({ error: "Bill not found." }, { status: 404 });
      }
      if (error.message === "ITEM_NOT_FOUND") {
        return NextResponse.json({ error: "Line item not found." }, { status: 404 });
      }
      if (error.message === "BILL_LOCKED") {
        return NextResponse.json(
          { error: "Final or cancelled bills are locked and cannot be edited." },
          { status: 409 }
        );
      }
      if (error.message === "PHARMACY_AUTO_ONLY") {
        return NextResponse.json(
          {
            error:
              "Pharmacy charges are synced automatically from Hospital Pharmacy dispatch and cannot be edited manually.",
          },
          { status: 400 }
        );
      }
    }
    console.error("Update bill item error:", error);
    return NextResponse.json(
      { error: "Unable to update charge item right now." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; itemId: string }> }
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

  const { id, itemId } = await context.params;
  try {
    const bill = await deleteBillLineItem({
      billId: id,
      itemId,
      hospitalId: guard.user.hospitalId,
    });
    return NextResponse.json({ bill }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "BILL_NOT_FOUND") {
        return NextResponse.json({ error: "Bill not found." }, { status: 404 });
      }
      if (error.message === "ITEM_NOT_FOUND") {
        return NextResponse.json({ error: "Line item not found." }, { status: 404 });
      }
      if (error.message === "BILL_LOCKED") {
        return NextResponse.json(
          { error: "Final or cancelled bills are locked and cannot be edited." },
          { status: 409 }
        );
      }
      if (error.message === "PHARMACY_AUTO_ONLY") {
        return NextResponse.json(
          {
            error:
              "Pharmacy charges are synced automatically from Hospital Pharmacy dispatch and cannot be removed manually.",
          },
          { status: 400 }
        );
      }
    }
    console.error("Delete bill item error:", error);
    return NextResponse.json(
      { error: "Unable to delete charge item right now." },
      { status: 500 }
    );
  }
}
