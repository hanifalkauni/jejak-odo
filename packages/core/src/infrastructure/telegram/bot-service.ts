import { AppError, ERROR_CODES, type OilBaseType } from '@jejakodo/shared';
import { Bot, type Context } from 'grammy';
import type { Update } from 'grammy/types';

export type TelegramWebhookUpdate = Update;
import type { DashboardUseCase } from '../../application/dashboard/dashboard.usecase.js';
import type { FuelLogUseCase } from '../../application/fuel/fuel-log.usecase.js';
import type { MaintenanceUseCase } from '../../application/maintenance/maintenance.usecase.js';
import type { ProfileUseCase } from '../../application/profile/profile.usecase.js';
import {
  TelegramLinkUseCase,
  type TelegramChatContext,
} from '../../application/telegram/telegram-link.usecase.js';
import type { VehicleUseCase } from '../../application/vehicles/vehicle.usecase.js';
import {
  TelegramCommandParser,
  escapeHtmlText,
  parseLiterToken,
  parseOdometerToken,
  parsePriceToken,
} from './command-parser.js';
import {
  formatFuelInlineKeyboard,
  formatFuelSuccessMessage,
  formatHelpMessage,
  formatInt,
  formatMotorListMessage,
  formatNoVehiclePrompt,
  formatOilLabel,
  formatOilLoggedMessage,
  formatOilTypeKeyboard,
  formatServisPickerMessage,
  formatServisSessionLoggedMessage,
  formatStatusMessage,
  formatTankCapacityWarning,
  formatUndoConfirmPrompt,
  formatUnlinkedPrompt,
  formatWelcomeLinkedMessage,
  parseCallbackData,
} from './formatters.js';
import { InlineKeyboard } from 'grammy';
import { CALLBACK_DATA } from './formatters.js';

export interface TelegramBotServiceDeps {
  readonly botToken?: string;
  readonly telegramLinkUseCase: TelegramLinkUseCase;
  readonly profileUseCase: ProfileUseCase;
  readonly vehicleUseCase: VehicleUseCase;
  readonly fuelLogUseCase: FuelLogUseCase;
  readonly maintenanceUseCase: MaintenanceUseCase;
  readonly dashboardUseCase: DashboardUseCase;
}

interface BensinSessionPayload {
  vehicleId: string;
  odometer?: number;
  liters?: number;
  isFull?: boolean;
  isReserveMarker?: boolean;
  missedPrevious?: boolean;
  totalCost?: number | null;
}

interface OliSessionPayload {
  vehicleId: string;
  itemId: string;
  itemName: string;
  odometer?: number;
  oilBaseType?: OilBaseType;
}

interface ServisSessionPayload {
  vehicleId: string;
  selectedItemIds: string[];
  odometer?: number;
  workshopName?: string | null;
}

function isSkipText(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  return normalized === '0' || normalized === 'skip' || normalized === 'lewat' || normalized === '-';
}

