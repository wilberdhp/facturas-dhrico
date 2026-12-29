import type { NextAuthConfig } from "next-auth";

/**
 * Config base de Auth.js (sin Prisma — usable en middleware edge).
 * El negocio activo y los permisos NO viven en el token: se resuelven por petición.
 */
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  trustHost: true,
  callbacks: {
    jwt({ token, user }) {
      if (user) token.userId = user.id;
      return token;
    },
    session({ session, token }) {
      if (session.user && token.userId) session.user.id = String(token.userId);
      return session;
    },
  },
  providers: [],
} satisfies NextAuthConfig;
