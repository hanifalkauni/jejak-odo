import { getContainer } from '@jejakodo/core';
import { createFuelLogSchema, ERROR_CODES, fuelLogQuerySchema } from '@jejakodo/shared';
import { requireAuth } from '@/server/http/auth-guard';
import { parseUuidParam } from '@/server/http/params';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ vehicleId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    const { vehicleId } = await context.params;
    const validVehicleId = parseUuidParam(
      vehicleId,
      ERROR_CODES.VEHICLE_NOT_FOUND,
      'Motor tidak ditemukan.',
    );

    const url = new URL(request.url);
    const query = fuelLogQuerySchema.parse({
      page: url.searchParams.get('page') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
    });

    const result = await container.fuelLogUseCase.listFuelLogs(auth.userId, validVehicleId, query);
    return jsonSuccess(result.items, 200, result.meta);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ vehicleId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const { vehicleId } = await context.params;
    const validVehicleId = parseUuidParam(
      vehicleId,
      ERROR_CODES.VEHICLE_NOT_FOUND,
      'Motor tidak ditemukan.',
    );

    const body = await parseJsonBody(request);
    const input = createFuelLogSchema.parse(body);

    const result = await container.fuelLogUseCase.recordFuelLog(
      auth.userId,
      validVehicleId,
      input,
      'WEB',
    );
    return jsonSuccess(result, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
