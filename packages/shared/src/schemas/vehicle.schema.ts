import { z } from 'zod';
import { COOLING_TYPES, OIL_BASE_TYPES, VEHICLE_TYPES } from '../enums.js';

const maxVehicleYear = new Date().getUTCFullYear() + 1;

export const initialOilChangeSchema = z.object({
  odometer: z.number().int().min(0),
  servicedAt: z
    .string()
    .trim()
    .refine(
      (val) => /^\d{4}-\d{2}-\d{2}$/.test(val) || !Number.isNaN(Date.parse(val)),
      'Format tanggal atau timestamp servicedAt tidak valid',
    ),
  oilBaseType: z.enum(OIL_BASE_TYPES),
  brandOrSpec: z.string().trim().max(100).nullable().optional(),
  cost: z.number().int().min(0).nullable().optional(),
});

export const createVehicleSchema = z.object({
  name: z.string().trim().min(1).max(60),
  brand: z.string().trim().min(1).max(40),
  model: z.string().trim().min(1).max(60),
  year: z.number().int().min(1970).max(maxVehicleYear),
  plateNumber: z.string().trim().max(15).nullable().optional(),
  type: z.enum(VEHICLE_TYPES),
  coolingType: z.enum(COOLING_TYPES),
  tankCapacity: z.number().positive().max(100),
  initialOdometer: z.number().int().min(0),
  initialOilChange: initialOilChangeSchema.nullable().optional(),
});

export const updateVehicleSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  brand: z.string().trim().min(1).max(40).optional(),
  model: z.string().trim().min(1).max(60).optional(),
  year: z.number().int().min(1970).max(maxVehicleYear).optional(),
  plateNumber: z.string().trim().max(15).nullable().optional(),
  coolingType: z.enum(COOLING_TYPES).optional(),
  tankCapacity: z.number().positive().max(100).optional(),
});

export const archiveVehicleSchema = z.object({
  archived: z.boolean(),
});

export const createOdometerResetSchema = z.object({
  previousOdometer: z.number().int().min(0),
  newOdometer: z.number().int().min(0),
  resetAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().trim().max(255).nullable().optional(),
});

export type InitialOilChangeInput = z.infer<typeof initialOilChangeSchema>;
export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
export type ArchiveVehicleInput = z.infer<typeof archiveVehicleSchema>;
export type CreateOdometerResetInput = z.infer<typeof createOdometerResetSchema>;
