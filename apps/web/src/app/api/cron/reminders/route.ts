import { getContainer } from '@jejakodo/core';
import { assertCronAuthorized } from '@/server/http/cron-guard';
import { handleRouteError, jsonSuccess } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runReminders(request: Request) {
  try {
    const container = getContainer();
    assertCronAuthorized(request, container);
    const result = await container.proactiveReminderUseCase.run();
    return jsonSuccess(result, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: Request) {
  return runReminders(request);
}

export async function POST(request: Request) {
  return runReminders(request);
}
