import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const memberships = await prisma.businessMembership.count({
    where: { userId: session.user.id, isActive: true, business: { isActive: true } },
  });
  if (memberships > 0) redirect("/dashboard");

  return <OnboardingForm userName={session.user.name ?? ""} />;
}
