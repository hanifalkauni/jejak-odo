import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from '../../bootstrap/env.js';

const rootEnvPath = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
} else if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

type WebhookAction = 'set' | 'info' | 'delete';

function resolveAction(arg: string | undefined): WebhookAction {
  if (!arg || arg === 'set') return 'set';
  if (arg === 'info') return 'info';
  if (arg === 'delete') return 'delete';
  throw new Error(`Subperintah tidak dikenal: "${arg}". Gunakan: set | info | delete.`);
}

async function callTelegramApi(
  botToken: string,
  method: string,
  body?: Record<string, unknown>,
): Promise<unknown> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = (await response.json()) as { ok?: boolean; description?: string; result?: unknown };
  if (!response.ok || !data.ok) {
    throw new Error(
      `Telegram API ${method} gagal (HTTP ${response.status}): ${data.description ?? 'Unknown error'}`,
    );
  }
  return data.result;
}

async function main(): Promise<void> {
  const action = resolveAction(process.argv[2]);
  const env = parseEnv();

  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    throw new Error('TELEGRAM_BOT_TOKEN wajib diisi sebelum menjalankan perintah webhook.');
  }

  if (action === 'info') {
    const info = (await callTelegramApi(botToken, 'getWebhookInfo')) as Record<string, unknown>;
    console.log(
      JSON.stringify(
        {
          url: info.url ?? '',
          has_custom_certificate: info.has_custom_certificate ?? false,
          pending_update_count: info.pending_update_count ?? 0,
          max_connections: info.max_connections ?? null,
          allowed_updates: info.allowed_updates ?? [],
          last_error_date: info.last_error_date ?? null,
          last_error_message: info.last_error_message ?? null,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (action === 'delete') {
    const result = await callTelegramApi(botToken, 'deleteWebhook', {
      drop_pending_updates: false,
    });
    console.log(JSON.stringify({ deleted: result, drop_pending_updates: false }, null, 2));
    return;
  }

  const baseUrl = env.APP_PUBLIC_URL.replace(/\/+$/, '');
  if (!baseUrl.startsWith('https://')) {
    throw new Error(
      `APP_PUBLIC_URL harus menggunakan HTTPS untuk Telegram Webhook (saat ini: ${baseUrl}).`,
    );
  }

  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET wajib diisi minimal 32 karakter.');
  }

  const webhookUrl = `${baseUrl}/api/webhooks/telegram`;
  const result = await callTelegramApi(botToken, 'setWebhook', {
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: false,
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        result,
        webhook_url: webhookUrl,
        allowed_updates: ['message', 'callback_query'],
        secret_configured: true,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('[JejakOdo Webhook CLI]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
