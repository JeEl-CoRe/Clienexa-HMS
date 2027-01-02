import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { setHospitalStaffActiveState } from "@/lib/services/hospital-dashboard";
import { toggleStaffActiveSchema } from "@/lib/validators/hospital-dashboard";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const guard = await requireApiRole(["HOSPITAL"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Hospital account is not linked to a hospital." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = toggleStaffActiveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    await setHospitalStaffActiveState({
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      targetUserId: id,
      isActive: parsed.data.isActive,
    });
    return NextResponse.json({ ok: true, isActive: parsed.data.isActive });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "STAFF_NOT_FOUND") {
      return NextResponse.json(
        { error: "Staff member not found in your hospital." },
        { status: 404 }
      );
    }
    if (error instanceof Error && error.message === "CANNOT_MODIFY_SELF") {
      return NextResponse.json(
        { error: "You cannot deactivate your own hospital owner account." },
        { status: 400 }
      );
    }
    console.error("Toggle staff status error:", error);
    return NextResponse.json(
      { error: "Unable to update staff status right now." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const guard = await requireApiRole(["HOSPITAL"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Hospital account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    // Safe removal: deactivate account & revoke sessions while preserving clinical history/bills
    await setHospitalStaffActiveState({
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      targetUserId: id,
      isActive: false,
    });
    return NextResponse.json({ ok: true, removed: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "STAFF_NOT_FOUND") {
      return NextResponse.json(
        { error: "Staff member not found in your hospital." },
        { status: 404 }
      );
    }
    if (error instanceof Error && error.message === "CANNOT_MODIFY_SELF") {
      return NextResponse.json(
        { error: "You cannot remove your own hospital owner account." },
        { status: 400 }
      );
    }
    console.error("Remove staff error:", error);
    return NextResponse.json(
      { error: "Unable to remove staff member right now." },
      { status: 500 }
    );
  }
}
