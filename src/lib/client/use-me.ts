"use client";

import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api-client";

export interface MeResponse {
  authenticated: boolean;
  user: { id: string; name: string; email: string } | null;
  businesses: Array<{ businessId: string; name: string; slug: string; roleKeys: string[]; defaultCurrencyId: string }>;
  context: { businessId: string; businessName: string; roleKeys: string[]; permissions: string[] } | null;
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => apiGet<MeResponse>("/api/me"),
    staleTime: 30_000,
  });
}

export function usePermissions() {
  const { data } = useMe();
  const permissions = new Set(data?.context?.permissions ?? []);
  return {
    can: (key: string) => permissions.has(key),
    permissions,
    ready: !!data,
    roleKeys: data?.context?.roleKeys ?? [],
  };
}
