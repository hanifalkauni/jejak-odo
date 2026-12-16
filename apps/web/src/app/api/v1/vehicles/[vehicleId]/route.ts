import { getContainer } from '@jejakodo/core';
import { AppError, ERROR_CODES, updateVehicleSchema } from '@jejakodo/shared';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/server/http/auth-guard';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess, parseJsonBody } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const uuidSchema = z.string().uuid();

function assertValidVehicleId(vehicleId: string): string {
  const parsed = uuidSchema.safeParse(vehicleId);
  if (!parsed.success) {
    throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
  }
  return parsed.data;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ vehicleId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    const { vehicleId } = await context.params;
    const validId = assertValidVehicleId(vehicleId);

    const vehicle = await container.vehicleUseCase.getVehicle(auth.userId, validId);
    return jsonSuccess(vehicle, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ vehicleId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const { vehicleId } = await context.params;
    const validId = assertValidVehicleId(vehicleId);
    const body = await parseJsonBody(request);
    const input = updateVehicleSchema.parse(body);

    const updated = await container.vehicleUseCase.updateVehicle(auth.userId, validId, input);
    return jsonSuccess(updated, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ vehicleId: string }> },
) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    const { vehicleId } = await context.params;
    const validId = assertValidVehicleId(vehicleId);

    await container.vehicleUseCase.deleteVehicle(auth.userId, validId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleRouteError(error);
  }
}
