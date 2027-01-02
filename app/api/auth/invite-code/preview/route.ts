import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

const ALLOWED_STAFF_ROLES = new Set(["DOCTOR", "RECEPTIONIST", "PHARMACY"]);

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const rawCode = (searchParams.get("code") ?? "").trim().toUpperCase();
  const rawRole = (searchParams.get("role") ?? "").trim().toUpperCase();
  const expectedRole = ALLOWED_STAFF_ROLES.has(rawRole) ? rawRole : null;

  if (!rawCode || rawCode.length < 4) {
    return NextResponse.json(
      { valid: false, error: "Enter a valid hospital code." },
      { status: 400 }
    );
  }

  const invite = await prisma.hospitalInviteCode.findUnique({
    where: { code: rawCode },
    select: {
      code: true,
      role: true,
      isActive: true,
      maxUses: true,
      usedCount: true,
      expiresAt: true,
      hospital: {
        select: {
          name: true,
          approvalStatus: true,
          isConnected: true,
        },
      },
    },
  });

  if (!invite || !ALLOWED_STAFF_ROLES.has(invite.role)) {
    return NextResponse.json(
      { valid: false, error: "Hospital code not found." },
      { status: 404 }
    );
  }

  if (!invite.isActive) {
    return NextResponse.json(
      { valid: false, error: "This hospital code has been disabled." },
      { status: 410 }
    );
  }

  if (invite.usedCount >= invite.maxUses) {
    return NextResponse.json(
      { valid: false, error: "This hospital code has already been used." },
      { status: 410 }
    );
  }

  if (invite.expiresAt && invite.expiresAt <= new Date()) {
    return NextResponse.json(
      { valid: false, error: "This hospital code has expired." },
      { status: 410 }
    );
  }

  if (
    !invite.hospital.isConnected &&
    invite.hospital.approvalStatus !== "APPROVED"
  ) {
    return NextResponse.json(
      { valid: false, error: "This hospital is not active yet." },
      { status: 403 }
    );
  }

  if (expectedRole && invite.role !== expectedRole) {
    return NextResponse.json(
      {
        valid: false,
        error: `This code is for ${invite.role}, not ${expectedRole}. Select ${invite.role} or use the correct code.`,
      },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      valid: true,
      code: invite.code,
      role: invite.role,
      hospitalName: invite.hospital.name,
      expiresAt: invite.expiresAt ? invite.expiresAt.toISOString() : null,
    },
    { status: 200 }
  );
}
