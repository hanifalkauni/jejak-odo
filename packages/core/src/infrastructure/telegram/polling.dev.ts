import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildContainer } from '../../bootstrap/container.js';

const rootEnvPath = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
} else if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function main(): Promise<void> {
  const container = buildContainer();

  if (container.env.TELEGRAM_MODE !== 'polling') {
    console.warn(
      `[JejakOdo Bot] TELEGRAM_MODE saat ini adalah "${container.env.TELEGRAM_MODE}". Disarankan menyetel TELEGRAM_MODE=polling untuk dev lokal.`,
    );
  }

  console.log('[JejakOdo Bot] Memulai long polling lokal...');
  await container.telegramBotService.startPolling();
}

main().catch((err) => {
  console.error('[JejakOdo Bot] Gagal memulai polling:', err);
  process.exit(1);
});
