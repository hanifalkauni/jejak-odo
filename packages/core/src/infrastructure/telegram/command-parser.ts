export interface ParsedCommand {
  readonly command: string;
  readonly argsText: string;
  readonly tokens: string[];
}

export type ParsedBensinResult =
  | { readonly mode: 'INTERACTIVE' }
  | {
      readonly mode: 'DIRECT';
      readonly odometer: number;
      readonly liters: number;
      readonly isFull: boolean;
      readonly isReserveMarker: boolean;
      readonly missedPrevious: boolean;
      readonly totalCost: number | null;
    }
  | {
      readonly mode: 'ERROR';
      readonly message: string;
    };

export interface ParsedFuelFlag {
  readonly isFull: boolean;
  readonly isReserveMarker: boolean;
  readonly missedPrevious: boolean;
}

const THOUSANDS_DOT_PATTERN = /^\d{1,3}(?:\.\d{3})+$/;
const PLAIN_INT_PATTERN = /^\d+$/;

/**
 * Mem-parse token odometer seperti "25400" atau "25.400".
 * Menolak angka negatif, huruf ("25k"), atau desimal non-ribuan ("25.4").
 */
export function parseOdometerToken(raw: string): number | null {
  const token = raw.trim();
  if (!token) return null;

  if (THOUSANDS_DOT_PATTERN.test(token)) {
    const normalized = token.replaceAll('.', '');
    const parsed = Number(normalized);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  if (PLAIN_INT_PATTERN.test(token)) {
    const parsed = Number(token);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  return null;
}

/**
 * Mem-parse token liter seperti "4.2", "4,2", atau "4.2L".
 */
export function parseLiterToken(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  const withoutUnit = trimmed.endsWith('ltr')
    ? trimmed.slice(0, -3)
    : trimmed.endsWith('l')
      ? trimmed.slice(0, -1)
      : trimmed;

  const normalized = withoutUnit.replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 500) {
    return null;
  }

  return Math.round(parsed * 100) / 100;
}

/**
 * Mem-parse token harga seperti "55000", "55.000", "55k", "25.5k", "25,5k", "30rb", "rp55000".
 */
export function parsePriceToken(raw: string): number | null {
  let token = raw.trim().toLowerCase();
  if (!token) return null;

  if (token.startsWith('rp')) {
    token = token.slice(2).trim();
  }
  if (!token) return null;

  let multiplier = 1;
  if (token.endsWith('ribu')) {
    multiplier = 1000;
    token = token.slice(0, -4);
  } else if (token.endsWith('rb')) {
    multiplier = 1000;
    token = token.slice(0, -2);
  } else if (token.endsWith('k')) {
    multiplier = 1000;
    token = token.slice(0, -1);
  }

  if (!token) return null;

  if (multiplier === 1000) {
    const normalized = token.replace(',', '.');
    if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
      return null;
    }
    const parsed = Math.round(Number(normalized) * 1000);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  if (THOUSANDS_DOT_PATTERN.test(token)) {
    const parsed = Number(token.replaceAll('.', ''));
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  if (PLAIN_INT_PATTERN.test(token)) {
    const parsed = Number(token);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  return null;
}

/**
 * Mem-parse flag tipe pengisian BBM:
 * - full / f -> penuh
 * - partial / p -> eceran / tidak penuh
 * - e / reserve / res -> cadangan kosong (reserve marker)
 */
export function parseFuelFlag(raw: string): ParsedFuelFlag | null {
  const token = raw.trim().toLowerCase();
  if (!token) return null;

  if (token === 'full' || token === 'f') {
    return { isFull: true, isReserveMarker: false, missedPrevious: false };
  }
  if (token === 'partial' || token === 'p') {
    return { isFull: false, isReserveMarker: false, missedPrevious: false };
  }
  if (token === 'e' || token === 'reserve' || token === 'res') {
    return { isFull: false, isReserveMarker: true, missedPrevious: false };
  }

  return null;
}

export class TelegramCommandParser {
  extractCommand(text: string): ParsedCommand | null {
    const trimmed = text.trim();
    if (!trimmed.startsWith('/')) {
      return null;
    }

    const parts = trimmed.split(/\s+/).filter(Boolean);
    const rawCmd = parts[0];
    if (!rawCmd || rawCmd.length < 2) {
      return null;
    }

    const withoutSlash = rawCmd.slice(1);
    const [commandName] = withoutSlash.split('@');
    if (!commandName) {
      return null;
    }

    const tokens = parts.slice(1);
    const argsText = tokens.join(' ');

    return {
      command: commandName.toLowerCase(),
      argsText,
      tokens,
    };
  }

  parseBensinArgs(tokens: ReadonlyArray<string>): ParsedBensinResult {
    if (tokens.length === 0) {
      return { mode: 'INTERACTIVE' };
    }

    if (tokens.length === 1) {
      return {
        mode: 'ERROR',
        message:
          'Format kurang lengkap. Gunakan: <code>/bensin &lt;odo&gt; &lt;liter&gt; [full|partial|e] [harga]</code>\nContoh: <code>/bensin 25400 4.2</code> atau <code>/bensin 25400 4.2 55k</code>',
      };
    }

    const odometer = parseOdometerToken(tokens[0]!);
    if (odometer === null) {
      return {
        mode: 'ERROR',
        message: `Nilai odometer <code>${escapeHtmlText(tokens[0]!)}</code> tidak valid. Gunakan angka bulat seperti <code>25400</code> atau <code>25.400</code>.`,
      };
    }

    const liters = parseLiterToken(tokens[1]!);
    if (liters === null) {
      return {
        mode: 'ERROR',
        message: `Jumlah liter <code>${escapeHtmlText(tokens[1]!)}</code> tidak valid. Gunakan angka lebih dari 0 seperti <code>4.2</code> atau <code>4,2</code>.`,
      };
    }

    let flag: ParsedFuelFlag | null = null;
    let totalCost: number | null = null;

    for (const token of tokens.slice(2)) {
      const maybeFlag = parseFuelFlag(token);
      if (maybeFlag) {
        if (flag !== null) {
          return {
            mode: 'ERROR',
            message:
              'Terlalu banyak penanda pengisian (full/partial/e). Pilih salah satu saja.',
          };
        }
        flag = maybeFlag;
        continue;
      }

      const maybePrice = parsePriceToken(token);
      if (maybePrice !== null) {
        if (totalCost !== null) {
          return {
            mode: 'ERROR',
            message: 'Terlalu banyak nominal harga. Cantumkan satu total harga saja.',
          };
        }
        totalCost = maybePrice;
        continue;
      }

      return {
        mode: 'ERROR',
        message: `Argumen <code>${escapeHtmlText(token)}</code> tidak dikenali.\nFormat: <code>/bensin &lt;odo&gt; &lt;liter&gt; [full|partial|e] [harga]</code>`,
      };
    }

    const resolvedFlag = flag ?? {
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
    };

    return {
      mode: 'DIRECT',
      odometer,
      liters,
      isFull: resolvedFlag.isFull,
      isReserveMarker: resolvedFlag.isReserveMarker,
      missedPrevious: resolvedFlag.missedPrevious,
      totalCost,
    };
  }
}

export function escapeHtmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
