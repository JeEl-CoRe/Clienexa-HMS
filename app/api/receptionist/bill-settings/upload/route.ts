import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import { requireApiRole } from "@/lib/auth/guards";
import { updateBillSettingAssetUrl } from "@/lib/services/bill-settings";
import { validateAndStoreMedicalFile } from "@/lib/storage";

const MAX_ASSET_BYTES = 2 * 1024 * 1024; // 2 MB

export async function POST(request: Request): Promise<NextResponse> {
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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form upload" }, { status: 400 });
  }

  const kind = formData.get("kind");
  if (kind !== "logo" && kind !== "signature") {
    return NextResponse.json(
      { error: "Upload kind must be 'logo' or 'signature'." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json(
      { error: "Select an image file to upload." },
      { status: 400 }
    );
  }

  if (file.size > MAX_ASSET_BYTES) {
    return NextResponse.json(
      { error: "Image must be 2 MB or smaller." },
      { status: 400 }
    );
  }

  try {
    const stored = await validateAndStoreMedicalFile(file);
    if (stored.mimeType === "application/pdf") {
      return NextResponse.json(
        { error: "Upload a PNG, JPEG, or WebP image for logo or signature." },
        { status: 400 }
      );
    }

    const assetUrl =
      stored.storageBackend === "vercel-blob"
        ? stored.fileUrl
        : `/api/receptionist/bill-settings/assets/${stored.fileName}`;

    const settings = await updateBillSettingAssetUrl({
      hospitalId: guard.user.hospitalId,
      kind,
      assetUrl,
    });

    return NextResponse.json({ assetUrl, settings }, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unable to upload image.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
