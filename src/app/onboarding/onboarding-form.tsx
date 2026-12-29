"use client";

import { useState, useTransition } from "react";
import { createBusinessAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ReceiptText, Loader2 } from "lucide-react";

const CURRENCIES = ["USD", "EUR", "HNL", "GTQ", "MXN", "COP", "CRC", "PEN", "CLP", "ARS", "BRL", "DOP", "GBP", "JPY", "CAD"];

export function OnboardingForm({ userName }: { userName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md p-6">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ReceiptText className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold">Crea tu primer negocio</h1>
          <p className="text-sm text-muted-foreground">
            {userName ? `¡Hola, ${userName}! ` : ""}Cada negocio es independiente: productos, clientes, facturas y usuarios propios.
          </p>
        </div>

        <form
          action={(fd) => {
            setError(null);
            startTransition(() => createBusinessAction(fd));
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="name">Nombre del negocio *</Label>
            <Input id="name" name="name" required minLength={2} placeholder="Mi tienda" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="currencyCode">Moneda principal *</Label>
              <Select id="currencyCode" name="currencyCode" defaultValue="USD">
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="country">País</Label>
              <Input id="country" name="country" placeholder="Honduras" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="extraCurrencies">Monedas adicionales (separadas por coma)</Label>
            <Input id="extraCurrencies" name="extraCurrencies" placeholder="HNL, EUR" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="taxId">RNC/NIT fiscal</Label>
            <Input id="taxId" name="taxId" placeholder="0801-1990-01234" />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Crear negocio
          </Button>
        </form>
      </Card>
    </main>
  );
}
