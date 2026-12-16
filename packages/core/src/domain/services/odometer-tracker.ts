import { AppError, ERROR_CODES } from '@jejakodo/shared';
import type { OdometerResetRecord } from '../entities/vehicle.entity.js';

export interface MonotonicValidationInput {
  readonly effectiveOdometer: number;
  readonly previousEffectiveOdo: number | null;
  readonly nextEffectiveOdo: number | null;
}

export interface SyncedOdometerResult {
  readonly effectiveCurrentOdo: number;
  readonly displayCurrentOdo: number;
}

export class OdometerTracker {
  /**
   * Menghitung effective_odometer untuk suatu log pada timestamp tertentu
   * dengan menjumlahkan offset_added dari seluruh odometer_resets hingga timestamp log.
   */
  computeEffectiveOdometer(
    displayOdometer: number,
    logTimestamp: Date,
    resets: ReadonlyArray<OdometerResetRecord>,
  ): number {
    const logTime = logTimestamp.getTime();
    let offset = 0;
    for (const reset of resets) {
      if (reset.resetAt.getTime() <= logTime) {
        offset += reset.offsetAdded;
      }
    }
    return displayOdometer + offset;
  }

  /**
   * Memastikan effective_odometer tidak mundur terhadap log sebelum dan tidak melampaui log sesudahnya.
   */
  validateMonotonic(input: MonotonicValidationInput): void {
    const { effectiveOdometer, previousEffectiveOdo, nextEffectiveOdo } = input;

    if (previousEffectiveOdo !== null && effectiveOdometer < previousEffectiveOdo) {
      throw new AppError(
        ERROR_CODES.ODOMETER_MONOTONIC_VIOLATION,
        422,
        `Odometer efektif (${effectiveOdometer} km) tidak boleh lebih kecil dari log sebelumnya (${previousEffectiveOdo} km).`,
        {
          effectiveOdometer,
          previousEffectiveOdometer: previousEffectiveOdo,
        },
      );
    }

    if (nextEffectiveOdo !== null && effectiveOdometer > nextEffectiveOdo) {
      throw new AppError(
        ERROR_CODES.ODOMETER_MONOTONIC_VIOLATION,
        422,
        `Odometer efektif (${effectiveOdometer} km) tidak boleh lebih besar dari log sesudahnya (${nextEffectiveOdo} km).`,
        {
          effectiveOdometer,
          nextEffectiveOdometer: nextEffectiveOdo,
        },
      );
    }
  }

  /**
   * Menghitung odometer efektif maksimum dari semua sumber serta mengonversinya ke odometer tampilan spidometer.
   */
  computeSyncedCurrentOdometer(params: {
    initialOdometer: number;
    odometerOffset: number;
    maxFuelEffectiveOdo: number | null;
    maxMaintEffectiveOdo: number | null;
    maxResetEffectiveOdo: number | null;
  }): SyncedOdometerResult {
    const effectiveCurrentOdo = Math.max(
      params.initialOdometer,
      params.maxFuelEffectiveOdo ?? 0,
      params.maxMaintEffectiveOdo ?? 0,
      params.maxResetEffectiveOdo ?? 0,
    );
    const displayCurrentOdo = Math.max(0, effectiveCurrentOdo - params.odometerOffset);
    return { effectiveCurrentOdo, displayCurrentOdo };
  }

  /**
   * Menghitung offset_added saat penggantian spidometer (odometer reset).
   */
  computeResetOffset(
    currentDisplayOdo: number,
    previousOdometer: number,
    newOdometer: number,
  ): number {
    if (previousOdometer < currentDisplayOdo) {
      throw new AppError(
        ERROR_CODES.ODOMETER_MONOTONIC_VIOLATION,
        422,
        `Odometer akhir spidometer lama (${previousOdometer} km) tidak boleh lebih kecil dari odometer saat ini (${currentDisplayOdo} km).`,
        { currentDisplayOdo, previousOdometer },
      );
    }
    if (newOdometer < 0) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        'Odometer awal spidometer baru tidak boleh negatif.',
      );
    }
    return Math.max(0, previousOdometer - newOdometer);
  }
}
