"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { setActiveBusiness } from "@/app/(app)/actions";
import {
  LayoutDashboard, ShoppingCart, Package, Boxes, Users, ReceiptText, CreditCard,
  Calculator, BarChart3, UsersRound, Settings, ChevronDown, Moon, Sun, Menu, X, LogOut, Building2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  highlight?: boolean;
}

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard:view" },
  { href: "/pos", label: "Punto de venta", icon: ShoppingCart, permission: "pos:use", highlight: true },
  { href: "/sales", label: "Ventas", icon: CreditCard, permission: "sales:read" },
  { href: "/invoices", label: "Facturas", icon: ReceiptText, permission: "invoices:read" },
  { href: "/products", label: "Productos", icon: Package, permission: "products:read" },
  { href: "/inventory", label: "Inventario", icon: Boxes, permission: "inventory:read" },
  { href: "/customers", label: "Clientes", icon: Users, permission: "customers:read" },
  { href: "/payments", label: "Pagos", icon: CreditCard, permission: "payments:read" },
  { href: "/cash", label: "Caja", icon: Calculator, permission: "cash:manage" },
  { href: "/reports", label: "Informes", icon: BarChart3, permission: "reports:read" },
  { href: "/team", label: "Equipo", icon: UsersRound, permission: "team:manage" },
  { href: "/settings", label: "Ajustes", icon: Settings, permission: "settings:write" },
];

export function AppShell({
  business, businesses, user, permissions, children,
}: {
  business: { id: string; name: string };
  businesses: Array<{ id: string; name: string }>;
  user: { name: string; email: string; roleKeys: string[] };
  permissions: string[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(() => {
    if (typeof document !== "undefined") return document.documentElement.classList.contains("dark");
    return false;
  });

  const items = NAV.filter((item) => !item.permission || permissions.includes(item.permission));

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("fd-theme", next ? "dark" : "light"); } catch {}
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <ReceiptText className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">Facturas Dhrico</p>
          <p className="truncate text-xs text-muted-foreground">{user.roleKeys[0] ?? ""}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto p-2 thin-scroll">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                active ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                item.highlight && !active ? "font-medium text-foreground" : ""
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-3 text-xs text-muted-foreground">
        <p className="truncate font-medium text-foreground">{user.name}</p>
        <p className="truncate">{user.email}</p>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="mt-2 flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-accent hover:text-foreground"
        >
          <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 border-r bg-card md:block">{sidebar}</aside>

      {/* Sidebar móvil */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r bg-card">
            <button className="absolute right-2 top-2 rounded p-1.5 hover:bg-accent" onClick={() => setMobileOpen(false)}>
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col md:pl-60">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-13 items-center gap-3 border-b bg-card/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-card/80">
          <button className="rounded p-1.5 hover:bg-accent md:hidden" onClick={() => setMobileOpen(true)} aria-label="Menú">
            <Menu className="h-5 w-5" />
          </button>

          <form action={setActiveBusiness} className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <select
              name="businessId"
              defaultValue={business.id}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm font-medium"
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </form>

          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Tema">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Link href="/pos">
              <Button size="sm" className="hidden sm:inline-flex">Vender</Button>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
