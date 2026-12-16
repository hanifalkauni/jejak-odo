import { getContainer } from '@jejakodo/core';
import { ERROR_CODES, updateMaintenanceItemSchema } from '@jejakodo/shared';
import { requireAuth } from '@/server/http/auth-guard';
import { parseUuidParam } from '@/server/http/params';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ vehicleId: string; itemId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const { vehicleId, itemId } = await context.params;
    const validVehicleId = parseUuidParam(
      vehicleId,
      ERROR_CODES.VEHICLE_NOT_FOUND,
      'Motor tidak ditemukan.',
    );
    const validItemId = parseUuidParam(
      itemId,
      ERROR_CODES.RESOURCE_NOT_FOUND,
      'Komponen tidak ditemukan.',
    );

    const body = await parseJsonBody(request);
    const input = updateMaintenanceItemSchema.parse(body);

    const updated = await container.maintenanceUseCase.updateMaintenanceItem(
      auth.userId,
      validVehicleId,
      validItemId,
      input,
    );
    return jsonSuccess(updated, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
