import { manualFiscalProvider } from "./providers/manual";
import type { FiscalProvider } from "./types";

const providers = new Map<string, FiscalProvider>();

export function registerFiscalProvider(provider: FiscalProvider): void {
  providers.set(provider.key, provider);
}

registerFiscalProvider(manualFiscalProvider);

export function getFiscalProvider(key: string | null | undefined): FiscalProvider | null {
  if (!key) return null;
  return providers.get(key) ?? null;
}

export function listFiscalProviders(): Array<{ key: string; jurisdiction: string; name: string; canEmit: boolean }> {
  return [...providers.values()].map((p) => ({
    key: p.key,
    jurisdiction: p.jurisdiction,
    name: p.name,
    canEmit: p.key !== "manual",
  }));
}
