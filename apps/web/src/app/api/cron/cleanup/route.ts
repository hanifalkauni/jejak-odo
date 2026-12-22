import { getContainer } from '@jejakodo/core';
import { assertCronAuthorized } from '@/server/http/cron-guard';
import { handleRouteError, jsonSuccess } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runCleanup(request: Request) {
  try {
    const container = getContainer();
    assertCronAuthorized(request, container);
    const result = await container.cleanupUseCase.run();
    return jsonSuccess(result, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: Request) {
  return runCleanup(request);
}

export async function POST(request: Request) {
  return runCleanup(request);
}
