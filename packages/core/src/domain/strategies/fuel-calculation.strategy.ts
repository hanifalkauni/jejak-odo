import type { FuelCalculationStatus } from '@jejakodo/shared';
import type { FuelLogRecord } from '../entities/fuel-log.entity.js';

export interface FuelCalculationContext {
  readonly currentLog: FuelLogRecord;
  readonly lastFullAnchor: FuelLogRecord | null;
  readonly pendingPartials: ReadonlyArray<FuelLogRecord>;
  readonly lastReserveAnchor: FuelLogRecord | null;
  readonly reserveIntermediates: ReadonlyArray<FuelLogRecord>;
  readonly enableReserveStrategy: boolean;
  readonly anomalyMinKmpl: number;
  readonly anomalyMaxKmpl: number;
}

export interface FuelCalculationOutput {
  readonly status: FuelCalculationStatus;
  readonly kmPerLiter: number | null;
  readonly costPerKm: number | null;
  readonly resolvedPendingLogIds: ReadonlyArray<string>;
  readonly voidedPendingLogIds: ReadonlyArray<string>;
  readonly nextFullAnchor: FuelLogRecord | null;
  readonly clearPendingPartials: boolean;
  readonly appendToPendingPartials: boolean;
  readonly nextReserveAnchor: FuelLogRecord | null;
  readonly clearReserveIntermediates: boolean;
  readonly appendToReserveIntermediates: boolean;
  readonly isAnomaly: boolean;
}

export interface IFuelCalculationStrategy {
  readonly name: string;
  supports(context: FuelCalculationContext): boolean;
  calculate(context: FuelCalculationContext): FuelCalculationOutput;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sumLiters(logs: ReadonlyArray<FuelLogRecord>): number {
  const total = logs.reduce((acc, log) => acc + log.liters, 0);
  return round2(total);
}

export function computeCostPerKmIfComplete(
  logs: ReadonlyArray<FuelLogRecord>,
  distance: number,
): number | null {
  if (distance <= 0 || logs.length === 0) {
    return null;
  }
  let totalCost = 0;
  for (const log of logs) {
    if (log.totalCost === null || log.totalCost === undefined) {
      return null;
    }
    totalCost += log.totalCost;
  }
  return Math.round(totalCost / distance);
}

export function isConsumptionAnomaly(
  kmPerLiter: number | null,
  minKmpl: number,
  maxKmpl: number,
): boolean {
  if (kmPerLiter === null) {
    return false;
  }
  return kmPerLiter < minKmpl || kmPerLiter > maxKmpl;
}

export class MissedFillupStrategy implements IFuelCalculationStrategy {
  readonly name = 'MissedFillupStrategy';

  supports(context: FuelCalculationContext): boolean {
    return context.currentLog.missedPrevious;
  }

  calculate(context: FuelCalculationContext): FuelCalculationOutput {
    const { currentLog, pendingPartials, reserveIntermediates, enableReserveStrategy } = context;
    const voidedIds = [
      ...pendingPartials.map((l) => l.id),
      ...reserveIntermediates.map((l) => l.id),
    ];

    if (currentLog.isFull) {
      return {
        status: 'BASELINE',
        kmPerLiter: null,
        costPerKm: null,
        resolvedPendingLogIds: [],
        voidedPendingLogIds: voidedIds,
        nextFullAnchor: currentLog,
        clearPendingPartials: true,
        appendToPendingPartials: false,
        nextReserveAnchor: null,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: false,
      };
    }

    if (enableReserveStrategy && currentLog.isReserveMarker) {
      return {
        status: 'BASELINE',
        kmPerLiter: null,
        costPerKm: null,
        resolvedPendingLogIds: [],
        voidedPendingLogIds: voidedIds,
        nextFullAnchor: null,
        clearPendingPartials: true,
        appendToPendingPartials: false,
        nextReserveAnchor: currentLog,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: false,
      };
    }

    return {
      status: 'VOID_CHAIN',
      kmPerLiter: null,
      costPerKm: null,
      resolvedPendingLogIds: [],
      voidedPendingLogIds: voidedIds,
      nextFullAnchor: null,
      clearPendingPartials: true,
      appendToPendingPartials: false,
      nextReserveAnchor: null,
      clearReserveIntermediates: true,
      appendToReserveIntermediates: false,
      isAnomaly: false,
    };
  }
}

export class FullToFullStrategy implements IFuelCalculationStrategy {
  readonly name = 'FullToFullStrategy';