async function safeEditHtml(
  ctx: Context,
  text: string,
  replyMarkup?: InlineKeyboard,
): Promise<void> {
  try {
    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('message is not modified')) {
      return;
    }
    await ctx.reply(text, {
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }
}

export class TelegramBotService {
  private readonly parser = new TelegramCommandParser();
  private botInstance: Bot | null = null;
  private botInitPromise: Promise<void> | null = null;

  constructor(private readonly deps: TelegramBotServiceDeps) {}

  isConfigured(): boolean {
    return Boolean(this.deps.botToken && this.deps.botToken.trim().length > 0);
  }

  getBot(): Bot {
    if (this.botInstance) {
      return this.botInstance;
    }
    const token = this.deps.botToken?.trim();
    if (!token) {
      throw new AppError(
        ERROR_CODES.AUTH_UNAUTHORIZED,
        500,
        'TELEGRAM_BOT_TOKEN belum dikonfigurasi.',
      );
    }

    const bot = new Bot(token);
    this.registerHandlers(bot);
    bot.catch((err) => {
      console.error('[TelegramBotService] Unhandled bot error:', err.error);
    });
    this.botInstance = bot;
    return bot;
  }

  async handleWebhookUpdate(update: Update): Promise<void> {
    const bot = this.getBot();
    if (!this.botInitPromise) {
      this.botInitPromise = bot.init().catch((err) => {
        this.botInitPromise = null;
        throw err;
      });
    }
    await this.botInitPromise;
    await bot.handleUpdate(update);
  }

  async startPolling(): Promise<void> {
    const bot = this.getBot();
    await bot.start({
      onStart: (botInfo) => {
        console.log(`[JejakOdo Bot] Polling aktif sebagai @${botInfo.username}`);
      },
    });
  }

  private registerHandlers(bot: Bot): void {
    // Idempotency middleware: cegah proses ganda pada retry webhook Telegram
    bot.use(async (ctx, next) => {
      const updateId = ctx.update?.update_id;
      if (typeof updateId === 'number') {
        const claimed = await this.deps.telegramLinkUseCase.tryClaimUpdate(updateId);
        if (!claimed) {
          return;
        }
      }
      await next();
    });

    bot.command('start', (ctx) => this.onStart(ctx));
    bot.command('link', (ctx) => this.onLink(ctx));
    bot.command('unlink', (ctx) => this.onUnlink(ctx));
    bot.command('help', (ctx) => this.onHelp(ctx));
    bot.command('cancel', (ctx) => this.onCancel(ctx));
    bot.command('motor', (ctx) => this.onMotor(ctx));
    bot.command('bensin', (ctx) => this.onBensin(ctx));
    bot.command('oli', (ctx) => this.onOli(ctx));
    bot.command('servis', (ctx) => this.onServis(ctx));
    bot.command('status', (ctx) => this.onStatus(ctx));
    bot.command('undo', (ctx) => this.onUndo(ctx));

    bot.on('callback_query:data', (ctx) => this.onCallbackQuery(ctx));
    bot.on('message:text', (ctx) => this.onPlainText(ctx));
  }

  private async onStart(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id;
    if (chatId === undefined) return;

    const text = ctx.message?.text ?? '';
    const parsed = this.parser.extractCommand(text);
    const tokenArg = parsed?.tokens[0];

    if (tokenArg) {
      try {
        const result = await this.deps.telegramLinkUseCase.linkAccountByToken(
          tokenArg,
          chatId,
          ctx.from?.username ?? null,
        );
        await ctx.reply(
          formatWelcomeLinkedMessage({
            name: result.user.name,
            activeVehicle: result.activeVehicle,
            activeVehicleCount: result.activeVehicleCount,
          }),
          { parse_mode: 'HTML' },
        );
      } catch (err) {
        await this.replyWithError(ctx, err);
      }
      return;
    }

    const existing = await this.deps.telegramLinkUseCase.resolveUserByChatId(chatId);
    if (!existing) {
      await ctx.reply(formatUnlinkedPrompt(), { parse_mode: 'HTML' });
      return;
    }

    await ctx.reply(
      formatWelcomeLinkedMessage({
        name: existing.user.name,
        activeVehicle: existing.activeVehicle,
        activeVehicleCount: existing.vehicles.length,
      }),
      { parse_mode: 'HTML' },
    );
  }

  private async onLink(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id;
    if (chatId === undefined) return;

    const parsed = this.parser.extractCommand(ctx.message?.text ?? '');
    const shortCode = parsed?.tokens[0];
    if (!shortCode) {
      await ctx.reply(
        'Masukkan kode tautan 6 karakter dari aplikasi web JejakOdo.\nContoh: <code>/link A7K9M2</code>',
        { parse_mode: 'HTML' },
      );
      return;
    }

    try {
      const result = await this.deps.telegramLinkUseCase.linkAccountByShortCode(
        shortCode,
        chatId,
        ctx.from?.username ?? null,
      );
      await ctx.reply(
        formatWelcomeLinkedMessage({
          name: result.user.name,
          activeVehicle: result.activeVehicle,
          activeVehicleCount: result.activeVehicleCount,
        }),
        { parse_mode: 'HTML' },
      );
    } catch (err) {
      await this.replyWithError(ctx, err);
    }
  }

  private async onUnlink(ctx: Context): Promise<void> {
    const chatContext = await this.requireLinkedChat(ctx);
    if (!chatContext) return;

    const keyboard = new InlineKeyboard()
      .text('Ya, Putuskan Tautan', CALLBACK_DATA.unlinkConfirm)
      .text('Batal', CALLBACK_DATA.unlinkCancel);

    await ctx.reply(
      `🔌 Putuskan tautan Telegram dari akun <b>${escapeHtmlText(chatContext.user.email)}</b>?\nAnda selalu dapat menghubungkannya kembali dari aplikasi web.`,
      { parse_mode: 'HTML', reply_markup: keyboard },
    );
  }

  private async onHelp(ctx: Context): Promise<void> {
    await ctx.reply(formatHelpMessage(), { parse_mode: 'HTML' });
  }

  private async onCancel(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id;
    if (chatId === undefined) return;

    await this.deps.telegramLinkUseCase.clearSession(chatId);
    await ctx.reply('✅ Sesi input dibatalkan. Anda dapat mengirim perintah baru kapan saja.');
  }

  private async onMotor(ctx: Context): Promise<void> {
    const chatContext = await this.requireLinkedChat(ctx);
    if (!chatContext) return;

    const vehicles = await this.deps.vehicleUseCase.listVehicles(chatContext.user.id, false);
    if (vehicles.length === 0) {
      await ctx.reply(formatNoVehiclePrompt(), { parse_mode: 'HTML' });
      return;
    }

    const parsed = this.parser.extractCommand(ctx.message?.text ?? '');
    const argText = parsed?.argsText.trim() ?? '';

    if (!argText) {
      const { text, keyboard } = formatMotorListMessage(vehicles);
      await ctx.reply(text, { parse_mode: 'HTML', reply_markup: keyboard });
      return;
    }

    let matched = undefined as (typeof vehicles)[number] | undefined;
    if (/^\d+$/.test(argText)) {
      const idx = Number(argText) - 1;
      if (idx >= 0 && idx < vehicles.length) {
        matched = vehicles[idx];
      }
    }

    if (!matched) {
      const needle = argText.toLowerCase();
      const candidates = vehicles.filter(
        (v) =>
          v.name.toLowerCase().includes(needle) ||
          (v.plateNumber !== null && v.plateNumber.toLowerCase().includes(needle)),
      );
      if (candidates.length === 1) {
        matched = candidates[0];
      }
    }

    if (!matched) {
      const { text, keyboard } = formatMotorListMessage(vehicles);
      await ctx.reply(
        `Motor "<b>${escapeHtmlText(argText)}</b>" tidak ditemukan atau ambigu.\n\n${text}`,
        { parse_mode: 'HTML', reply_markup: keyboard },
      );
      return;
    }

    const selected = await this.deps.vehicleUseCase.setDefaultVehicle(
      chatContext.user.id,
      matched.id,
    );
    await this.deps.telegramLinkUseCase.clearSession(ctx.chat!.id);
    await ctx.reply(
      `✅ Motor aktif diubah ke <b>${escapeHtmlText(selected.name)}</b> (${formatInt(selected.currentOdometer)} km).`,
      { parse_mode: 'HTML' },
    );
  }

  private async onBensin(ctx: Context): Promise<void> {
    const contextWithVehicle = await this.requireActiveVehicle(ctx);
    if (!contextWithVehicle) return;

    const { chatContext, vehicle } = contextWithVehicle;
    const parsedCmd = this.parser.extractCommand(ctx.message?.text ?? '');
    const bensinParsed = this.parser.parseBensinArgs(parsedCmd?.tokens ?? []);

    if (bensinParsed.mode === 'ERROR') {
      await ctx.reply(bensinParsed.message, { parse_mode: 'HTML' });
      return;
    }

    if (bensinParsed.mode === 'INTERACTIVE') {
      await this.deps.telegramLinkUseCase.saveSession(
        ctx.chat!.id,
        chatContext.user.id,
        'BENSIN',
        'WAIT_ODOMETER',
        { vehicleId: vehicle.id } satisfies BensinSessionPayload,
      );
      await ctx.reply(
        `⛽ <b>Catat BBM — ${escapeHtmlText(vehicle.name)}</b>\nOdometer terakhir: <b>${formatInt(vehicle.currentOdometer)} km</b>\n\nMasukkan angka <b>odometer</b> saat ini (contoh: <code>${vehicle.currentOdometer + 120}</code>).\nKetik /cancel untuk membatalkan.`,
        { parse_mode: 'HTML' },
      );
      return;
    }

    await this.executeRecordFuel(ctx, chatContext, vehicle.id, vehicle.name, {
      odometer: bensinParsed.odometer,
      liters: bensinParsed.liters,
      isFull: bensinParsed.isFull,
      isReserveMarker: bensinParsed.isReserveMarker,
      missedPrevious: bensinParsed.missedPrevious,
      totalCost: bensinParsed.totalCost,
      confirmWarnings: false,
    });
  }

  private async onOli(ctx: Context): Promise<void> {
    const contextWithVehicle = await this.requireActiveVehicle(ctx);
    if (!contextWithVehicle) return;

    const { chatContext, vehicle } = contextWithVehicle;
    const items = await this.deps.maintenanceUseCase.listMaintenanceItems(
      chatContext.user.id,
      vehicle.id,
      false,
    );

    const oilItem =
      items.find((i) => i.category === 'OIL' && i.name.toLowerCase().includes('mesin')) ??
      items.find((i) => i.category === 'OIL');

    if (!oilItem) {
      await ctx.reply(
        `Komponen kategori oli tidak ditemukan pada motor <b>${escapeHtmlText(vehicle.name)}</b>. Silakan periksa item perawatan di aplikasi web.`,
        { parse_mode: 'HTML' },
      );
      return;
    }

    await this.deps.telegramLinkUseCase.saveSession(
      ctx.chat!.id,
      chatContext.user.id,
      'OLI',
      'WAIT_ODOMETER',
      {
        vehicleId: vehicle.id,
        itemId: oilItem.id,
        itemName: oilItem.name,
      } satisfies OliSessionPayload,
    );

    await ctx.reply(
      `🛢️ <b>Catat Ganti ${escapeHtmlText(oilItem.name)} — ${escapeHtmlText(vehicle.name)}</b>\nOdometer terakhir: <b>${formatInt(vehicle.currentOdometer)} km</b>\n\nMasukkan angka <b>odometer</b> saat ganti oli (ketik /cancel untuk batal):`,
      { parse_mode: 'HTML' },
    );
  }

  private async onServis(ctx: Context): Promise<void> {
    const contextWithVehicle = await this.requireActiveVehicle(ctx);
    if (!contextWithVehicle) return;

    const { chatContext, vehicle } = contextWithVehicle;
    const items = await this.deps.maintenanceUseCase.listMaintenanceItems(
      chatContext.user.id,
      vehicle.id,
      false,
    );

    if (items.length === 0) {
      await ctx.reply(
        `Belum ada komponen perawatan aktif pada motor <b>${escapeHtmlText(vehicle.name)}</b>.`,
        { parse_mode: 'HTML' },
      );
      return;
    }

    await this.deps.telegramLinkUseCase.saveSession(
      ctx.chat!.id,
      chatContext.user.id,
      'SERVIS',
      'SELECT_ITEMS',
      {
        vehicleId: vehicle.id,
        selectedItemIds: [],
      } satisfies ServisSessionPayload,
    );

    const picker = formatServisPickerMessage({
      vehicleName: vehicle.name,
      items,
      selectedIds: [],
    });
    await ctx.reply(picker.text, { parse_mode: 'HTML', reply_markup: picker.keyboard });
  }

  private async onStatus(ctx: Context): Promise<void> {
    const contextWithVehicle = await this.requireActiveVehicle(ctx);
    if (!contextWithVehicle) return;

    const { chatContext, vehicle } = contextWithVehicle;
    const [dashboard, items] = await Promise.all([
      this.deps.dashboardUseCase.getDashboard(chatContext.user.id, vehicle.id),
      this.deps.maintenanceUseCase.listMaintenanceItems(chatContext.user.id, vehicle.id, false),
    ]);

    await ctx.reply(
      formatStatusMessage({
        dashboard,
        items,
        currency: chatContext.user.currency,
      }),
      { parse_mode: 'HTML' },
    );
  }

  private async onUndo(ctx: Context): Promise<void> {
    const contextWithVehicle = await this.requireActiveVehicle(ctx);
    if (!contextWithVehicle) return;

    const { chatContext, vehicle } = contextWithVehicle;
    const summary = await this.deps.telegramLinkUseCase.findLastUndoableLog(
      chatContext.user.id,
      vehicle.id,
    );

    if (!summary) {
      await ctx.reply(
        `Tidak ada catatan BBM atau servis yang bisa dibatalkan untuk motor <b>${escapeHtmlText(vehicle.name)}</b>.`,
        { parse_mode: 'HTML' },
      );
      return;
    }

    const { text, keyboard } = formatUndoConfirmPrompt(summary, chatContext.user.currency);
    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: keyboard });
  }

  private async onPlainText(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id;
    const text = ctx.message?.text?.trim();
    if (chatId === undefined || !text) return;

    if (text.startsWith('/')) {
      await ctx.reply(
        'Perintah tidak dikenal. Ketik /help untuk melihat daftar perintah yang tersedia.',
      );
      return;
    }

    const chatContext = await this.deps.telegramLinkUseCase.resolveUserByChatId(chatId);
    if (!chatContext) {
      await ctx.reply(formatUnlinkedPrompt(), { parse_mode: 'HTML' });
      return;
    }

    const sessionLookup = await this.deps.telegramLinkUseCase.getValidSession(chatId);
    if (sessionLookup.status === 'EXPIRED') {
      await ctx.reply(
        '⌛ Sesi input sebelumnya sudah kedaluwarsa (batas 15 menit). Silakan mulai lagi dengan /bensin atau /oli.',
      );
      return;
    }

    if (sessionLookup.status === 'NONE') {
      await ctx.reply(
        'Kirim perintah seperti <code>/bensin 25400 4.2</code>, <code>/oli</code>, atau <code>/status</code>.\nKetik /help untuk bantuan.',
        { parse_mode: 'HTML' },
      );
      return;
    }

    const { session } = sessionLookup;
    if (session.flowType === 'BENSIN') {
      await this.handleBensinSessionText(ctx, chatContext, session.step, session.payloadJson, text);
      return;
    }
    if (session.flowType === 'OLI') {
      await this.handleOliSessionText(ctx, chatContext, session.step, session.payloadJson, text);
      return;
    }
    if (session.flowType === 'SERVIS') {
      await this.handleServisSessionText(ctx, chatContext, session.step, session.payloadJson, text);
      return;
    }
  }

  private async handleBensinSessionText(
    ctx: Context,
    chatContext: TelegramChatContext,
    step: string,
    rawPayload: Record<string, unknown>,
    text: string,
  ): Promise<void> {
    const chatId = ctx.chat!.id;
    const payload = rawPayload as unknown as BensinSessionPayload;

    if (step === 'WAIT_ODOMETER') {
      const odometer = parseOdometerToken(text);
      if (odometer === null) {
        await ctx.reply('Angka odometer tidak valid. Masukkan angka bulat seperti <code>25400</code>:', {
          parse_mode: 'HTML',
        });
        return;
      }

      await this.deps.telegramLinkUseCase.saveSession(
        chatId,
        chatContext.user.id,
        'BENSIN',
        'WAIT_LITERS',
        { ...payload, odometer },
      );
      await ctx.reply(
        `Odometer: <b>${formatInt(odometer)} km</b>.\nSekarang masukkan jumlah <b>liter</b> bensin (contoh: <code>4.2</code>):`,
        { parse_mode: 'HTML' },
      );
      return;
    }

    if (step === 'WAIT_LITERS') {
      const liters = parseLiterToken(text);
      if (liters === null) {
        await ctx.reply('Jumlah liter tidak valid. Masukkan angka > 0 seperti <code>4.2</code>:', {
          parse_mode: 'HTML',
        });
        return;
      }

      await this.deps.telegramLinkUseCase.saveSession(
        chatId,
        chatContext.user.id,
        'BENSIN',
        'WAIT_TANK_STATUS',
        { ...payload, liters },
      );

      const kb = new InlineKeyboard()
        .text('Full Tank', CALLBACK_DATA.fuelInteractiveFlag('full'))
        .text('Partial (Eceran)', CALLBACK_DATA.fuelInteractiveFlag('partial'))
        .row()
        .text('Penanda Reserve (E)', CALLBACK_DATA.fuelInteractiveFlag('e'));

      await ctx.reply('Pilih kondisi pengisian tangki:', { reply_markup: kb });
      return;
    }

    if (step === 'WAIT_TANK_STATUS') {
      await ctx.reply('Silakan klik salah satu tombol kondisi tangki di atas, atau ketik /cancel.');
      return;
    }

    if (step === 'WAIT_COST') {
      let totalCost: number | null = null;
      if (!isSkipText(text)) {
        totalCost = parsePriceToken(text);
        if (totalCost === null) {
          await ctx.reply(
            'Nominal harga tidak valid. Contoh: <code>55000</code>, <code>55k</code>, atau ketik <code>skip</code>:',
            { parse_mode: 'HTML' },
          );
          return;
        }
      }

      const vehicle = await this.deps.vehicleUseCase.getVehicle(
        chatContext.user.id,
        payload.vehicleId,
      );

      await this.executeRecordFuel(ctx, chatContext, vehicle.id, vehicle.name, {
        odometer: payload.odometer!,
        liters: payload.liters!,
        isFull: payload.isFull ?? true,
        isReserveMarker: payload.isReserveMarker ?? false,
        missedPrevious: payload.missedPrevious ?? false,
        totalCost,
        confirmWarnings: false,
      });
    }
  }

  private async handleOliSessionText(
    ctx: Context,
    chatContext: TelegramChatContext,
    step: string,
    rawPayload: Record<string, unknown>,
    text: string,
  ): Promise<void> {
    const chatId = ctx.chat!.id;
    const payload = rawPayload as unknown as OliSessionPayload;

    if (step === 'WAIT_ODOMETER') {
      const odometer = parseOdometerToken(text);
      if (odometer === null) {
        await ctx.reply('Angka odometer tidak valid. Masukkan angka bulat seperti <code>26000</code>:', {
          parse_mode: 'HTML',
        });
        return;
      }

      await this.deps.telegramLinkUseCase.saveSession(
        chatId,
        chatContext.user.id,
        'OLI',
        'WAIT_OIL_TYPE',
        { ...payload, odometer },
      );

      await ctx.reply('Pilih <b>jenis oli</b> yang dipakai:', {
        parse_mode: 'HTML',
        reply_markup: formatOilTypeKeyboard(),
      });
      return;
    }

    if (step === 'WAIT_OIL_TYPE') {
      await ctx.reply('Silakan pilih jenis oli lewat tombol di atas, atau ketik /cancel.');
      return;
    }

    if (step === 'WAIT_COST') {
      let cost: number | null = null;
      if (!isSkipText(text)) {
        cost = parsePriceToken(text);
        if (cost === null) {
          await ctx.reply(
            'Nominal biaya tidak valid. Contoh: <code>65000</code>, <code>65k</code>, atau ketik <code>skip</code>:',
            { parse_mode: 'HTML' },
          );
          return;
        }
      }

      try {
        const vehicle = await this.deps.vehicleUseCase.getVehicle(
          chatContext.user.id,
          payload.vehicleId,
        );
        const recorded = await this.deps.maintenanceUseCase.recordMaintenanceLog(
          chatContext.user.id,
          payload.vehicleId,
          {
            maintenanceItemId: payload.itemId,
            odometer: payload.odometer!,
            cost,
            oilBaseType: payload.oilBaseType ?? null,
            updateIntervalToPreset: true,
          },
          'TELEGRAM',
        );

        await this.deps.telegramLinkUseCase.clearSession(chatId);
        await ctx.reply(
          formatOilLoggedMessage({
            vehicleName: vehicle.name,
            item: recorded.item,
            log: recorded.log,
            currency: chatContext.user.currency,
          }),
          { parse_mode: 'HTML' },
        );
      } catch (err) {
        await this.deps.telegramLinkUseCase.clearSession(chatId);
        await this.replyWithError(ctx, err);
      }
    }
  }

  private async onCallbackQuery(ctx: Context): Promise<void> {
    const rawData = ctx.callbackQuery?.data;
    const chatId = ctx.chat?.id;
    if (!rawData || chatId === undefined) return;

    const action = parseCallbackData(rawData);
    if (!action) {
      await ctx.answerCallbackQuery({ text: 'Tombol tidak dikenali.' });
      return;
    }

    const chatContext = await this.deps.telegramLinkUseCase.resolveUserByChatId(chatId);
    if (!chatContext) {
      await ctx.answerCallbackQuery({ text: 'Akun Telegram belum terhubung.' });
      await ctx.reply(formatUnlinkedPrompt(), { parse_mode: 'HTML' });
      return;
    }

    await ctx.answerCallbackQuery();

    try {
      switch (action.type) {
        case 'UNLINK_CANCEL': {
          await safeEditHtml(ctx, '❎ Pemutusan tautan dibatalkan.');
          return;
        }
        case 'UNLINK_CONFIRM': {
          await this.deps.profileUseCase.unlinkTelegram(chatContext.user.id);
          await safeEditHtml(
            ctx,
            '🔌 Akun Telegram berhasil diputuskan dari JejakOdo. Gunakan /link jika ingin menghubungkan kembali.',
          );
          return;
        }
        case 'VEHICLE_SELECT': {
          const updated = await this.deps.vehicleUseCase.setDefaultVehicle(
            chatContext.user.id,
            action.vehicleId,
          );
          await this.deps.telegramLinkUseCase.clearSession(chatId);
          await safeEditHtml(
            ctx,
            `✅ Motor aktif diubah ke <b>${escapeHtmlText(updated.name)}</b> (${formatInt(updated.currentOdometer)} km).`,
          );
          return;
        }
        case 'FUEL_INTERACTIVE_FLAG': {
          const lookup = await this.deps.telegramLinkUseCase.getValidSession(chatId);
          if (
            lookup.status !== 'VALID' ||
            lookup.session.flowType !== 'BENSIN' ||
            lookup.session.step !== 'WAIT_TANK_STATUS'
          ) {
            await safeEditHtml(
              ctx,
              '⌛ Sesi /bensin ini sudah berakhir. Silakan ulangi perintah /bensin.',
            );
            return;
          }

          const payload = lookup.session.payloadJson as unknown as BensinSessionPayload;
          const isFull = action.flag === 'full';
          const isReserveMarker = action.flag === 'e';

          await this.deps.telegramLinkUseCase.saveSession(
            chatId,
            chatContext.user.id,
            'BENSIN',
            'WAIT_COST',
            {
              ...payload,
              isFull,
              isReserveMarker,
              missedPrevious: false,
            },
          );

          const label = isFull
            ? 'Full Tank'
            : isReserveMarker
              ? 'Penanda Reserve (E)'
              : 'Partial (Eceran)';
          await safeEditHtml(
            ctx,
            `Kondisi dipilih: <b>${label}</b>.\n\nMasukkan <b>total harga</b> BBM dalam Rupiah (contoh: <code>55000</code>, <code>55k</code>), atau ketik <code>skip</code>:`,
          );
          return;
        }
        case 'TANK_CANCEL': {
          await this.deps.telegramLinkUseCase.clearSession(chatId);
          await safeEditHtml(ctx, '❌ Pencatatan BBM dibatalkan.');
          return;
        }
        case 'TANK_CONFIRM': {
          const lookup = await this.deps.telegramLinkUseCase.getValidSession(chatId);
          if (
            lookup.status !== 'VALID' ||
            lookup.session.flowType !== 'BENSIN' ||
            lookup.session.step !== 'CONFIRM_TANK_WARNING'
          ) {
            await safeEditHtml(
              ctx,
              '⌛ Konfirmasi ini sudah kedaluwarsa. Silakan ulangi perintah /bensin.',
            );
            return;
          }
          const payload = lookup.session.payloadJson as unknown as BensinSessionPayload;
          const vehicle = await this.deps.vehicleUseCase.getVehicle(
            chatContext.user.id,
            payload.vehicleId,
          );
          await this.executeRecordFuel(
            ctx,
            chatContext,
            vehicle.id,
            vehicle.name,
            {
              odometer: payload.odometer!,
              liters: payload.liters!,
              isFull: payload.isFull ?? true,
              isReserveMarker: payload.isReserveMarker ?? false,
              missedPrevious: payload.missedPrevious ?? false,
              totalCost: payload.totalCost ?? null,
              confirmWarnings: true,
            },
            true,
          );
          return;
        }
        case 'OIL_TYPE_SELECT': {
          const lookup = await this.deps.telegramLinkUseCase.getValidSession(chatId);
          if (
            lookup.status !== 'VALID' ||
            lookup.session.flowType !== 'OLI' ||
            lookup.session.step !== 'WAIT_OIL_TYPE'
          ) {
            await safeEditHtml(
              ctx,
              '⌛ Sesi /oli sudah kedaluwarsa. Silakan ulangi perintah /oli.',
            );
            return;
          }
          const payload = lookup.session.payloadJson as unknown as OliSessionPayload;
          await this.deps.telegramLinkUseCase.saveSession(
            chatId,
            chatContext.user.id,
            'OLI',
            'WAIT_COST',
            { ...payload, oilBaseType: action.oilBaseType },
          );
          await safeEditHtml(
            ctx,
            `Jenis oli dipilih: <b>${escapeHtmlText(formatOilLabel(action.oilBaseType))}</b>.\n\nMasukkan <b>biaya ganti oli</b> (contoh: <code>65k</code> / <code>65000</code>), atau ketik <code>skip</code>:`,
          );
          return;
        }
        case 'FUEL_SET_PARTIAL':
        case 'FUEL_SET_FULL':
        case 'FUEL_SET_MISSED': {
          const targetVehicle = await this.deps.telegramLinkUseCase.resolveOwnedFuelLogVehicle(
            chatContext.user.id,
            action.logId,
          );
          if (!targetVehicle) {
            await safeEditHtml(ctx, '❌ Catatan BBM tidak ditemukan atau sudah dihapus.');
            return;
          }
          const updateInput =
            action.type === 'FUEL_SET_PARTIAL'
              ? { isFull: false, isReserveMarker: false, confirmWarnings: true }
              : action.type === 'FUEL_SET_FULL'
                ? { isFull: true, isReserveMarker: false, confirmWarnings: true }
                : { missedPrevious: true, confirmWarnings: true };

          const result = await this.deps.fuelLogUseCase.updateFuelLog(
            chatContext.user.id,
            targetVehicle.vehicleId,
            action.logId,
            updateInput,
          );
          await safeEditHtml(
            ctx,
            formatFuelSuccessMessage({
              vehicleName: targetVehicle.vehicleName,
              result,
              currency: chatContext.user.currency,
            }),
            formatFuelInlineKeyboard(result.fuelLog),
          );
          return;
        }
        case 'FUEL_UNDO': {
          const targetVehicle = await this.deps.telegramLinkUseCase.resolveOwnedFuelLogVehicle(
            chatContext.user.id,
            action.logId,
          );
          if (!targetVehicle) {
            await safeEditHtml(ctx, '❌ Catatan BBM tidak ditemukan atau sudah dihapus.');
            return;
          }
          const keyboard = new InlineKeyboard()
            .text('Ya, Hapus Log BBM Ini', CALLBACK_DATA.undoConfirmFuel(action.logId))
            .text('Batal', CALLBACK_DATA.undoCancel);
          await ctx.reply(
            `↩️ Konfirmasi: hapus catatan BBM motor <b>${escapeHtmlText(targetVehicle.vehicleName)}</b> dan hitung ulang odometer?`,
            { parse_mode: 'HTML', reply_markup: keyboard },
          );
          return;
        }
        case 'UNDO_CANCEL': {
          await safeEditHtml(ctx, '❎ Pembatalan dibatalkan. Catatan tetap tersimpan.');
          return;
        }
        case 'UNDO_CONFIRM_FUEL': {
          const targetVehicle = await this.deps.telegramLinkUseCase.resolveOwnedFuelLogVehicle(
            chatContext.user.id,
            action.logId,
          );
          if (!targetVehicle) {
            await safeEditHtml(ctx, '❌ Catatan BBM tidak ditemukan atau sudah dihapus.');
            return;
          }
          const res = await this.deps.fuelLogUseCase.deleteFuelLog(
            chatContext.user.id,
            targetVehicle.vehicleId,
            action.logId,
          );
          await safeEditHtml(
            ctx,
            `↩️ Catatan BBM <b>${escapeHtmlText(targetVehicle.vehicleName)}</b> berhasil dihapus.\nOdometer aktif kini: <b>${formatInt(res.newCurrentOdometer)} km</b>.`,
          );
          return;
        }
        case 'UNDO_CONFIRM_MAINT': {
          const targetVehicle = await this.deps.telegramLinkUseCase.resolveOwnedMaintenanceLogVehicle(
            chatContext.user.id,
            action.logId,
          );
          if (!targetVehicle) {
            await safeEditHtml(ctx, '❌ Catatan servis tidak ditemukan atau sudah dihapus.');
            return;
          }
          const res = await this.deps.maintenanceUseCase.deleteMaintenanceLog(
            chatContext.user.id,
            targetVehicle.vehicleId,
            action.logId,
          );
          await safeEditHtml(
            ctx,
            `↩️ Catatan servis <b>${escapeHtmlText(targetVehicle.vehicleName)}</b> berhasil dihapus.\nOdometer aktif kini: <b>${formatInt(res.newCurrentOdometer)} km</b>.`,
          );
          return;
        }
        case 'SERVIS_CANCEL': {
          await this.deps.telegramLinkUseCase.clearSession(chatId);
          await safeEditHtml(ctx, '❌ Pencatatan nota servis dibatalkan.');
          return;
        }
        case 'SERVIS_TOGGLE_ITEM': {
          const lookup = await this.deps.telegramLinkUseCase.getValidSession(chatId);
          if (
            lookup.status !== 'VALID' ||
            lookup.session.flowType !== 'SERVIS' ||
            lookup.session.step !== 'SELECT_ITEMS'
          ) {
            await safeEditHtml(
              ctx,
              '⌛ Sesi /servis sudah kedaluwarsa. Silakan ulangi perintah /servis.',
            );
            return;
          }

          const payload = lookup.session.payloadJson as unknown as ServisSessionPayload;
          const current = new Set(payload.selectedItemIds ?? []);
          if (current.has(action.itemId)) {
            current.delete(action.itemId);
          } else {
            current.add(action.itemId);
          }
          const nextSelected = [...current];

          const [vehicle, items] = await Promise.all([
            this.deps.vehicleUseCase.getVehicle(chatContext.user.id, payload.vehicleId),
            this.deps.maintenanceUseCase.listMaintenanceItems(
              chatContext.user.id,
              payload.vehicleId,
              false,
            ),
          ]);

          await this.deps.telegramLinkUseCase.saveSession(
            chatId,
            chatContext.user.id,
            'SERVIS',
            'SELECT_ITEMS',
            { ...payload, selectedItemIds: nextSelected },
          );

          const picker = formatServisPickerMessage({
            vehicleName: vehicle.name,
            items,
            selectedIds: nextSelected,
          });
          await safeEditHtml(ctx, picker.text, picker.keyboard);
          return;
        }
        case 'SERVIS_NEXT': {
          const lookup = await this.deps.telegramLinkUseCase.getValidSession(chatId);
          if (
            lookup.status !== 'VALID' ||
            lookup.session.flowType !== 'SERVIS' ||
            lookup.session.step !== 'SELECT_ITEMS'
          ) {
            await safeEditHtml(
              ctx,
              '⌛ Sesi /servis sudah kedaluwarsa. Silakan ulangi perintah /servis.',
            );
            return;
          }

          const payload = lookup.session.payloadJson as unknown as ServisSessionPayload;
          if (!payload.selectedItemIds || payload.selectedItemIds.length === 0) {
            await ctx.reply('Pilih minimal 1 komponen terlebih dahulu sebelum menekan Lanjut.');
            return;
          }

          const vehicle = await this.deps.vehicleUseCase.getVehicle(
            chatContext.user.id,
            payload.vehicleId,
          );
          await this.deps.telegramLinkUseCase.saveSession(
            chatId,
            chatContext.user.id,
            'SERVIS',
            'WAIT_ODOMETER',
            payload as unknown as Record<string, unknown>,
          );
          await safeEditHtml(
            ctx,
            `🛠️ <b>${payload.selectedItemIds.length} komponen dipilih — ${escapeHtmlText(vehicle.name)}</b>\nOdometer terakhir: <b>${formatInt(vehicle.currentOdometer)} km</b>\n\nMasukkan angka <b>odometer</b> saat servis (ketik /cancel untuk batal):`,
          );
          return;
        }
        case 'MAINTENANCE_SNOOZE_7': {
          const owned = await this.deps.telegramLinkUseCase.resolveOwnedMaintenanceItemVehicle(
            chatContext.user.id,
            action.itemId,
          );
          if (!owned) {
            await ctx.reply('❌ Komponen perawatan tidak ditemukan atau sudah dihapus.');
            return;
          }

          const snoozed = await this.deps.maintenanceUseCase.snoozeMaintenanceItem(
            chatContext.user.id,
            owned.vehicleId,
            action.itemId,
            7,
          );
          const untilText = snoozed.snoozedUntil
            ? new Intl.DateTimeFormat('id-ID', {
                timeZone: chatContext.user.timezone,
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }).format(new Date(snoozed.snoozedUntil))
            : '7 hari ke depan';

          await ctx.reply(
            `🔕 Pengingat <b>${escapeHtmlText(owned.itemName)}</b> (${escapeHtmlText(owned.vehicleName)}) ditunda hingga <b>${escapeHtmlText(untilText)}</b>.`,
            { parse_mode: 'HTML' },
          );
          return;
        }
      }
    } catch (err) {
      await this.replyWithError(ctx, err);
    }
  }

  private async handleServisSessionText(
    ctx: Context,
    chatContext: TelegramChatContext,
    step: string,
    rawPayload: Record<string, unknown>,
    text: string,
  ): Promise<void> {
    const chatId = ctx.chat!.id;
    const payload = rawPayload as unknown as ServisSessionPayload;

    if (step === 'WAIT_ODOMETER') {
      const odometer = parseOdometerToken(text);
      if (odometer === null) {
        await ctx.reply(
          'Angka odometer tidak valid. Masukkan angka bulat seperti <code>25450</code>:',
          { parse_mode: 'HTML' },
        );
        return;
      }

      await this.deps.telegramLinkUseCase.saveSession(
        chatId,
        chatContext.user.id,
        'SERVIS',
        'WAIT_WORKSHOP',
        { ...payload, odometer },
      );
      await ctx.reply(
        `Odometer: <b>${formatInt(odometer)} km</b>.\n\nMasukkan <b>nama bengkel</b> (atau ketik <code>skip</code>):`,
        { parse_mode: 'HTML' },
      );
      return;
    }

    if (step === 'WAIT_WORKSHOP') {
      const workshopName = isSkipText(text) ? null : text.trim().slice(0, 100);
      await this.deps.telegramLinkUseCase.saveSession(
        chatId,
        chatContext.user.id,
        'SERVIS',
        'WAIT_TOTAL_COST',
        { ...payload, workshopName },
      );
      await ctx.reply(
        'Masukkan <b>total biaya servis</b> (contoh: <code>150k</code> / <code>150000</code>), atau ketik <code>skip</code>:',
        { parse_mode: 'HTML' },
      );
      return;
    }

    if (step === 'WAIT_TOTAL_COST') {
      let laborCost = 0;
      if (!isSkipText(text)) {
        const parsedCost = parsePriceToken(text);
        if (parsedCost === null) {
          await ctx.reply(
            'Nominal biaya tidak valid. Contoh: <code>150000</code>, <code>150k</code>, atau ketik <code>skip</code>:',
            { parse_mode: 'HTML' },
          );
          return;
        }
        laborCost = parsedCost;
      }

      try {
        const vehicle = await this.deps.vehicleUseCase.getVehicle(
          chatContext.user.id,
          payload.vehicleId,
        );
        const recorded = await this.deps.maintenanceUseCase.recordServiceSession(
          chatContext.user.id,
          payload.vehicleId,
          {
            odometer: payload.odometer!,
            workshopName: payload.workshopName ?? null,
            laborCost,
            items: payload.selectedItemIds.map((maintenanceItemId) => ({
              maintenanceItemId,
              cost: null,
              updateIntervalToPreset: true,
            })),
          },
          'TELEGRAM',
        );

        await this.deps.telegramLinkUseCase.clearSession(chatId);
        await ctx.reply(
          formatServisSessionLoggedMessage({
            vehicleName: vehicle.name,
            session: recorded.session,
            currency: chatContext.user.currency,
          }),
          { parse_mode: 'HTML' },
        );
      } catch (err) {
        await this.deps.telegramLinkUseCase.clearSession(chatId);
        await this.replyWithError(ctx, err);
      }
    }
  }

  private async executeRecordFuel(
    ctx: Context,
    chatContext: TelegramChatContext,
    vehicleId: string,
    vehicleName: string,
    input: {
      odometer: number;
      liters: number;
      isFull: boolean;
      isReserveMarker: boolean;
      missedPrevious: boolean;
      totalCost: number | null;
      confirmWarnings: boolean;
    },
    preferEdit = false,
  ): Promise<void> {
    const chatId = ctx.chat!.id;

    try {
      const result = await this.deps.fuelLogUseCase.recordFuelLog(
        chatContext.user.id,
        vehicleId,
        {
          odometer: input.odometer,
          liters: input.liters,
          totalCost: input.totalCost,
          isFull: input.isFull,
          isReserveMarker: input.isReserveMarker,
          missedPrevious: input.missedPrevious,
          confirmWarnings: input.confirmWarnings,
        },
        'TELEGRAM',
      );

      await this.deps.telegramLinkUseCase.clearSession(chatId);

      const message = formatFuelSuccessMessage({
        vehicleName,
        result,
        currency: chatContext.user.currency,
      });
      const keyboard = formatFuelInlineKeyboard(result.fuelLog);

      if (preferEdit) {
        await safeEditHtml(ctx, message, keyboard);
      } else {
        await ctx.reply(message, { parse_mode: 'HTML', reply_markup: keyboard });
      }
    } catch (err) {
      if (err instanceof AppError && err.code === ERROR_CODES.TANK_CAPACITY_WARNING) {
        const tankCapacity = Number(err.details?.tankCapacity ?? 0);
        await this.deps.telegramLinkUseCase.saveSession(
          chatId,
          chatContext.user.id,
          'BENSIN',
          'CONFIRM_TANK_WARNING',
          {
            vehicleId,
            odometer: input.odometer,
            liters: input.liters,
            isFull: input.isFull,
            isReserveMarker: input.isReserveMarker,
            missedPrevious: input.missedPrevious,
            totalCost: input.totalCost,
          } satisfies BensinSessionPayload,
        );

        const warning = formatTankCapacityWarning({
          liters: input.liters,
          tankCapacity,
          vehicleName,
        });
        await ctx.reply(warning.text, {
          parse_mode: 'HTML',
          reply_markup: warning.keyboard,
        });
        return;
      }

      await this.deps.telegramLinkUseCase.clearSession(chatId);
      await this.replyWithError(ctx, err);
    }
  }

  private async requireLinkedChat(ctx: Context): Promise<TelegramChatContext | null> {
    const chatId = ctx.chat?.id;
    if (chatId === undefined) return null;

    const chatContext = await this.deps.telegramLinkUseCase.resolveUserByChatId(chatId);
    if (!chatContext) {
      await ctx.reply(formatUnlinkedPrompt(), { parse_mode: 'HTML' });
      return null;
    }
    return chatContext;
  }

  private async requireActiveVehicle(ctx: Context) {
    const chatContext = await this.requireLinkedChat(ctx);
    if (!chatContext) return null;

    if (!chatContext.activeVehicle) {
      await ctx.reply(formatNoVehiclePrompt(), { parse_mode: 'HTML' });
      return null;
    }

    return { chatContext, vehicle: chatContext.activeVehicle };
  }

  private async replyWithError(ctx: Context, err: unknown): Promise<void> {
    if (err instanceof AppError) {
      await ctx.reply(`❌ ${escapeHtmlText(err.message)}`, { parse_mode: 'HTML' });
      return;
    }
    console.error('[TelegramBotService] Unexpected error:', err);
    await ctx.reply('❌ Terjadi kesalahan internal saat memproses permintaan Anda.');
  }
}
