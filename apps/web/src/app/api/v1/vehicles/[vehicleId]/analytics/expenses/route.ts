import { getContainer } from '@jejakodo/core';
import { ERROR_CODES, expensesQuerySchema } from '@jejakodo/shared';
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
    const query = expensesQuerySchema.parse({
      months: url.searchParams.get('months') ?? undefined,
    });

    const result = await container.analyticsUseCase.getExpenses(
      auth.userId,
      validVehicleId,
      query.months,
    );
    return jsonSuccess(result, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
