import { getContainer } from '@jejakodo/core';
import { createMaintenanceLogSchema, ERROR_CODES } from '@jejakodo/shared';
import { z } from 'zod';
import { requireAuth } from '@/server/http/auth-guard';
import { parseUuidParam } from '@/server/http/params';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  maintenanceItemId: z.string().uuid().optional(),
});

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
    const query = querySchema.parse({
      page: url.searchParams.get('page') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
      maintenanceItemId: url.searchParams.get('maintenanceItemId') ?? undefined,
    });

    const result = await container.maintenanceUseCase.listMaintenanceLogs(
      auth.userId,
      validVehicleId,
      query,
    );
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
    const input = createMaintenanceLogSchema.parse(body);

    const result = await container.maintenanceUseCase.recordMaintenanceLog(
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
