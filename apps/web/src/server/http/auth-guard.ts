import type { AppContainer } from '@jejakodo/core';
import { AppError, ERROR_CODES } from '@jejakodo/shared';

export interface AuthenticatedContext {
  readonly userId: string;
  readonly email: string;
}

export async function requireAuth(
  request: Request,
  container: AppContainer,
): Promise<AuthenticatedContext> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(
      ERROR_CODES.AUTH_UNAUTHORIZED,
      401,
      'Header Authorization Bearer token wajib disertakan.',
    );
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Token tidak boleh kosong.');
  }

  const payload = await container.tokenService.verifyAccessToken(token);
  if (!payload) {
    throw new AppError(
      ERROR_CODES.AUTH_UNAUTHORIZED,
      401,
      'Access token tidak valid atau telah kedaluwarsa.',
    );
  }

  return {
    userId: payload.sub,
    email: payload.email,
  };
}
