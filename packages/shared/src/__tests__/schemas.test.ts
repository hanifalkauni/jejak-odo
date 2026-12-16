import { describe, expect, it } from 'vitest';
import {
  createFuelLogSchema,
  createMaintenanceItemSchema,
  createVehicleSchema,
  updateProfileSchema,
} from '../index.js';

describe('@jejakodo/shared schemas', () => {
  it('allows creating fuel log by totalCost and pricePerLiter without explicit liters', () => {
    const parsed = createFuelLogSchema.parse({
      odometer: 25400,
      totalCost: 55000,
      pricePerLiter: 12950,
      isFull: true,
    });
    expect(parsed.odometer).toBe(25400);
    expect(parsed.isFull).toBe(true);
  });

  it('rejects fuel log when neither liters nor totalCost+pricePerLiter are provided', () => {
    const result = createFuelLogSchema.safeParse({
      odometer: 25400,
      totalCost: 55000,
      isFull: true,
    });
    expect(result.success).toBe(false);
  });

  it('allows initialOilChange odometer <= initialOdometer on vehicle onboarding', () => {
    const parsed = createVehicleSchema.parse({
      name: 'Vixion Harian',
      brand: 'Yamaha',
      model: 'Vixion R',
      year: 2018,
      type: 'SPORT_MANUAL',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 11,
      initialOdometer: 20000,
      initialOilChange: {
        odometer: 19500,
        servicedAt: '2026-11-15',
        oilBaseType: 'FULL_SYNTHETIC',
      },
    });
    expect(parsed.initialOilChange?.odometer).toBe(19500);
  });

  it('requires at least one interval when creating custom maintenance item', () => {
    const result = createMaintenanceItemSchema.safeParse({
      name: 'Pajak STNK',
      actionType: 'SERVICE',
    });
    expect(result.success).toBe(false);
  });

  it('rejects anomalyMaxKmpl <= anomalyMinKmpl', () => {
    const result = updateProfileSchema.safeParse({
      anomalyMinKmpl: 50,
      anomalyMaxKmpl: 40,
    });
    expect(result.success).toBe(false);
  });
});
