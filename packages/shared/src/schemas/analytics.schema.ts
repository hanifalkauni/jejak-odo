import { z } from 'zod';

export const FUEL_TREND_RANGES = ['30d', '90d', '1y', 'all'] as const;
export type FuelTrendRange = (typeof FUEL_TREND_RANGES)[number];

export const fuelTrendQuerySchema = z.object({
  range: z.enum(FUEL_TREND_RANGES).default('90d'),
});

export const expensesQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(36).default(6),
});

export type FuelTrendQuery = z.infer<typeof fuelTrendQuerySchema>;
export type ExpensesQuery = z.infer<typeof expensesQuerySchema>;
