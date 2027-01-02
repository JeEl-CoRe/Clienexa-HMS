import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { isSafeStoredFilename, readLocalStoredFile } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
): Promise<NextResponse> {
  const guard = await requireApiRole(["HOSPITAL", "RECEPTIONIST", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { filename } = await context.params;
  if (!isSafeStoredFilename(filename)) {
    return NextResponse.json({ error: "Invalid file name" }, { status: 400 });
  }

  const assetUrlHospital = `/api/hospital/bill-settings/assets/${filename}`;
  const assetUrlRec = `/api/receptionist/bill-settings/assets/${filename}`;
  const owner = await prisma.billSetting.findFirst({
    where: {
      OR: [
        { logoUrl: assetUrlHospital },
        { signatureUrl: assetUrlHospital },
        { logoUrl: assetUrlRec },
        { signatureUrl: assetUrlRec },
      ],
    },
    select: { hospitalId: true },
  });

  if (!owner) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  if (
    guard.user.role !== "ADMIN" &&
    owner.hospitalId !== guard.user.hospitalId
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const fileData = await readLocalStoredFile(filename);
  if (!fileData) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  const body = new Uint8Array(fileData.bytes.byteLength);
  body.set(fileData.bytes);

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": fileData.mimeType,
      "Content-Length": String(body.byteLength),
      "Content-Disposition": `inline; filename="${filename}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
