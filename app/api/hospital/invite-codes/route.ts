import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import {
  generateSingleUseStaffCode,
  listHospitalStaffAndCodes,
} from "@/lib/services/hospital-dashboard";
import { generateInviteCodeSchema } from "@/lib/validators/hospital-dashboard";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["HOSPITAL"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Hospital account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const data = await listHospitalStaffAndCodes(guard.user.hospitalId);
  return NextResponse.json({ codes: data.codes }, { status: 200 });
}

export async function POST(request: Request): Promise<NextResponse> {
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

  const parsed = generateInviteCodeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid role" },
      { status: 400 }
    );
  }

  try {
    const code = await generateSingleUseStaffCode({
      hospitalId: guard.user.hospitalId,
      createdById: guard.user.id,
      role: parsed.data.role,
    });
    return NextResponse.json({ code }, { status: 201 });
  } catch (error: unknown) {
    console.error("Generate staff code error:", error);
    return NextResponse.json(
      { error: "Unable to generate staff code right now." },
      { status: 500 }
    );
  }
}
