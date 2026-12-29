import { route, Errors } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { renderInvoicePdf } from "@/modules/invoicing/pdf/render";
import { safeFileName } from "@/lib/utils";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: { invoiceId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "invoices:read");
    const origin = new URL(req.url).origin;
    const { buffer, fileName } = await renderInvoicePdf(ctx, params.invoiceId, "ticket", origin);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="${safeFileName(fileName)}"`,
      },
    });
  });
}

export const dynamic = "force-dynamic";
