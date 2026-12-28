import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/guards";
import { generateBillPdfBytes } from "@/lib/billing/pdf-generator";
import { getHospitalBillDetail } from "@/lib/services/billing";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const guard = await requireApiRole(["RECEPTIONIST"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.hospitalId) {
    return NextResponse.json(
      { error: "Receptionist account is not linked to a hospital." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const bill = await getHospitalBillDetail({
    billId: id,
    hospitalId: guard.user.hospitalId,
  });
  if (!bill) {
    return NextResponse.json({ error: "Bill not found." }, { status: 404 });
  }

  try {
    const pdfBytes = await generateBillPdfBytes(bill);
    const body = new Uint8Array(pdfBytes.byteLength);
    body.set(pdfBytes);
    const safeFilename = bill.billNumber.replace(/[^A-Za-z0-9-_]/g, "_");

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(body.byteLength),
        "Content-Disposition": `attachment; filename="${safeFilename}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (error: unknown) {
    console.error("Generate bill PDF error:", error);
    return NextResponse.json(
      { error: "Unable to generate PDF bill right now." },
      { status: 500 }
    );
  }
}
