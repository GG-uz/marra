import crypto from "node:crypto";
import { checkRateLimitAsync } from "@/lib/security/rate-limit";

export type SmsTransport = "eskiz" | "log";

export type SmsCategory =
  | "application_submitted"
  | "application_reviewed"
  | "challenge_created"
  | "challenge_accepted"
  | "admin_alert";

export interface OutgoingSms {
  /**
   * Raw phone number supplied by the caller. It is normalized to
   * `+998XXXXXXXXX`; missing or invalid numbers are skipped cleanly.
   */
  to: string | null | undefined;
  text: string;
  category: SmsCategory;
  meta?: Record<string, string | null | undefined>;
}

export interface DeliveredSmsRecord extends Omit<OutgoingSms, "to"> {
  id: string;
  to: string;
  transport: SmsTransport;
  sentAt: string;
}

/**
 * Strict upper bound for every outbound Eskiz HTTP call. Vercel serverless
 * functions must never stall on an unresponsive SMS gateway.
 */
export const SMS_TIMEOUT_MS = 3500;

export const SMS_PER_PHONE_PER_DAY = 10;

const ESKIZ_LOGIN_URL = "https://notify.eskiz.uz/api/auth/login";
const ESKIZ_SEND_URL = "https://notify.eskiz.uz/api/message/sms/send";

const globalForSms = globalThis as unknown as {
  __bslDevSmsOutbox?: DeliveredSmsRecord[];
  __bslEskizToken?: string;
};

export function getDevSmsOutbox(): readonly DeliveredSmsRecord[] {
  return (globalForSms.__bslDevSmsOutbox ??= []);
}

export function clearDevSmsOutbox(): void {
  (globalForSms.__bslDevSmsOutbox ??= []).length = 0;
  clearEskizTokenCache();
}

export function clearEskizTokenCache(): void {
  globalForSms.__bslEskizToken = undefined;
}

function isTestMode(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === "test" || env.VITEST === "true";
}

/**
 * Normalizes an Uzbekistan phone number to E.164 (`+998XXXXXXXXX`).
 * Accepts `+998...`, `998...`, `8 998...`, and bare 9-digit local numbers.
 * Returns `null` for missing/invalid input so callers can skip cleanly.
 */
export function normalizeUzPhone(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  let national: string;
  if (hasPlus) {
    if (!digits.startsWith("998") || digits.length !== 12) return null;
    national = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith("998")) {
    national = digits.slice(3);
  } else if (digits.length === 13 && digits.startsWith("8998")) {
    // Legacy intercity prefix: 8 998 XX XXX XX XX
    national = digits.slice(4);
  } else if (digits.length === 9) {
    national = digits;
  } else {
    return null;
  }

  if (!/^\d{9}$/.test(national)) return null;
  // Uzbekistan mobile numbers start with 9 (90, 91, 93, 94, 95, 97, 98, 99, 88...).
  if (!/^[3-9]/.test(national)) return null;

  return `+998${national}`;
}

/**
 * Masks a phone number for production logs/outbox while keeping enough
 * context for support (`+99890***4567`).
 */
export function maskPhone(input?: string | null): string {
  const normalized = normalizeUzPhone(input);
  if (!normalized) return "***";
  const national = normalized.slice(4);
  return `+998${national.slice(0, 2)}***${national.slice(-4)}`;
}

export function isEskizConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.ESKIZ_EMAIL?.trim() &&
      env.ESKIZ_PASSWORD?.trim() &&
      env.ESKIZ_FROM?.trim()
  );
}

/**
 * Resolves the transport explicitly requested via `SMS_TRANSPORT`, otherwise
 * defaults to `eskiz` only when all credentials are present.
 */
