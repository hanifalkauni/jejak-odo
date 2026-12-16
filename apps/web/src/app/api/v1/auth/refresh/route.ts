import { getContainer } from '@jejakodo/core';
import { NextRequest } from 'next/server';
import {
  handleRouteError,
  jsonSuccess,
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const container = getContainer();
    const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
    const result = await container.authUseCase.refresh(
      refreshToken,
      request.headers.get('user-agent'),
    );

    const response = jsonSuccess(
      {
        accessToken: result.accessToken,
      },
      200,
    );
    setRefreshCookie(
      response,
      result.refreshTokenRaw,
      result.refreshTokenExpiresAt,
      container.env.COOKIE_SECURE,
    );
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
