export interface AccessTokenPayload {
  readonly sub: string;
  readonly email: string;
}

export interface IPasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface ITokenService {
  signAccessToken(payload: AccessTokenPayload): Promise<string>;
  verifyAccessToken(token: string): Promise<AccessTokenPayload | null>;
}

export interface ICryptoService {
  sha256Hex(value: string): string;
  generateRandomHex(byteLength?: number): string;
  generateShortLinkCode(): string;
}

export interface IIdGenerator {
  generateUuidV7(): string;
}

export interface IClock {
  now(): Date;
}
