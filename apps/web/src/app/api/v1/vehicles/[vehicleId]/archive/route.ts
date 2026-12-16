import { getContainer } from '@jejakodo/core';
import { AppError, archiveVehicleSchema, ERROR_CODES } from '@jejakodo/shared';
import { z } from 'zod';
import { requireAuth } from '@/server/http/auth-guard';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ vehicleId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const { vehicleId } = await context.params;
    const parsed = uuidSchema.safeParse(vehicleId);
    if (!parsed.success) {
      throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
    }

    const body = await parseJsonBody(request);
    const input = archiveVehicleSchema.parse(body);

    const updated = await container.vehicleUseCase.archiveVehicle(
      auth.userId,
      parsed.data,
      input.archived,
    );
    return jsonSuccess(updated, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
