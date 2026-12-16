import type { FuelCalculationStatus } from '@jejakodo/shared';
import type { FuelLogRecord } from '../entities/fuel-log.entity.js';
import {
  CumulativePartialStrategy,
  FullToFullStrategy,
  MissedFillupStrategy,
  ReserveToReserveStrategy,
  type FuelCalculationContext,
  type IFuelCalculationStrategy,
} from '../strategies/fuel-calculation.strategy.js';

export interface FuelChainRecalculationOptions {
  readonly enableReserveStrategy: boolean;
  readonly anomalyMinKmpl: number;
  readonly anomalyMaxKmpl: number;
}

export interface RecalculatedFuelLogPatch {
  readonly calculationStatus: FuelCalculationStatus;
  readonly kmPerLiter: number | null;
  readonly costPerKm: number | null;
  readonly resolvedByLogId: string | null;
}

export interface FuelLogUpdateInstruction {
  readonly id: string;
  readonly patch: RecalculatedFuelLogPatch;
}

export interface FuelChainRecalculationResult {
  readonly orderedLogs: ReadonlyArray<FuelLogRecord>;
  readonly updates: ReadonlyArray<FuelLogUpdateInstruction>;
  readonly anomalyLogIds: ReadonlyArray<string>;
}

export class FuelChainRecalculator {
  private readonly strategies: ReadonlyArray<IFuelCalculationStrategy>;

  constructor(strategies?: ReadonlyArray<IFuelCalculationStrategy>) {
    this.strategies = strategies ?? [
      new MissedFillupStrategy(),
      new FullToFullStrategy(),
      new CumulativePartialStrategy(),
      new ReserveToReserveStrategy(),
    ];
  }

  /**
   * Tie-breaker resmi: logged_at ASC, effective_odometer ASC, created_at ASC
   */
  sortChronologically(logs: ReadonlyArray<FuelLogRecord>): FuelLogRecord[] {
    return [...logs].sort((a, b) => {
      const loggedDiff = a.loggedAt.getTime() - b.loggedAt.getTime();
      if (loggedDiff !== 0) return loggedDiff;

      const odoDiff = a.effectiveOdometer - b.effectiveOdometer;
      if (odoDiff !== 0) return odoDiff;

      return a.createdAt.getTime() - b.createdAt.getTime();
    });
  }

  recalculate(
    logs: ReadonlyArray<FuelLogRecord>,
    options: FuelChainRecalculationOptions,
  ): FuelChainRecalculationResult {
    const ordered = this.sortChronologically(logs);
    const patchMap = new Map<string, RecalculatedFuelLogPatch>();
    const anomalyLogIds: string[] = [];

    let lastFullAnchor: FuelLogRecord | null = null;
    let pendingPartials: FuelLogRecord[] = [];
    let lastReserveAnchor: FuelLogRecord | null = null;
    let reserveIntermediates: FuelLogRecord[] = [];

    for (const currentLog of ordered) {
      const context: FuelCalculationContext = {
        currentLog,
        lastFullAnchor,
        pendingPartials,
        lastReserveAnchor,
        reserveIntermediates,
        enableReserveStrategy: options.enableReserveStrategy,
        anomalyMinKmpl: options.anomalyMinKmpl,
        anomalyMaxKmpl: options.anomalyMaxKmpl,
      };

      const strategy = this.strategies.find((s) => s.supports(context));
      if (!strategy) {
        patchMap.set(currentLog.id, {
          calculationStatus: 'VOID_CHAIN',
          kmPerLiter: null,
          costPerKm: null,
          resolvedByLogId: null,
        });
        continue;
      }

      const output = strategy.calculate(context);

      for (const voidId of output.voidedPendingLogIds) {
        patchMap.set(voidId, {
          calculationStatus: 'VOID_CHAIN',
          kmPerLiter: null,
          costPerKm: null,
          resolvedByLogId: null,
        });
      }

      for (const resolvedId of output.resolvedPendingLogIds) {
        patchMap.set(resolvedId, {
          calculationStatus: 'ACCUMULATING',
          kmPerLiter: null,
          costPerKm: null,
          resolvedByLogId: currentLog.id,
        });
      }

      patchMap.set(currentLog.id, {
        calculationStatus: output.status,
        kmPerLiter: output.kmPerLiter,
        costPerKm: output.costPerKm,
        resolvedByLogId: null,
      });

      if (output.isAnomaly) {
        anomalyLogIds.push(currentLog.id);
      }

      lastFullAnchor = output.nextFullAnchor;
      if (output.clearPendingPartials) {
        pendingPartials = [];
      } else if (output.appendToPendingPartials) {
        pendingPartials.push(currentLog);
      }

      lastReserveAnchor = output.nextReserveAnchor;
      if (output.clearReserveIntermediates) {
        reserveIntermediates = [];
      } else if (output.appendToReserveIntermediates) {
        reserveIntermediates.push(currentLog);
      }
    }

    const updatedOrdered: FuelLogRecord[] = [];
    const updates: FuelLogUpdateInstruction[] = [];

    for (const original of ordered) {
      const nextPatch = patchMap.get(original.id);
      if (!nextPatch) {
        updatedOrdered.push(original);
        continue;
      }

      const changed =
        original.calculationStatus !== nextPatch.calculationStatus ||
        original.kmPerLiter !== nextPatch.kmPerLiter ||
        original.costPerKm !== nextPatch.costPerKm ||
        original.resolvedByLogId !== nextPatch.resolvedByLogId;

      if (changed) {
        updates.push({ id: original.id, patch: nextPatch });
      }

      updatedOrdered.push({
        ...original,
        calculationStatus: nextPatch.calculationStatus,
        kmPerLiter: nextPatch.kmPerLiter,
        costPerKm: nextPatch.costPerKm,
        resolvedByLogId: nextPatch.resolvedByLogId,
      });
    }

    return {
      orderedLogs: updatedOrdered,
      updates,
      anomalyLogIds,
    };
  }
}
