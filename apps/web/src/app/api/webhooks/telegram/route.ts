import { timingSafeEqual } from 'node:crypto';
import { getContainer, type TelegramWebhookUpdate } from '@jejakodo/core';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isValidWebhookSecret(received: string | null, expected: string | undefined): boolean {
  if (!received || !expected) {
    return false;
  }

  const receivedBuf = Buffer.from(received, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (receivedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(receivedBuf, expectedBuf);
}

export async function POST(req: NextRequest) {
  const container = getContainer();
  const receivedSecret = req.headers.get('x-telegram-bot-api-secret-token');

  if (!isValidWebhookSecret(receivedSecret, container.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json(
      {
        error: {
          code: 'AUTH_UNAUTHORIZED',
          message: 'Webhook secret Telegram tidak valid.',
        },
      },
      { status: 401 },
    );
  }

  if (!container.telegramBotService.isConfigured()) {
    return NextResponse.json(
      {
        error: {
          code: 'AUTH_UNAUTHORIZED',
          message: 'TELEGRAM_BOT_TOKEN belum dikonfigurasi.',
        },
      },
      { status: 503 },
    );
  }

  let update: TelegramWebhookUpdate;
  try {
    update = (await req.json()) as TelegramWebhookUpdate;
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Payload webhook bukan JSON yang valid.',
        },
      },
      { status: 400 },
    );
  }

  if (!update || typeof update !== 'object' || typeof update.update_id !== 'number') {
    return NextResponse.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Payload webhook Telegram tidak memiliki update_id yang valid.',
        },
      },
      { status: 400 },
    );
  }

  // WAJIB di-await penuh sebelum mengembalikan 200 OK agar container Vercel tidak mati sebelum DB & API selesai.
  await container.telegramBotService.handleWebhookUpdate(update);

  return NextResponse.json({ ok: true }, { status: 200 });
}
