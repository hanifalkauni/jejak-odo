import { createHash, randomBytes, randomInt } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type {
  AccessTokenPayload,
  ICryptoService,
  ITokenService,
} from '../../domain/ports/security.port.js';

export class JwtTokenService implements ITokenService {
  private readonly secretKey: Uint8Array;
  private readonly ttlSeconds: number;

  constructor(secret: string, ttlSeconds: number) {
    this.secretKey = new TextEncoder().encode(secret);
    this.ttlSeconds = ttlSeconds;
  }

  async signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return new SignJWT({ email: payload.email })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.sub)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.secretKey);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
    try {
      const { payload } = await jwtVerify(token, this.secretKey, {
        algorithms: ['HS256'],
      });
      if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
        return null;
      }
      return { sub: payload.sub, email: payload.email };
    } catch {
      return null;
    }
  }
}

const SHORT_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export class NodeCryptoService implements ICryptoService {
  sha256Hex(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  generateRandomHex(byteLength = 32): string {
    return randomBytes(byteLength).toString('hex');
  }

  generateShortLinkCode(): string {
    let code = '';
    for (let i = 0; i < 6; i++) {
      const idx = randomInt(0, SHORT_CODE_ALPHABET.length);
      code += SHORT_CODE_ALPHABET[idx] ?? 'X';
    }
    return `JO-${code}`;
  }
}
