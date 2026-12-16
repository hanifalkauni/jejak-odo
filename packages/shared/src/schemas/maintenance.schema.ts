import { z } from 'zod';
import {
  MAINTENANCE_ACTION_TYPES,
  MAINTENANCE_CATEGORIES,
  OIL_BASE_TYPES,
} from '../enums.js';

export const createMaintenanceItemSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    category: z.enum(MAINTENANCE_CATEGORIES).default('PART'),
    actionType: z.enum(MAINTENANCE_ACTION_TYPES),
    intervalKm: z.number().int().positive().nullable().optional(),
    intervalMonths: z.number().int().positive().nullable().optional(),
    intervalOilCycles: z.number().int().positive().nullable().optional(),
    warningKmOverride: z.number().int().positive().nullable().optional(),
    warningDaysOverride: z.number().int().positive().nullable().optional(),
  })
  .refine(
    (data) =>
      (data.intervalKm ?? null) !== null ||
      (data.intervalMonths ?? null) !== null ||
      (data.intervalOilCycles ?? null) !== null,
    {
      message: 'Minimal salah satu dari intervalKm, intervalMonths, atau intervalOilCycles wajib diisi',
      path: ['intervalKm'],
    },
  );

export const updateMaintenanceItemSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  actionType: z.enum(MAINTENANCE_ACTION_TYPES).optional(),
  intervalKm: z.number().int().positive().nullable().optional(),
  intervalMonths: z.number().int().positive().nullable().optional(),
  intervalOilCycles: z.number().int().positive().nullable().optional(),
  warningKmOverride: z.number().int().positive().nullable().optional(),
  warningDaysOverride: z.number().int().positive().nullable().optional(),
  isCustomIntervalLocked: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const snoozeMaintenanceItemSchema = z.object({
  days: z.number().int().min(0).max(30).default(7),
});

export const createMaintenanceLogSchema = z.object({
  maintenanceItemId: z.string().uuid(),
  odometer: z.number().int().min(0),
  servicedAt: z.string().datetime({ offset: true }).optional(),
  cost: z.number().int().min(0).nullable().optional(),
  oilBaseType: z.enum(OIL_BASE_TYPES).nullable().optional(),
  brandOrSpec: z.string().trim().max(100).nullable().optional(),
  updateIntervalToPreset: z.boolean().default(true),
  notes: z.string().trim().max(255).nullable().optional(),
});

export const updateMaintenanceLogSchema = z.object({
  odometer: z.number().int().min(0).optional(),
  servicedAt: z.string().datetime({ offset: true }).optional(),
  cost: z.number().int().min(0).nullable().optional(),
  oilBaseType: z.enum(OIL_BASE_TYPES).nullable().optional(),
  brandOrSpec: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(255).nullable().optional(),
});

export const createServiceSessionSchema = z.object({
  odometer: z.number().int().min(0),
  servicedAt: z.string().datetime({ offset: true }).optional(),
  workshopName: z.string().trim().max(100).nullable().optional(),
  laborCost: z.number().int().min(0).default(0),
  notes: z.string().trim().max(255).nullable().optional(),
  items: z
    .array(
      z.object({
        maintenanceItemId: z.string().uuid(),
        cost: z.number().int().min(0).nullable().optional(),
        oilBaseType: z.enum(OIL_BASE_TYPES).nullable().optional(),
        brandOrSpec: z.string().trim().max(100).nullable().optional(),
        updateIntervalToPreset: z.boolean().default(true),
        notes: z.string().trim().max(255).nullable().optional(),
      }),
    )
    .min(1),
});

export type CreateMaintenanceItemInput = z.infer<typeof createMaintenanceItemSchema>;
export type UpdateMaintenanceItemInput = z.infer<typeof updateMaintenanceItemSchema>;
export type SnoozeMaintenanceItemInput = z.infer<typeof snoozeMaintenanceItemSchema>;
export type CreateMaintenanceLogInput = z.infer<typeof createMaintenanceLogSchema>;
export type UpdateMaintenanceLogInput = z.infer<typeof updateMaintenanceLogSchema>;
export type CreateServiceSessionInput = z.infer<typeof createServiceSessionSchema>;
