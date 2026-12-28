import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { finalizeBillAndDischarge } from "@/lib/services/billing";
import { finalizeBillSchema } from "@/lib/validators/billing";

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

  let dischargeDate: string | undefined;
  let notes: string | undefined;
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed = finalizeBillSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid finalize details" },
          { status: 400 }
        );
      }
      dischargeDate = parsed.data.dischargeDate;
      notes = parsed.data.notes;
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    const result = await finalizeBillAndDischarge({
      billId: id,
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      dischargeDate,
      notes,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "BILL_NOT_FOUND") {
        return NextResponse.json({ error: "Bill not found." }, { status: 404 });
      }
      if (error.message === "BILL_ALREADY_FINAL") {
        return NextResponse.json(
          { error: "This bill is already finalized and locked." },
          { status: 409 }
        );
      }
      if (error.message === "BILL_CANCELLED") {
        return NextResponse.json(
          { error: "Cannot finalize a cancelled bill." },
          { status: 409 }
        );
      }
      if (error.message === "EMPTY_BILL") {
        return NextResponse.json(
          { error: "Add at least one charge before generating the final bill." },
          { status: 400 }
        );
      }
    }
    console.error("Finalize bill error:", error);
    return NextResponse.json(
      { error: "Unable to finalize bill right now." },
      { status: 500 }
    );
  }
}