  supports(context: FuelCalculationContext): boolean {
    return (
      !context.currentLog.missedPrevious &&
      context.currentLog.isFull &&
      context.lastFullAnchor !== null &&
      context.pendingPartials.length === 0
    );
  }

  calculate(context: FuelCalculationContext): FuelCalculationOutput {
    const {
      currentLog,
      lastFullAnchor,
      reserveIntermediates,
      anomalyMinKmpl,
      anomalyMaxKmpl,
    } = context;
    const voidedReserveIds = reserveIntermediates.map((l) => l.id);

    if (!lastFullAnchor) {
      return {
        status: 'BASELINE',
        kmPerLiter: null,
        costPerKm: null,
        resolvedPendingLogIds: [],
        voidedPendingLogIds: voidedReserveIds,
        nextFullAnchor: currentLog,
        clearPendingPartials: true,
        appendToPendingPartials: false,
        nextReserveAnchor: null,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: false,
      };
    }

    const distance = currentLog.effectiveOdometer - lastFullAnchor.effectiveOdometer;
    if (distance <= 0 || currentLog.liters <= 0) {
      return {
        status: 'BASELINE',
        kmPerLiter: null,
        costPerKm: null,
        resolvedPendingLogIds: [],
        voidedPendingLogIds: voidedReserveIds,
        nextFullAnchor: currentLog,
        clearPendingPartials: true,
        appendToPendingPartials: false,
        nextReserveAnchor: null,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: false,
      };
    }

    const kmPerLiter = round2(distance / currentLog.liters);
    const costPerKm = computeCostPerKmIfComplete([currentLog], distance);

    return {
      status: 'CALCULATED',
      kmPerLiter,
      costPerKm,
      resolvedPendingLogIds: [],
      voidedPendingLogIds: voidedReserveIds,
      nextFullAnchor: currentLog,
      clearPendingPartials: true,
      appendToPendingPartials: false,
      nextReserveAnchor: null,
      clearReserveIntermediates: true,
      appendToReserveIntermediates: false,
      isAnomaly: isConsumptionAnomaly(kmPerLiter, anomalyMinKmpl, anomalyMaxKmpl),
    };
  }
}

export class CumulativePartialStrategy implements IFuelCalculationStrategy {
  readonly name = 'CumulativePartialStrategy';

  supports(context: FuelCalculationContext): boolean {
    return (
      !context.currentLog.missedPrevious &&
      (context.currentLog.isFull || context.lastFullAnchor !== null)
    );
  }

  calculate(context: FuelCalculationContext): FuelCalculationOutput {
    const {
      currentLog,
      lastFullAnchor,
      pendingPartials,
      reserveIntermediates,
      anomalyMinKmpl,
      anomalyMaxKmpl,
    } = context;
    const voidedReserveIds = reserveIntermediates.map((l) => l.id);

    if (!currentLog.isFull && lastFullAnchor !== null) {
      return {
        status: 'ACCUMULATING',
        kmPerLiter: null,
        costPerKm: null,
        resolvedPendingLogIds: [],
        voidedPendingLogIds: [],
        nextFullAnchor: lastFullAnchor,
        clearPendingPartials: false,
        appendToPendingPartials: true,
        nextReserveAnchor: null,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: false,
      };
    }

    if (lastFullAnchor === null) {
      return {
        status: 'BASELINE',
        kmPerLiter: null,
        costPerKm: null,
        resolvedPendingLogIds: [],
        voidedPendingLogIds: [
          ...pendingPartials.map((l) => l.id),
          ...voidedReserveIds,
        ],
        nextFullAnchor: currentLog,
        clearPendingPartials: true,
        appendToPendingPartials: false,
        nextReserveAnchor: null,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: false,
      };
    }

    const distance = currentLog.effectiveOdometer - lastFullAnchor.effectiveOdometer;
    const totalLiters = round2(sumLiters(pendingPartials) + currentLog.liters);

    if (distance <= 0 || totalLiters <= 0) {
      return {
        status: 'BASELINE',
        kmPerLiter: null,
        costPerKm: null,
        resolvedPendingLogIds: [],
        voidedPendingLogIds: [
          ...pendingPartials.map((l) => l.id),
          ...voidedReserveIds,
        ],
        nextFullAnchor: currentLog,
        clearPendingPartials: true,
        appendToPendingPartials: false,
        nextReserveAnchor: null,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: false,
      };
    }

    const kmPerLiter = round2(distance / totalLiters);
    const segmentLogs = [...pendingPartials, currentLog];
    const costPerKm = computeCostPerKmIfComplete(segmentLogs, distance);

    return {
      status: 'CALCULATED',
      kmPerLiter,
      costPerKm,
      resolvedPendingLogIds: pendingPartials.map((l) => l.id),
      voidedPendingLogIds: voidedReserveIds,
      nextFullAnchor: currentLog,
      clearPendingPartials: true,
      appendToPendingPartials: false,
      nextReserveAnchor: null,
      clearReserveIntermediates: true,
      appendToReserveIntermediates: false,
      isAnomaly: isConsumptionAnomaly(kmPerLiter, anomalyMinKmpl, anomalyMaxKmpl),
    };
  }
}

export class ReserveToReserveStrategy implements IFuelCalculationStrategy {
  readonly name = 'ReserveToReserveStrategy';

