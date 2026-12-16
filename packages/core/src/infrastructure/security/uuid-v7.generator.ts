import { randomBytes } from 'node:crypto';
import type { IIdGenerator } from '../../domain/ports/security.port.js';

export class UuidV7Generator implements IIdGenerator {
  generateUuidV7(): string {
    const bytes = randomBytes(16);
    const ms = BigInt(Date.now());

    // 48-bit big-endian timestamp
    bytes[0] = Number((ms >> 40n) & 0xffn);
    bytes[1] = Number((ms >> 32n) & 0xffn);
    bytes[2] = Number((ms >> 24n) & 0xffn);
    bytes[3] = Number((ms >> 16n) & 0xffn);
    bytes[4] = Number((ms >> 8n) & 0xffn);
    bytes[5] = Number(ms & 0xffn);

    // Version 7 (0111)
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
    // Variant RFC 4122 (10xx)
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

    const hex = bytes.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
}
