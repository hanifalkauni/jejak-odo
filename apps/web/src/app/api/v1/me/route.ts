import { getContainer } from '@jejakodo/core';
import { updateProfileSchema } from '@jejakodo/shared';
import { requireAuth } from '@/server/http/auth-guard';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    const profile = await container.profileUseCase.getMe(auth.userId);
    return jsonSuccess(profile, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const body = await parseJsonBody(request);
    const input = updateProfileSchema.parse(body);
    const updated = await container.profileUseCase.updateMe(auth.userId, input);
    return jsonSuccess(updated, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
