import type {
  CleanupSummary,
  ICleanupRepository,
} from '../../domain/ports/repositories.port.js';
import type { IClock } from '../../domain/ports/security.port.js';

const SEVEN_DAYS_MS = 7 * 86_400_000;

export interface CleanupUseCaseDeps {
  readonly cleanupRepo: ICleanupRepository;
  readonly clock: IClock;
}

export class CleanupUseCase {
  constructor(private readonly deps: CleanupUseCaseDeps) {}

  async run(): Promise<CleanupSummary> {
    const now = this.deps.clock.now();
    const sevenDaysAgo = new Date(now.getTime() - SEVEN_DAYS_MS);

    return this.deps.cleanupRepo.purgeExpired({
      now,
      usedTokenCutoff: sevenDaysAgo,
      processedUpdateCutoff: sevenDaysAgo,
      refreshTokenCutoff: sevenDaysAgo,
    });
  }
}
