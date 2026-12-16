import { getContainer } from '@jejakodo/core';
import { NextResponse } from 'next/server';
import { requireAuth } from '@/server/http/auth-guard';
import { enforceRateLimit } from '@/server/http/rate-limit';
import { handleRouteError, jsonSuccess } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    const status = await container.profileUseCase.getTelegramStatus(auth.userId);
    return jsonSuccess(status, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const container = getContainer();
    const auth = await requireAuth(request, container);
    await enforceRateLimit(container, `mut:${auth.userId}`, 60, 60);

    await container.profileUseCase.unlinkTelegram(auth.userId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleRouteError(error);
  }
}
