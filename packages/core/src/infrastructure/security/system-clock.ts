import type { IClock } from '../../domain/ports/security.port.js';

export class SystemClock implements IClock {
  now(): Date {
    return new Date();
  }
}
