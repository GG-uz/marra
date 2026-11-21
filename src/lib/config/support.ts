const DEFAULT_SUPPORT_TELEGRAM_USERNAME = "Xabibullayev_007";
const SAFE_TELEGRAM_USERNAME = /^[A-Za-z0-9_]{5,32}$/;

export interface SupportTelegramConfig {
  username: string;
  handle: string;
  url: string;
}

/**
 * Single configurable source for the BSL Telegram support contact.
 * Override via `NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME` (e.g. `Xabibullayev_007` or `@Xabibullayev_007`).
 * Strictly sanitizes to valid Telegram username characters to prevent URL injection.
 */
export function getSupportTelegramConfig(
  rawOverride: string | undefined = process.env
    .NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME
): SupportTelegramConfig {
  const cleaned = (rawOverride ?? "")
    .trim()
    .replace(/^https?:\/\/(t\.me|telegram\.me)\//i, "")
    .replace(/^@+/, "")
    .split(/[/?#]/)[0]
    ?.trim();

  const username =
    cleaned && SAFE_TELEGRAM_USERNAME.test(cleaned)
      ? cleaned
      : DEFAULT_SUPPORT_TELEGRAM_USERNAME;

  return {
    username,
    handle: `@${username}`,
    url: `https://t.me/${username}`,
  };
}
