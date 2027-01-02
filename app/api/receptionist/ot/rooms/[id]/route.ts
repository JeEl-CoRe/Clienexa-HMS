import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { updateOtRoomConfig } from "@/lib/services/operation-theater";
import { updateOtRoomSchema } from "@/lib/validators/ot";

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

  const guard = await requireApiRole(["RECEPTIONIST"], {
    requiredModule: "OT",
  });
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

  const parsed = updateOtRoomSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid OT room update" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const room = await updateOtRoomConfig({
      hospitalId: guard.user.hospitalId,
      roomId: id,
      receptionistUserId: guard.user.id,
      input: parsed.data,
    });
    return NextResponse.json({ room }, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "OT_ROOM_NOT_FOUND") {
        return NextResponse.json({ error: "OT room not found." }, { status: 404 });
      }
      if (error.message === "OT_ROOM_IN_SURGERY") {
        return NextResponse.json(
          { error: "Cannot change room status while a surgery is actively in progress." },
          { status: 409 }
        );
      }
    }
    console.error("Update OT room error:", error);
    return NextResponse.json(
      { error: "Unable to update OT room right now." },
      { status: 500 }
    );
  }
}
