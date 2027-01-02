import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  addHospitalBed,
  listHospitalBedsForManager,
  updateHospitalBed,
  updateHospitalWardPricing,
} from "@/lib/services/hospital-dashboard";
import {
  addHospitalBedSchema,
  updateHospitalBedSchema,
  updateWardPriceSchema,
} from "@/lib/validators/hospital-dashboard";

export async function GET(): Promise<NextResponse> {
  const guard = await requireApiRole(["HOSPITAL"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Hospital account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const data = await listHospitalBedsForManager(guard.user.hospitalId);
  return NextResponse.json(data, { status: 200 });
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

  const parsed = addHospitalBedSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bed details" },
      { status: 400 }
    );
  }

  try {
    const bed = await addHospitalBed({
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ bed }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "ICU_MODULE_LOCKED") {
      return NextResponse.json(
        {
          code: "MODULE_LOCKED",
          error:
            "ICU Module is not unlocked on your plan. Purchase ICU Module from My Plan to add ICU beds.",
        },
        { status: 403 }
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "A bed with this bed number already exists in your hospital." },
        { status: 409 }
      );
    }
    console.error("Add bed error:", error);
    return NextResponse.json(
      { error: "Unable to add bed right now." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request): Promise<NextResponse> {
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

  const isWardBulk =
    typeof body === "object" &&
    body !== null &&
    !("id" in body) &&
    "wardType" in body &&
    "pricePerDay" in body;

  try {
    if (isWardBulk) {
      const parsed = updateWardPriceSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid ward price" },
          { status: 400 }
        );
      }
      await updateHospitalWardPricing({
        hospitalId: guard.user.hospitalId,
        input: parsed.data,
      });
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const parsed = updateHospitalBedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid bed update" },
        { status: 400 }
      );
    }
    const bed = await updateHospitalBed({
      hospitalId: guard.user.hospitalId,
      actorUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ bed }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "ICU_MODULE_LOCKED") {
      return NextResponse.json(
        {
          code: "MODULE_LOCKED",
          error:
            "ICU Module is not unlocked on your plan. Purchase ICU Module from My Plan to manage ICU wards.",
        },
        { status: 403 }
      );
    }
    if (error instanceof Error && error.message === "BED_NOT_FOUND") {
      return NextResponse.json(
        { error: "Bed not found in your hospital." },
        { status: 404 }
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Another bed already uses this bed number." },
        { status: 409 }
      );
    }
    console.error("Update bed error:", error);
    return NextResponse.json(
      { error: "Unable to update bed right now." },
      { status: 500 }
    );
  }
}
