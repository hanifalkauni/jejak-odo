import { getContainer } from '@jejakodo/core';
import { requireAuth } from '@/server/http/auth-guard';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `tg:link:${auth.userId}`, 5, 600);

    const tokenData = await container.profileUseCase.createTelegramLinkToken(auth.userId);
    return jsonSuccess(tokenData, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