export function resolveSmsTransport(env: NodeJS.ProcessEnv = process.env): SmsTransport {
  const explicit = env.SMS_TRANSPORT?.trim().toLowerCase();
  if (explicit === "eskiz") return "eskiz";
  if (explicit === "log") return "log";
  return isEskizConfigured(env) ? "eskiz" : "log";
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SMS_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`SMS gateway request timed out after ${SMS_TIMEOUT_MS}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function loginEskiz(env: NodeJS.ProcessEnv): Promise<string> {
  const email = env.ESKIZ_EMAIL?.trim();
  const password = env.ESKIZ_PASSWORD?.trim();
  if (!email || !password) {
    throw new Error(
      "SMS_TRANSPORT=eskiz requires ESKIZ_EMAIL and ESKIZ_PASSWORD"
    );
  }

  const response = await fetchWithTimeout(ESKIZ_LOGIN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new Error(`Eskiz authentication failed with HTTP ${response.status}`);
  }

  const payload = (await response.json()) as {
    data?: { token?: string };
    token?: string;
  };
  const token = payload.data?.token ?? payload.token;
  if (!token) {
    throw new Error("Eskiz authentication response did not contain a token");
  }

  globalForSms.__bslEskizToken = token;
  return token;
}

async function getEskizToken(env: NodeJS.ProcessEnv): Promise<string> {
  return globalForSms.__bslEskizToken ?? loginEskiz(env);
}

interface EskizSendResult {
  ok: boolean;
  status: number;
}

async function sendViaEskiz(
  token: string,
  phone: string,
  text: string,
  env: NodeJS.ProcessEnv
): Promise<EskizSendResult> {
  const from = env.ESKIZ_FROM?.trim();
  if (!from) {
    throw new Error("SMS_TRANSPORT=eskiz requires ESKIZ_FROM");
  }

  const response = await fetchWithTimeout(ESKIZ_SEND_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mobile_phone: phone.replace(/^\+/, ""),
      message: text,
      from,
    }),
  });

  return { ok: response.ok, status: response.status };
}

/**
 * Sends a single SMS through the configured transport.
 *
 * - `log` (default without Eskiz credentials) records into the in-memory
 *   dev outbox and never performs network I/O.
 * - `eskiz` authenticates with a cached Bearer token, refreshes once on `401`,
 *   and enforces a strict 3.5s AbortController timeout.
 */
export async function sendSms(
  message: OutgoingSms,
  env: NodeJS.ProcessEnv = process.env
): Promise<DeliveredSmsRecord | null> {
  const normalized = normalizeUzPhone(message.to);
  if (!normalized) return null;

  // SMS cost money: cap how many texts one number can get per day.
  // shortcut: per-instance unless BSL_RATE_LIMIT_BACKEND=redis; switch it on before heavy traffic.
  const limit = await checkRateLimitAsync(
    `sms:${normalized}`,
    SMS_PER_PHONE_PER_DAY,
    24 * 60 * 60 * 1000
  );
  if (!limit.allowed) {
    if (!isTestMode(env)) {
      console.warn(
        `[MARRA SMS] daily limit reached for ${maskPhone(normalized)}, category=${message.category}`
      );
    }
    return null;
  }

  const transport = resolveSmsTransport(env);
  const id = crypto.randomUUID();
  const sentAt = new Date().toISOString();

  if (transport === "log") {
    const isProduction = env.NODE_ENV === "production";
    const displayPhone = isProduction ? maskPhone(normalized) : normalized;

    if (!isTestMode(env)) {
      console.info(
        `[MARRA SMS][log] to=${displayPhone} category=${message.category}`
      );
    }

    const record: DeliveredSmsRecord = {
      ...message,
      to: displayPhone,
      id,
      transport: "log",
      sentAt,
    };
    const outbox = getDevSmsOutbox() as DeliveredSmsRecord[];
    outbox.push(record);
    if (outbox.length > 200) {
      outbox.splice(0, outbox.length - 200);
    }
    return record;
  }

  let token = await getEskizToken(env);
  let result = await sendViaEskiz(token, normalized, message.text, env);

  if (result.status === 401) {
    // Token expired or revoked: force a fresh login and retry exactly once.
    clearEskizTokenCache();
    token = await loginEskiz(env);
    result = await sendViaEskiz(token, normalized, message.text, env);
  }

  if (!result.ok) {
    throw new Error(`Eskiz SMS delivery failed with HTTP ${result.status}`);
  }

  return {
    ...message,
    to: normalized,
    id,
    transport: "eskiz",
    sentAt,
  };
}
