import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { resolveBusinessContext, ACTIVE_BUSINESS_COOKIE } from "@/lib/business-context";
import { prisma } from "@/lib/prisma";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const memberships = await prisma.businessMembership.count({
    where: { userId: session.user.id, isActive: true, business: { isActive: true } },
  });
  if (memberships === 0) redirect("/onboarding");

  // Sin cookie de negocio activo (p. ej. justo tras el login): bootstrap.
  const cookieStore = await cookies();
  if (!cookieStore.get(ACTIVE_BUSINESS_COOKIE)?.value) {
    redirect("/api/bootstrap-business");
  }

  const ctx = await resolveBusinessContext();
  if (!ctx) redirect("/onboarding");

  const businesses = await prisma.businessMembership.findMany({
    where: { userId: session.user.id, isActive: true, business: { isActive: true } },
    include: { business: { select: { id: true, name: true } } },
    orderBy: { joinedAt: "asc" },
  });

  return (
    <Providers>
      <AppShell
        business={{ id: ctx.business.id, name: ctx.business.name }}
        businesses={businesses.map((m) => ({ id: m.business.id, name: m.business.name }))}
        user={{ name: ctx.user.name, email: ctx.user.email, roleKeys: ctx.membership.roleKeys }}
        permissions={[...ctx.permissions]}
      >
        {children}
      </AppShell>
    </Providers>
  );
}
