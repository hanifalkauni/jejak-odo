import {
  OIL_PRESETS,
  type CoolingType,
  type MaintenanceActionType,
  type MaintenanceCategory,
  type OilBaseType,
  type VehicleType,
} from '@jejakodo/shared';
import type { MaintenanceItemRecord } from '../entities/maintenance.entity.js';
import type { IIdGenerator } from '../ports/security.port.js';

interface SeedTemplate {
  readonly name: string;
  readonly category: MaintenanceCategory;
  readonly actionType: MaintenanceActionType;
  readonly intervalKm: number | null;
  readonly intervalMonths: number | null;
  readonly intervalOilCycles: number | null;
  readonly currentOilBaseType: OilBaseType | null;
}

/**
 * Menambahkan N bulan ke tanggal kalender YYYY-MM-DD dengan clamping akhir bulan (mis. 31 Jan + 1 bln -> 28/29 Feb).
 */
export function addMonthsToIsoDate(isoDate: string, months: number): string {
  const parts = isoDate.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;

  const targetMonthTotal = month + months;
  const targetYear = year + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  const mm = String(targetMonth + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

export class VehicleSeeder {
  generateInitialMaintenanceItems(params: {
    vehicleId: string;
    vehicleType: VehicleType;
    coolingType: CoolingType;
    now: Date;
    idGenerator: IIdGenerator;
  }): MaintenanceItemRecord[] {
    const templates: SeedTemplate[] = [];

    if (params.vehicleType !== 'ELECTRIC') {
      templates.push({
        name: 'Oli Mesin',
        category: 'OIL',
        actionType: 'REPLACE',
        intervalKm: 2500,
        intervalMonths: 3,
        intervalOilCycles: null,
        currentOilBaseType: 'SEMI_SYNTHETIC',
      });
    }

    templates.push(
      {
        name: 'Kampas Rem Depan',
        category: 'PART',
        actionType: 'REPLACE',
        intervalKm: 12000,
        intervalMonths: null,
        intervalOilCycles: null,
        currentOilBaseType: null,
      },
      {
        name: 'Kampas Rem Belakang',
        category: 'PART',
        actionType: 'REPLACE',
        intervalKm: 12000,
        intervalMonths: null,
        intervalOilCycles: null,
        currentOilBaseType: null,
      },
      {
        name: 'Ban Depan',
        category: 'PART',
        actionType: 'REPLACE',
        intervalKm: 18000,
        intervalMonths: 36,
        intervalOilCycles: null,
        currentOilBaseType: null,
      },
      {
        name: 'Ban Belakang',
        category: 'PART',
        actionType: 'REPLACE',
        intervalKm: 15000,
        intervalMonths: 36,
        intervalOilCycles: null,
        currentOilBaseType: null,
      },
    );

    if (params.vehicleType !== 'ELECTRIC') {
      templates.push(
        {
          name: 'Busi',
          category: 'PART',
          actionType: 'REPLACE',
          intervalKm: 10000,
          intervalMonths: 12,
          intervalOilCycles: null,
          currentOilBaseType: null,
        },
        {
          name: 'Filter Udara',
          category: 'PART',
          actionType: 'REPLACE',
          intervalKm: 12000,
          intervalMonths: 12,
          intervalOilCycles: null,
          currentOilBaseType: null,
        },
        {
          name: 'Filter Oli',
          category: 'PART',
          actionType: 'REPLACE',
          intervalKm: 5000,
          intervalMonths: null,
          intervalOilCycles: 2,
          currentOilBaseType: null,
        },
      );
    }

    templates.push(
      {
        name: 'Minyak Rem',
        category: 'PART',
        actionType: 'REPLACE',
        intervalKm: 20000,
        intervalMonths: 24,
        intervalOilCycles: null,
        currentOilBaseType: null,
      },
      {
        name: 'Aki (Battery)',
        category: 'PART',
        actionType: 'REPLACE',
        intervalKm: null,
        intervalMonths: 24,
        intervalOilCycles: null,
        currentOilBaseType: null,
      },
    );

    if (params.coolingType === 'LIQUID_COOLED') {
      templates.push({
        name: 'Air Radiator (Coolant)',
        category: 'PART',
        actionType: 'REPLACE',
        intervalKm: 12000,
        intervalMonths: 12,
        intervalOilCycles: null,
        currentOilBaseType: null,
      });
    }

    if (params.vehicleType === 'SPORT_MANUAL' || params.vehicleType === 'BEBEK') {
      templates.push(
        {
          name: 'Pelumasan Rantai',
          category: 'GENERAL',
          actionType: 'SERVICE',
          intervalKm: 500,
          intervalMonths: 1,
          intervalOilCycles: null,
          currentOilBaseType: null,
        },
        {
          name: 'Rantai & Gear Set',
          category: 'PART',
          actionType: 'REPLACE',
          intervalKm: 18000,
          intervalMonths: null,
          intervalOilCycles: null,
          currentOilBaseType: null,
        },
      );
    }

    if (params.vehicleType === 'MATIC') {
      templates.push(
        {
          name: 'Oli Gardan',
          category: 'PART',
          actionType: 'REPLACE',
          intervalKm: 6000,
          intervalMonths: 6,
          intervalOilCycles: null,
          currentOilBaseType: null,
        },
        {
          name: 'V-Belt & Roller',
          category: 'PART',
          actionType: 'REPLACE',
          intervalKm: 24000,
          intervalMonths: 24,
          intervalOilCycles: null,
          currentOilBaseType: null,
        },
      );
    }

    return templates.map((tpl) => ({
      id: params.idGenerator.generateUuidV7(),
      vehicleId: params.vehicleId,
      name: tpl.name,
      category: tpl.category,
      actionType: tpl.actionType,
      currentOilBaseType: tpl.currentOilBaseType,
      intervalKm: tpl.intervalKm,
      intervalMonths: tpl.intervalMonths,
      intervalOilCycles: tpl.intervalOilCycles,
      oilCyclesSinceLast: 0,
      isCustomIntervalLocked: false,
      warningKmOverride: null,
      warningDaysOverride: null,
      lastServiceOdo: null,
      lastServiceDate: null,
      nextDueOdo: null,
      nextDueDate: null,
      lastNotifiedStatus: null,
      lastNotifiedAt: null,
      isCustom: false,
      isActive: true,
      snoozedUntil: null,
      createdAt: params.now,
      updatedAt: params.now,
    }));
  }

  /**
   * Menghitung pembaruan item perawatan setelah servis/ganti oli dicatat.
   */
  applyServiceRecord(params: {
    item: MaintenanceItemRecord;
    effectiveOdo: number;
    servicedDate: string; // YYYY-MM-DD
    oilBaseType?: OilBaseType | null;
    updateIntervalToPreset?: boolean;
    now: Date;
  }): MaintenanceItemRecord {
    const { item, effectiveOdo, servicedDate, oilBaseType, updateIntervalToPreset, now } = params;

    let intervalKm = item.intervalKm;
    let intervalMonths = item.intervalMonths;
    let currentOilBaseType = item.currentOilBaseType;

    if (item.category === 'OIL' && oilBaseType) {
      currentOilBaseType = oilBaseType;
      const preset = OIL_PRESETS[oilBaseType];
      if (
        (updateIntervalToPreset ?? true) &&
        !item.isCustomIntervalLocked &&
        preset.intervalKm !== null &&
        preset.intervalMonths !== null
      ) {
        intervalKm = preset.intervalKm;
        intervalMonths = preset.intervalMonths;
      }
    }

    const nextDueOdo = intervalKm !== null ? effectiveOdo + intervalKm : null;
    const nextDueDate =
      intervalMonths !== null ? addMonthsToIsoDate(servicedDate, intervalMonths) : null;

    return {
      ...item,
      currentOilBaseType,
      intervalKm,
      intervalMonths,
      oilCyclesSinceLast: item.intervalOilCycles !== null ? 0 : item.oilCyclesSinceLast,
      lastServiceOdo: effectiveOdo,
      lastServiceDate: servicedDate,
      nextDueOdo,
      nextDueDate,
      lastNotifiedStatus: null,
      lastNotifiedAt: null,
      snoozedUntil: null,
      updatedAt: now,
    };
  }
}
