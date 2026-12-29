"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { ACTIVE_BUSINESS_COOKIE } from "@/lib/business-context";
import { createBusiness as createBusinessService } from "@/modules/businesses/service";
import { ensurePermissions } from "@/modules/businesses/service";

export async function setActiveBusiness(formData: FormData) {
  const businessId = String(formData.get("businessId") ?? "");
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  if (businessId) {
    const membership = await prisma.businessMembership.findFirst({
      where: { userId: session.user.id, businessId, isActive: true, business: { isActive: true } },
      select: { id: true },
    });
    if (membership) {
      const store = await cookies();
      store.set(ACTIVE_BUSINESS_COOKIE, businessId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
    }
  }
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  currencyCode: z.string().trim().min(3).max(3).toUpperCase(),
  extraCurrencyCodes: z.array(z.string()).default([]),
  taxId: z.string().trim().max(50).optional(),
  country: z.string().trim().max(60).optional(),
});

export async function createBusinessAction(formData: FormData) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await ensurePermissions();

  const extraRaw = String(formData.get("extraCurrencies") ?? "");
  const parsed = createSchema.safeParse({
    name: formData.get("name"),
    currencyCode: formData.get("currencyCode") || "USD",
    extraCurrencyCodes: extraRaw ? extraRaw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) : [],
    taxId: String(formData.get("taxId") ?? "") || undefined,
    country: String(formData.get("country") ?? "") || undefined,
  });
  if (!parsed.success) return;

  const result = await createBusinessService(
    { id: session.user.id, name: session.user.name ?? "Propietario" },
    parsed.data
  );

  const store = await cookies();
  store.set(ACTIVE_BUSINESS_COOKIE, result.businessId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}
