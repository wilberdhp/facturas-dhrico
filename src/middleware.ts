import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const { pathname } = req.nextUrl;

  // Las APIs se autorizan dentro de cada handler (requieren Prisma/membresía).
  if (pathname.startsWith("/api")) return;
  // Landing pública
  if (pathname === "/") return;

  const isLogin = pathname === "/login";
  if (!isLoggedIn && !isLogin) {
    const url = new URL("/login", req.nextUrl);
    url.searchParams.set("callbackUrl", pathname);
    return Response.redirect(url);
  }
  if (isLoggedIn && isLogin) {
    return Response.redirect(new URL("/dashboard", req.nextUrl));
  }
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
