import { z } from "zod";

export const createBusinessSchema = z.object({
  name: z.string().trim().min(2).max(100),
  legalName: z.string().trim().max(200).optional().nullable(),
  taxId: z.string().trim().max(50).optional().nullable(),
  email: z.string().email().max(200).optional().nullable().or(z.literal("")),
  phone: z.string().trim().max(50).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  country: z.string().trim().max(60).optional().nullable(),
  currencyCode: z.string().trim().min(3).max(3).toUpperCase().default("USD"),
  extraCurrencyCodes: z.array(z.string().trim().min(3).max(3).toUpperCase()).max(9).default([]),
});

export const updateBusinessSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  legalName: z.string().trim().max(200).optional().nullable(),
  taxId: z.string().trim().max(50).optional().nullable(),
  email: z.string().email().max(200).optional().nullable().or(z.literal("")),
  phone: z.string().trim().max(50).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  country: z.string().trim().max(60).optional().nullable(),
  logoUrl: z.string().trim().url().max(500).optional().nullable(),
});

export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;
