import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(255).transform((val) => val.toLowerCase()),
  password: z.string().min(8).max(128),
  timezone: z.string().trim().min(1).max(64).default('Asia/Jakarta'),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(255).transform((val) => val.toLowerCase()),
  password: z.string().min(1).max(128),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    reminderHour: z.number().int().min(0).max(23).optional(),
    defaultVehicleId: z.string().uuid().nullable().optional(),
    anomalyMinKmpl: z.number().int().positive().max(200).optional(),
    anomalyMaxKmpl: z.number().int().positive().max(500).optional(),
  })
  .refine(
    (data) => {
      if (data.anomalyMinKmpl !== undefined && data.anomalyMaxKmpl !== undefined) {
        return data.anomalyMaxKmpl > data.anomalyMinKmpl;
      }
      return true;
    },
    {
      message: 'anomalyMaxKmpl harus lebih besar dari anomalyMinKmpl',
      path: ['anomalyMaxKmpl'],
    },
  );

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