  supports(context: FuelCalculationContext): boolean {
    return (
      !context.currentLog.missedPrevious &&
      !context.currentLog.isFull &&
      context.lastFullAnchor === null &&
      context.enableReserveStrategy &&
      (context.currentLog.isReserveMarker || context.lastReserveAnchor !== null)
    );
  }

  calculate(context: FuelCalculationContext): FuelCalculationOutput {
    const {
      currentLog,
      lastReserveAnchor,
      reserveIntermediates,
      anomalyMinKmpl,
      anomalyMaxKmpl,
    } = context;

    if (currentLog.isReserveMarker) {
      if (lastReserveAnchor === null) {
        return {
          status: 'BASELINE',
          kmPerLiter: null,
          costPerKm: null,
          resolvedPendingLogIds: [],
          voidedPendingLogIds: [],
          nextFullAnchor: null,
          clearPendingPartials: false,
          appendToPendingPartials: false,
          nextReserveAnchor: currentLog,
          clearReserveIntermediates: true,
          appendToReserveIntermediates: false,
          isAnomaly: false,
        };
      }

      const distance = currentLog.effectiveOdometer - lastReserveAnchor.effectiveOdometer;
      const consumedLiters = round2(lastReserveAnchor.liters + sumLiters(reserveIntermediates));

      if (distance <= 0 || consumedLiters <= 0) {
        return {
          status: 'BASELINE',
          kmPerLiter: null,
          costPerKm: null,
          resolvedPendingLogIds: [],
          voidedPendingLogIds: reserveIntermediates.map((l) => l.id),
          nextFullAnchor: null,
          clearPendingPartials: false,
          appendToPendingPartials: false,
          nextReserveAnchor: currentLog,
          clearReserveIntermediates: true,
          appendToReserveIntermediates: false,
          isAnomaly: false,
        };
      }

      const kmPerLiter = round2(distance / consumedLiters);
      const segmentLogs = [lastReserveAnchor, ...reserveIntermediates];
      const costPerKm = computeCostPerKmIfComplete(segmentLogs, distance);

      return {
        status: 'ESTIMATED',
        kmPerLiter,
        costPerKm,
        resolvedPendingLogIds: reserveIntermediates.map((l) => l.id),
        voidedPendingLogIds: [],
        nextFullAnchor: null,
        clearPendingPartials: false,
        appendToPendingPartials: false,
        nextReserveAnchor: currentLog,
        clearReserveIntermediates: true,
        appendToReserveIntermediates: false,
        isAnomaly: isConsumptionAnomaly(kmPerLiter, anomalyMinKmpl, anomalyMaxKmpl),
      };
    }

    return {
      status: 'ACCUMULATING',
      kmPerLiter: null,
      costPerKm: null,
      resolvedPendingLogIds: [],
      voidedPendingLogIds: [],
      nextFullAnchor: null,
      clearPendingPartials: false,
      appendToPendingPartials: false,
      nextReserveAnchor: lastReserveAnchor,
      clearReserveIntermediates: false,
      appendToReserveIntermediates: true,
      isAnomaly: false,
    };
  }
}
