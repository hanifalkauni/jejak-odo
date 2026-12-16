import { getContainer } from '@jejakodo/core';
import { NextRequest, NextResponse } from 'next/server';
import {
  clearRefreshCookie,
  handleRouteError,
  REFRESH_COOKIE_NAME,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const container = getContainer();
    const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
    await container.authUseCase.logout(refreshToken);

    const response = new NextResponse(null, { status: 204 });
    clearRefreshCookie(response, container.env.COOKIE_SECURE);
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
