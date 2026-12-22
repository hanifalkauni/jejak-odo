import { getContainer } from '@jejakodo/core';
import { createOdometerResetSchema, ERROR_CODES } from '@jejakodo/shared';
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

    const resets = await container.odometerResetUseCase.listResets(auth.userId, validVehicleId);
    return jsonSuccess(resets, 200);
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
    const input = createOdometerResetSchema.parse(body);

    const result = await container.odometerResetUseCase.recordReset(
      auth.userId,
      validVehicleId,
      input,
    );
    return jsonSuccess(result, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
