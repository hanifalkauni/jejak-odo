import { getContainer } from '@jejakodo/core';
import { createVehicleSchema } from '@jejakodo/shared';
import { requireAuth } from '@/server/http/auth-guard';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get('includeArchived') === 'true';

    const vehicles = await container.vehicleUseCase.listVehicles(auth.userId, includeArchived);
    return jsonSuccess(vehicles, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const body = await parseJsonBody(request);
    const input = createVehicleSchema.parse(body);
    const result = await container.vehicleUseCase.createVehicle(auth.userId, input);
    return jsonSuccess(result, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
