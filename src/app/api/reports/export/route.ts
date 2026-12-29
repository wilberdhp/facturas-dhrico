import { route, Errors } from "@/lib/api";
import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { prisma } from "@/lib/prisma";
import { summaryQuerySchema, getSummary } from "@/modules/reports/service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "reports:read");
    const parsed = summaryQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams.entries()));
    const query = parsed.success ? parsed.data : { days: 30 };
    const summary = await getSummary(ctx, query);

    const from = new Date(summary.period.from);
    const to = new Date(summary.period.to);
    const sales = await prisma.sale.findMany({
      where: { businessId: ctx.business.id, createdAt: { gte: from, lte: to } },
      include: { customer: { select: { name: true } }, currency: { select: { id: true } }, user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = "Facturas Dhrico";

    const resumen = wb.addWorksheet("Resumen");
    resumen.addRow(["Informe comercial", `${new Date(summary.period.from).toLocaleDateString("es-HN")} — ${new Date(summary.period.to).toLocaleDateString("es-HN")}`]);
    resumen.addRow([]);
    resumen.addRow(["Moneda de visualización", summary.displayCurrency.code]);
    if (summary.conversion.applied) resumen.addRow(["Conversión aplicada", summary.conversion.note]);
    resumen.addRow(["Cantidad de ventas", summary.totals.salesCount]);
    resumen.addRow(["Ingresos", summary.totals.revenue]);
    resumen.addRow(["Impuestos recaudados", summary.totals.taxCollected]);
    resumen.addRow(["Devoluciones", summary.totals.refunds]);
    resumen.addRow(["Ganancia bruta estimada", summary.totals.grossProfitEstimate]);
    resumen.addRow([]);
    resumen.addRow(["Ventas por día"]);
    resumen.addRow(["Día", "Ingresos", "Cantidad"]);
    for (const day of summary.salesByDay) resumen.addRow([day.day, day.revenue, day.count]);
    resumen.addRow([]);
    resumen.addRow(["Productos más vendidos"]);
    resumen.addRow(["Producto", "Cantidad", "Ingresos"]);
    for (const p of summary.topProducts) resumen.addRow([p.name, p.quantity, p.revenue]);
    resumen.addRow([]);
    resumen.addRow(["Métodos de pago"]);
    resumen.addRow(["Método", "Importe"]);
    for (const m of summary.paymentMethods) resumen.addRow([m.method, m.amount]);

    const ws = wb.addWorksheet("Ventas");
    ws.columns = [
      { header: "Número", key: "number", width: 18 },
      { header: "Fecha", key: "date", width: 20 },
      { header: "Cliente", key: "customer", width: 30 },
      { header: "Vendedor", key: "seller", width: 20 },
      { header: "Moneda", key: "currency", width: 8 },
      { header: "Total", key: "total", width: 14 },
      { header: "Pagado", key: "paid", width: 14 },
      { header: "Estado", key: "status", width: 12 },
      { header: "Estado pago", key: "payment", width: 12 },
    ];
    for (const s of sales) {
      ws.addRow({
        number: s.number,
        date: s.createdAt.toISOString().slice(0, 16).replace("T", " "),
        customer: s.customer?.name ?? "",
        seller: s.user.name,
        currency: s.currency.id,
        total: Number(s.total),
        paid: Number(s.paidTotal),
        status: s.status,
        payment: s.paymentStatus,
      });
    }

    const buffer = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
      status: 200,
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="informe-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      },
    });
  });
}

export const dynamic = "force-dynamic";
