import { z } from 'zod';
import { FUEL_CALCULATION_STATUSES } from '../enums.js';

export const createFuelLogSchema = z
  .object({
    odometer: z.number().int().min(0),
    liters: z.number().positive().max(500).nullable().optional(),
    totalCost: z.number().int().min(0).nullable().optional(),
    pricePerLiter: z.number().int().positive().nullable().optional(),
    fuelType: z.string().trim().max(40).nullable().optional(),
    isFull: z.boolean(),
    isReserveMarker: z.boolean().default(false),
    missedPrevious: z.boolean().default(false),
    loggedAt: z.string().datetime({ offset: true }).optional(),
    notes: z.string().trim().max(255).nullable().optional(),
    confirmWarnings: z.boolean().default(false),
  })
  .refine(
    (data) => {
      const hasLiters = data.liters !== null && data.liters !== undefined && data.liters > 0;
      const canDeriveLiters =
        data.totalCost !== null &&
        data.totalCost !== undefined &&
        data.totalCost > 0 &&
        data.pricePerLiter !== null &&
        data.pricePerLiter !== undefined &&
        data.pricePerLiter > 0;
      return hasLiters || canDeriveLiters;
    },
    {
      message: 'liters wajib diisi, atau isi totalCost (> 0) beserta pricePerLiter (> 0)',
      path: ['liters'],
    },
  );

export const updateFuelLogSchema = z.object({
  odometer: z.number().int().min(0).optional(),
  liters: z.number().positive().max(500).optional(),
  totalCost: z.number().int().min(0).nullable().optional(),
  pricePerLiter: z.number().int().positive().nullable().optional(),
  fuelType: z.string().trim().max(40).nullable().optional(),
  isFull: z.boolean().optional(),
  isReserveMarker: z.boolean().optional(),
  missedPrevious: z.boolean().optional(),
  loggedAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().trim().max(255).nullable().optional(),
  confirmWarnings: z.boolean().default(false),
});

export const fuelLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().optional(),
  to: z.string().optional(),
  status: z.enum(FUEL_CALCULATION_STATUSES).optional(),
});

export type CreateFuelLogInput = z.infer<typeof createFuelLogSchema>;
export type UpdateFuelLogInput = z.infer<typeof updateFuelLogSchema>;
export type FuelLogQueryInput = z.infer<typeof fuelLogQuerySchema>;
