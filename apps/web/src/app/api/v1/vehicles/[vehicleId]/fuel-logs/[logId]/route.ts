import { getContainer } from '@jejakodo/core';
import { ERROR_CODES, updateFuelLogSchema } from '@jejakodo/shared';
import { requireAuth } from '@/server/http/auth-guard';
import { parseUuidParam } from '@/server/http/params';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ vehicleId: string; logId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const { vehicleId, logId } = await context.params;
    const validVehicleId = parseUuidParam(
      vehicleId,
      ERROR_CODES.VEHICLE_NOT_FOUND,
      'Motor tidak ditemukan.',
    );
    const validLogId = parseUuidParam(logId, ERROR_CODES.RESOURCE_NOT_FOUND, 'Log BBM tidak ditemukan.');

    const body = await parseJsonBody(request);
    const input = updateFuelLogSchema.parse(body);

    const result = await container.fuelLogUseCase.updateFuelLog(
      auth.userId,
      validVehicleId,
      validLogId,
      input,
    );
    return jsonSuccess(result, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ vehicleId: string; logId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const { vehicleId, logId } = await context.params;
    const validVehicleId = parseUuidParam(
      vehicleId,
      ERROR_CODES.VEHICLE_NOT_FOUND,
      'Motor tidak ditemukan.',
    );
    const validLogId = parseUuidParam(logId, ERROR_CODES.RESOURCE_NOT_FOUND, 'Log BBM tidak ditemukan.');

    const result = await container.fuelLogUseCase.deleteFuelLog(
      auth.userId,
      validVehicleId,
      validLogId,
    );
    return jsonSuccess(result, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
