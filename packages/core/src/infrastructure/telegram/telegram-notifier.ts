import type { UserRecord } from '../../domain/entities/user.entity.js';
import type {
  AlertPayload,
  INotificationChannel,
} from '../../domain/ports/notification.port.js';
import type { TelegramBotService } from './bot-service.js';
import {
  formatProactiveReminderKeyboard,
  formatProactiveReminderMessage,
} from './formatters.js';

export class TelegramNotificationChannel implements INotificationChannel {
  readonly channelName = 'TELEGRAM' as const;

  constructor(private readonly botService: TelegramBotService) {}

  canDeliverTo(user: UserRecord): boolean {
    return user.telegramChatId !== null && this.botService.isConfigured();
  }

  async send(user: UserRecord, payload: AlertPayload): Promise<void> {
    if (user.telegramChatId === null) {
      return;
    }

    const text = formatProactiveReminderMessage(payload);
    const keyboard = formatProactiveReminderKeyboard(payload);

    await this.botService.getBot().api.sendMessage(user.telegramChatId, text, {
      parse_mode: 'HTML',
      reply_markup: keyboard,
    });
  }
}
