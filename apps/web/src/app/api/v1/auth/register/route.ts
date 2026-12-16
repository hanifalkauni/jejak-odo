import { getContainer } from '@jejakodo/core';
import { registerSchema } from '@jejakodo/shared';
import { enforceRateLimit, getClientIp } from '@/server/http/rate-limit';
import {
  handleRouteError,
  jsonSuccess,
  parseJsonBody,
  setRefreshCookie,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const container = getContainer();
    const ip = getClientIp(request);
    await enforceRateLimit(container, `auth:register:${ip}`, 10, 60);

    const body = await parseJsonBody(request);
    const input = registerSchema.parse(body);
    const result = await container.authUseCase.register(
      input,
      request.headers.get('user-agent'),
    );

    const response = jsonSuccess(
      {
        accessToken: result.accessToken,
        user: result.user,
      },
      201,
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
