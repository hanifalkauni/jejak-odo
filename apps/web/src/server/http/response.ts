import {
  AppError,
  ERROR_CODES,
  type ApiErrorResponse,
  type ApiPaginationMeta,
  type ApiSuccessResponse,
} from '@jejakodo/shared';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export const REFRESH_COOKIE_NAME = 'jejakodo_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export function jsonSuccess<T>(
  data: T,
  status = 200,
  meta?: ApiPaginationMeta,
): NextResponse<ApiSuccessResponse<T>> {
  const body: ApiSuccessResponse<T> = meta ? { data, meta } : { data };
  return NextResponse.json(body, { status });
}

export function setRefreshCookie(
  response: NextResponse,
  token: string,
  expiresAt: Date,
  secure: boolean,
): void {
  response.cookies.set(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  });
}

export function clearRefreshCookie(response: NextResponse, secure: boolean): void {
  response.cookies.set(REFRESH_COOKIE_NAME, '', {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: REFRESH_COOKIE_PATH,
    maxAge: 0,
  });
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      'Request body harus berupa JSON yang valid.',
    );
  }
}

export function handleRouteError(error: unknown): NextResponse<ApiErrorResponse> {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Data input tidak valid.',
          details: { fieldErrors: error.flatten().fieldErrors },
        },
      },
      { status: 400 },
    );
  }

  const safeErrorName = error instanceof Error ? error.name : 'UnknownError';
  console.error('Unhandled API error:', { name: safeErrorName });
  return NextResponse.json(
    {
      error: {
        code: ERROR_CODES.INTERNAL_ERROR,
        message: 'Terjadi kesalahan internal pada server.',
      },
    },
    { status: 500 },
  );
}
