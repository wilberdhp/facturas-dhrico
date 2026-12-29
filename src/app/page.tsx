import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { ReceiptText, ShoppingCart, Receipt, Boxes, Globe2, Coins, ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  const features = [
    { icon: ShoppingCart, title: "Punto de venta rápido", text: "Búsqueda por nombre, SKU o código de barras, carrito ágil, descuentos, impuestos y productos personalizados." },
    { icon: Receipt, title: "Facturación comercial y fiscal", text: "PDF A4 y ticket 80 mm con numeración configurable; facturación electrónica por proveedor con cola y reintentos." },
    { icon: Globe2, title: "Multiempresa real", text: "Negocios independientes con usuarios, roles y permisos propios desde una sola cuenta." },
    { icon: Coins, title: "Multimoneda", text: "Moneda principal, monedas aceptadas, tipos de cambio con vigencia y pagos en distintas monedas." },
    { icon: Boxes, title: "Inventario confiable", text: "Movimientos auditables, ajustes con motivo, alertas de stock bajo y ventas sin control de existencias." },
    { icon: ShieldCheck, title: "Seguridad financiera", text: "Transacciones, bloqueos de fila, idempotencia, auditoría y facturas emitidas inmutables." },
  ];

  return (
    <main className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2 font-bold">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><ReceiptText className="h-4 w-4" /></div>
          Facturas Dhrico
        </div>
        <Link href="/login" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
          Iniciar sesión
        </Link>
      </header>

      <section className="mx-auto max-w-6xl px-6 pb-16 pt-10 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">
          Vende, factura y administra <span className="text-primary">varios negocios</span> desde una sola plataforma
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">
          Punto de venta, facturación comercial y fiscal electrónica, inventario, clientes, multimoneda e informes — con integridad financiera de principio a fin.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className="rounded-md bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Comenzar ahora</Link>
          <a href="/api/docs" className="rounded-md border px-6 py-3 text-sm font-semibold hover:bg-accent">Documentación API</a>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-6 pb-20 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="rounded-lg border bg-card p-5 shadow-sm">
            <f.icon className="mb-3 h-6 w-6 text-primary" />
            <h2 className="mb-1 font-semibold">{f.title}</h2>
            <p className="text-sm text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        Facturas Dhrico — plataforma multiempresa de ventas, facturación e inventario
      </footer>
    </main>
  );
}
