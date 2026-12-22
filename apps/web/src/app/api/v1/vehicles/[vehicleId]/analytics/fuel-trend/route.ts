import { getContainer } from '@jejakodo/core';
import { ERROR_CODES, fuelTrendQuerySchema } from '@jejakodo/shared';
import { requireAuth } from '@/server/http/auth-guard';
import { parseUuidParam } from '@/server/http/params';
import { handleRouteError, jsonSuccess } from '@/server/http/response';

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
    const query = fuelTrendQuerySchema.parse({
      range: url.searchParams.get('range') ?? undefined,
    });

    const result = await container.analyticsUseCase.getFuelTrend(
      auth.userId,
      validVehicleId,
      query.range,
    );
    return jsonSuccess(result, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
