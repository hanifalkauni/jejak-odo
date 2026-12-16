import { hash, verify } from '@node-rs/argon2';
import type { IPasswordHasher } from '../../domain/ports/security.port.js';

// Algorithm.Argon2id = 2 di @node-rs/argon2 (hindari const enum di isolatedModules)
const ARGON2ID_ALGORITHM = 2;

export class Argon2idHasher implements IPasswordHasher {
  async hash(password: string): Promise<string> {
    return hash(password, {
      algorithm: ARGON2ID_ALGORITHM,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verify(password: string, passwordHash: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }
}
