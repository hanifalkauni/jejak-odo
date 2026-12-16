import { getContainer } from '@jejakodo/core';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const container = getContainer();
    await container.checkDatabaseHealth();
    return NextResponse.json(
      {
        data: {
          status: 'ok',
          db: 'connected',
          version: '1.3.0',
        },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error('Health check failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json(
      {
        data: {
          status: 'degraded',
          db: 'disconnected',
          version: '1.3.0',
        },
      },
      { status: 503 },
    );
  }
}
