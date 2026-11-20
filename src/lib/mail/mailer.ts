import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  category: "invitation" | "password_reset";
  meta?: Record<string, string | null | undefined>;
}

export interface DeliveredEmailRecord extends OutgoingEmail {
  id: string;
  transport: "smtp" | "sink";
  sentAt: string;
}

const globalForMail = globalThis as unknown as {
  __bslDevMailbox?: DeliveredEmailRecord[];
};

function getMailboxArray(): DeliveredEmailRecord[] {
  return (globalForMail.__bslDevMailbox ??= []);
}

export function getDevMailbox(): readonly DeliveredEmailRecord[] {
  return getMailboxArray();
}

export function clearDevMailbox(): void {
  getMailboxArray().length = 0;
}

export function getMailSinkDir(): string {
  return (
    process.env.BSL_MAIL_SINK_DIR?.trim() ||
    path.join(process.cwd(), ".data", "mail-sink")
  );
}

export function isSmtpTransportEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return env.MAIL_TRANSPORT?.trim().toLowerCase() === "smtp";
}

export function getAppBaseUrl(request?: Request): string {
  const configured =
    process.env.APP_URL?.trim() || process.env.BSL_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (request) {
    try {
      const u = new URL(request.url);
      return `${u.protocol}//${u.host}`;
    } catch {
      // fall through
    }
  }
  return "http://127.0.0.1:3000";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendMail(
  message: OutgoingEmail,
  env: NodeJS.ProcessEnv = process.env
): Promise<DeliveredEmailRecord> {
  const id = crypto.randomUUID();
  const sentAt = new Date().toISOString();

  if (isSmtpTransportEnabled(env)) {
    const host = env.SMTP_HOST?.trim();
    const port = Number(env.SMTP_PORT?.trim() || "587");
    const secure = env.SMTP_SECURE?.trim().toLowerCase() === "true";
    const user = env.SMTP_USER?.trim();
    const pass = env.SMTP_PASS?.trim();
    const from =
      env.SMTP_FROM?.trim() || "Bank Sports League <noreply@bsl.local>";

    if (!host) {
      throw new Error(
        "MAIL_TRANSPORT=smtp requires SMTP_HOST (and optional SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM)"
      );
    }

    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure,
      auth: user && pass ? { user, pass } : undefined,
    });

    await transporter.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });

    return {
      ...message,
      id,
      transport: "smtp",
      sentAt,
    };
  }

  // Local development / testing mail sink (writes JSON envelopes to .data/mail-sink + memory ring)
  const record: DeliveredEmailRecord = {
    ...message,
    id,
    transport: "sink",
    sentAt,
  };

  const mailbox = getMailboxArray();
  mailbox.push(record);
  if (mailbox.length > 100) {
    mailbox.splice(0, mailbox.length - 100);
  }

  if (env.BSL_MAIL_SINK_DISABLE_DISK !== "true") {
    const dir = getMailSinkDir();
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${Date.now()}-${id.slice(0, 8)}.json`);
    fs.writeFileSync(filePath, JSON.stringify(record, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  return record;
}

export async function sendInvitationEmail(params: {
  to: string;
  fullName: string;
  roleCode: string;
  bankName?: string | null;
  inviteUrl: string;
  expiresAt: Date;
}): Promise<DeliveredEmailRecord> {
  const safeName = escapeHtml(params.fullName);
  const safeRole = escapeHtml(params.roleCode);
  const safeBank = params.bankName ? escapeHtml(params.bankName) : null;
  const safeUrl = escapeHtml(params.inviteUrl);
  const expiresIso = params.expiresAt.toISOString();

  const text = [
    `Здравствуйте, ${params.fullName}!`,
    "",
    `Вас пригласили в платформу Bank Sports League (BSL) с ролью ${params.roleCode}${params.bankName ? ` (${params.bankName})` : ""}.`,
    `Для активации аккаунта перейдите по одноразовой ссылке:`,
    params.inviteUrl,
    "",
    `Ссылка действительна до: ${expiresIso}`,
    "Если вы не ожидали это письмо, просто проигнорируйте его.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Приглашение в Bank Sports League (BSL)</h2>
      <p>Здравствуйте, <strong>${safeName}</strong>!</p>
      <p>Вам выдан доступ на платформу BSL с ролью <strong>${safeRole}</strong>${safeBank ? ` (${safeBank})` : ""}.</p>
      <p style="margin: 20px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #e11d38; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Активировать аккаунт
        </a>
      </p>
      <p style="font-size: 13px; color: #4b5563;">Одноразовая ссылка действительна до ${escapeHtml(expiresIso)}.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: "Приглашение в Bank Sports League (BSL)",
    text,
    html,
    category: "invitation",
    meta: {
      roleCode: params.roleCode,
      bankName: params.bankName ?? null,
      inviteUrl: params.inviteUrl,
    },
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
  expiresAt: Date;
}): Promise<DeliveredEmailRecord> {
  const safeName = escapeHtml(params.fullName);
  const safeUrl = escapeHtml(params.resetUrl);
  const expiresIso = params.expiresAt.toISOString();

  const text = [
    `Здравствуйте, ${params.fullName}!`,
    "",
    "Поступил запрос на сброс пароля для вашего аккаунта Bank Sports League (BSL).",
    "Перейдите по одноразовой ссылке для установки нового пароля:",
    params.resetUrl,
    "",
    `Ссылка действительна 60 минут (до ${expiresIso}).`,
    "После смены пароля все активные сессии будут автоматически завершены.",
    "Если вы не запрашивали сброс пароля, проигнорируйте это письмо.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Сброс пароля — Bank Sports League (BSL)</h2>
      <p>Здравствуйте, <strong>${safeName}</strong>!</p>
      <p>Для установки нового пароля перейдите по одноразовой ссылке ниже:</p>
      <p style="margin: 20px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #e11d38; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Установить новый пароль
        </a>
      </p>
      <p style="font-size: 13px; color: #4b5563;">Ссылка действует 60 минут (до ${escapeHtml(expiresIso)}). После смены пароля все активные сессии будут завершены.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: "Сброс пароля — Bank Sports League (BSL)",
    text,
    html,
    category: "password_reset",
    meta: {
      resetUrl: params.resetUrl,
    },
  });
}
