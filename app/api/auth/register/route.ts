import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { type AppRole, ROLE_HOME_PATH } from "@/lib/auth/constants";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { hashPassword } from "@/lib/auth/password";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { attachSessionCookie, createDbSession } from "@/lib/auth/session";
import { mergeMatchingWalkInsIntoAppUser } from "@/lib/services/patient-identity";
import { getPatientAboutMeProfile } from "@/lib/services/patient-profile";
import {
  getHospitalSubscriptionState,
  seedStarterBedsForHospital,
} from "@/lib/services/subscriptions";
import { registerSchema } from "@/lib/validators/auth";
import {
  HospitalApprovalStatus,
  Prisma,
  Role,
  StaffDepartment,
} from "@/lib/generated/prisma/client";

const ALLOWED_INVITE_STAFF_ROLES = new Set<Role>([
  Role.DOCTOR,
  Role.RECEPTIONIST,
  Role.PHARMACY,
]);

function slugifyHospitalName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = randomBytes(3).toString("hex");
  return `${base || "hospital"}-${suffix}`;
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`register:${ip}`, 15, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message ?? "Invalid registration input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const data = parsed.data;

  const existing = await prisma.user.findUnique({
    where: { email: data.email },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists" },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(data.password);

  try {
    const createdUser = await prisma.$transaction(async (tx) => {
      let hospitalId: string | null = null;
      let hospitalName: string | null = null;
      let resolvedRole: Role;

      // Case 1: Hospital Owner Account (no invite code needed)
      if (data.role === "HOSPITAL") {
        resolvedRole = Role.HOSPITAL;

        const user = await tx.user.create({
          data: {
            email: data.email,
            passwordHash,
            name: data.name,
            phone: data.phone || null,
            role: Role.HOSPITAL,
          },
        });

        const hospital = await tx.hospital.create({
          data: {
            name: data.hospitalName!,
            slug: slugifyHospitalName(data.hospitalName!),
            phone: data.phone!,
            email: data.email,
            description: "Connected hospital managed via Clienexa Hospital Dashboard.",
            specialties: ["General Medicine", "Emergency"],
            addressLine: data.address!,
            area: "Main Campus",
            city: "India",
            state: "Gujarat",
            postalCode: "380001",
            latitude: 23.0225,
            longitude: 72.5714,
            isConnected: true,
            approvalStatus: HospitalApprovalStatus.APPROVED,
            submittedByName: data.name,
            submittedByEmail: data.email,
            reviewedAt: new Date(),
            ownerId: user.id,
          },
          select: { id: true, name: true },
        });

        hospitalId = hospital.id;
        hospitalName = hospital.name;

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            actorRole: Role.HOSPITAL,
            action: "HOSPITAL_ACCOUNT_REGISTERED",
            entityType: "Hospital",
            entityId: hospital.id,
            metadata: {
              hospitalId: hospital.id,
              hospitalName: hospital.name,
              ownerEmail: data.email,
            },
          },
        });

        return { user, hospitalId, hospitalName, isNewHospital: true };
      }

      // Case 2: Public Patient Registration (unchanged)
      if (data.role === "PATIENT") {
        resolvedRole = Role.PATIENT;

        const user = await tx.user.create({
          data: {
            email: data.email,
            passwordHash,
            name: data.name,
            phone: data.phone || null,
            role: Role.PATIENT,
          },
        });

        await tx.patientProfile.create({
          data: { userId: user.id },
        });
        await mergeMatchingWalkInsIntoAppUser(tx, {
          appUserId: user.id,
          name: data.name,
          phone: data.phone || null,
        });

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            actorRole: Role.PATIENT,
            action: "USER_REGISTERED",
            entityType: "User",
            entityId: user.id,
            metadata: {
              role: Role.PATIENT,
              hospitalId: null,
              viaInviteCode: false,
            },
          },
        });

        return {
          user,
          hospitalId: null,
          hospitalName: null,
          isNewHospital: false,
        };
      }

      // Case 3: Hospital Staff Registration (role & hospital strictly derived from invite code!)
      const now = new Date();
      const invite = await tx.hospitalInviteCode.findUnique({
        where: { code: data.inviteCode! },
        include: {
          hospital: {
            select: {
              id: true,
              name: true,
              isConnected: true,
              approvalStatus: true,
            },
          },
        },
      });

      if (
        !invite ||
        !invite.isActive ||
        !ALLOWED_INVITE_STAFF_ROLES.has(invite.role) ||
        (!invite.hospital.isConnected &&
          invite.hospital.approvalStatus !== HospitalApprovalStatus.APPROVED) ||
        (invite.expiresAt && invite.expiresAt <= now) ||
        invite.usedCount >= invite.maxUses
      ) {
        throw new Error("INVALID_INVITE_CODE");
      }

      // If the user explicitly picked a staff role, the code must match that role
      if (
        (data.role === "DOCTOR" ||
          data.role === "RECEPTIONIST" ||
          data.role === "PHARMACY") &&
        invite.role !== data.role
      ) {
        throw new Error(`ROLE_CODE_MISMATCH:${invite.role}:${data.role}`);
      }

      // Invite code determines the exact hospital & role on the server
      resolvedRole = invite.role;
      hospitalId = invite.hospital.id;
      hospitalName = invite.hospital.name;

      // Require doctor clinical details when the code resolves to DOCTOR
      if (resolvedRole === Role.DOCTOR) {
        if (
          !data.specialization ||
          !data.qualification ||
          !data.licenseNumber
        ) {
          throw new Error("MISSING_DOCTOR_DETAILS");
        }
      }

      const user = await tx.user.create({
        data: {
          email: data.email,
          passwordHash,
          name: data.name,
          phone: data.phone || null,
          role: resolvedRole,
        },
      });

      // Atomic conditional consumption ensures single-use codes cannot be reused even under concurrency
      const consumed = await tx.hospitalInviteCode.updateMany({
        where: {
          id: invite.id,
          isActive: true,
          usedCount: { lt: invite.maxUses },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        data: {
          usedCount: { increment: 1 },
          usedAt: now,
          usedByUserId: user.id,
        },
      });

      if (consumed.count !== 1) {
        throw new Error("INVALID_INVITE_CODE");
      }

      if (resolvedRole === Role.DOCTOR) {
        await tx.doctorProfile.create({
          data: {
            userId: user.id,
            hospitalId,
            specialization: data.specialization!,
            qualification: data.qualification!,
            licenseNumber: data.licenseNumber!,
            consultationFee: data.consultationFee ?? 500,
            availableDays: ["MON", "TUE", "WED", "THU", "FRI"],
            availableSlots: ["09:30", "11:00", "14:00", "16:00"],
          },
        });
      } else if (
        resolvedRole === Role.RECEPTIONIST ||
        resolvedRole === Role.PHARMACY
      ) {
        await tx.staffProfile.create({
          data: {
            userId: user.id,
            hospitalId,
            department:
              resolvedRole === Role.RECEPTIONIST
                ? StaffDepartment.RECEPTION
                : StaffDepartment.PHARMACY,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorRole: resolvedRole,
          action: "USER_REGISTERED",
          entityType: "User",
          entityId: user.id,
          metadata: {
            role: resolvedRole,
            hospitalId,
            viaInviteCode: true,
            inviteCode: invite.code,
          },
        },
      });

      return { user, hospitalId, hospitalName, isNewHospital: false };
    });

    // Provision default starter beds for brand-new Hospital accounts (ICU remains hidden/locked until ICU addon is paid)
    if (createdUser.isNewHospital && createdUser.hospitalId) {
      await seedStarterBedsForHospital(createdUser.hospitalId);
    }

    const role = createdUser.user.role as AppRole;
    const session = await createDbSession(createdUser.user.id, role, {
      ipAddress: ip,
      userAgent: request.headers.get("user-agent") ?? undefined,
    });

    let redirectTo = ROLE_HOME_PATH[role];
    if (role === "HOSPITAL") {
      redirectTo = "/hospital/choose-plan";
    } else if (role === "PATIENT") {
      const profile = await getPatientAboutMeProfile(createdUser.user.id);
      if (!profile?.isComplete) {
        redirectTo = "/patient/profile?setup=1";
      }
    } else if (
      (role === "RECEPTIONIST" || role === "DOCTOR" || role === "PHARMACY") &&
      createdUser.hospitalId
    ) {
      const sub = await getHospitalSubscriptionState(createdUser.hospitalId);
      if (!sub.hasActivePlan) {
        redirectTo = "/subscription-required";
      }
    }

    const response = NextResponse.json(
      {
        user: {
          id: createdUser.user.id,
          email: createdUser.user.email,
          name: createdUser.user.name,
          role,
          hospitalId: createdUser.hospitalId,
          hospitalName: createdUser.hospitalName,
        },
        redirectTo,
      },
      { status: 201 }
    );

    attachSessionCookie(response, session.cookieValue, session.expiresAt);
    return response;
  } catch (error: unknown) {
    if (error instanceof Error && error.message.startsWith("ROLE_CODE_MISMATCH:")) {
      const [, actualRole, selectedRole] = error.message.split(":");
      return NextResponse.json(
        {
          error: `This code is for ${actualRole}, not ${selectedRole}. Select ${actualRole} in the menu or use a ${selectedRole} code.`,
        },
        { status: 403 }
      );
    }

    if (error instanceof Error && error.message === "INVALID_INVITE_CODE") {
      return NextResponse.json(
        {
          error:
            "Invalid, already used, expired, or disabled hospital code. Ask your hospital owner for a new code.",
        },
        { status: 403 }
      );
    }

    if (error instanceof Error && error.message === "MISSING_DOCTOR_DETAILS") {
      return NextResponse.json(
        {
          error:
            "Specialization, qualification, and medical license number are required for doctor registration.",
        },
        { status: 400 }
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Email or medical license number is already registered" },
        { status: 409 }
      );
    }

    console.error("Register error:", error);
    return NextResponse.json(
      { error: "Unable to complete registration right now" },
      { status: 500 }
    );
  }
}
