import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  getHospitalBillSettings,
  saveHospitalBillSettings,
} from "@/lib/services/bill-settings";
import { updateBillSettingsSchema } from "@/lib/validators/billing";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["HOSPITAL", "RECEPTIONIST"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Receptionist account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const settings = await getHospitalBillSettings(guard.user.hospitalId);
  return NextResponse.json({ settings }, { status: 200 });
}

export async function PUT(request: Request): Promise<NextResponse> {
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

  const parsed = updateBillSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bill settings" },
      { status: 400 }
    );
  }

  try {
    const settings = await saveHospitalBillSettings({
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ settings }, { status: 200 });
  } catch (error: unknown) {
    console.error("Save bill settings error:", error);
    return NextResponse.json(
      { error: "Unable to save bill settings right now." },
      { status: 500 }
    );
  }
}
