import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function LinkButton({ href, children, variant = "default", size = "sm" }: { href: string; children: React.ReactNode; variant?: "default" | "outline" | "ghost" | "secondary"; size?: "sm" | "default" }) {
  return (
    <Link href={href}>
      <Button variant={variant} size={size}>{children}</Button>
    </Link>
  );
}
