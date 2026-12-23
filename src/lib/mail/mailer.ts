import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  category:
    | "invitation"
    | "password_reset"
    | "application_submitted"
    | "application_reviewed"
    | "challenge_created"
    | "challenge_accepted";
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

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function getAppBaseUrl(
  request?: Request,
  env: NodeJS.ProcessEnv = process.env
): string {
  const configured = env.APP_URL?.trim() || env.BSL_APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // fall through to validation below
    }
    throw new Error("APP_URL must be a valid http:// or https:// origin");
  }

  const vercelHost =
    env.VERCEL_BRANCH_URL?.trim() || env.VERCEL_URL?.trim();
  if (vercelHost) {
    const candidate = vercelHost.startsWith("http")
      ? vercelHost
      : `https://${vercelHost}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }

  // Only allow request-derived origin for local loopback / non-production / demo environments
  // to prevent Host header poisoning on password reset and invitation links in production.
  if (request) {
    try {
      const u = new URL(request.url);
      const isLoopback = LOOPBACK_HOSTS.has(u.hostname.toLowerCase());
      const allowDynamic =
        isLoopback ||
        env.NODE_ENV !== "production" ||
        env.BSL_DEMO_MODE === "true";
      if (allowDynamic && (u.protocol === "http:" || u.protocol === "https:")) {
        return u.origin;
      }
    } catch {
      // fall through
    }
  }

  if (env.NODE_ENV === "production" && env.BSL_DEMO_MODE !== "true") {
    throw new Error(
      "APP_URL must be explicitly configured in production to prevent Host header injection"
    );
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

const LOGO_CID = "marra-logo";

/**
 * The official app icon (it has its own dark background, so it reads in light
 * and dark mail apps). Attached rather than linked: a linked image would not
 * load while the free server is asleep. Without the file the mail still goes.
 */
function getLogoAttachments() {
  const file = path.join(process.cwd(), "public", "brand", "marra-app-icon-512.png");
  return fs.existsSync(file)
    ? [{ filename: "marra.png", path: file, cid: LOGO_CID }]
    : [];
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
    const requireTLS =
      !secure && env.SMTP_IGNORE_TLS?.trim().toLowerCase() !== "true";
    const user = env.SMTP_USER?.trim();
    const pass = env.SMTP_PASS?.trim();
    const from =
      env.SMTP_FROM?.trim() || "MARRA <noreply@marraapp.uz>";

    if (!host) {
      throw new Error(
        "MAIL_TRANSPORT=smtp requires SMTP_HOST (and optional SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM)"
      );
    }

    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure,
      requireTLS,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: user && pass ? { user, pass } : undefined,
    });

    const attachments = getLogoAttachments();
    const logoHtml = attachments.length
      ? `<img src="cid:${LOGO_CID}" width="56" height="56" alt="MARRA" style="display: block; margin-bottom: 16px;">`
      : "";

    await transporter.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: logoHtml + message.html,
      attachments,
    });

    return {
      ...message,
      id,
      transport: "smtp",
      sentAt,
    };
  }

  // Fail closed in real production so one-time invitation/reset tokens are never written to disk/memory sink
  if (env.NODE_ENV === "production" && env.BSL_DEMO_MODE !== "true") {
    throw new Error(
      "MAIL_TRANSPORT=smtp must be configured in production when BSL_DEMO_MODE is disabled"
    );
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

  if (env.BSL_MAIL_SINK_DISABLE_DISK !== "true" && env.VERCEL !== "1") {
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
  const expiresLocal = `${formatMarraDateTime(params.expiresAt)} (Ташкент)`;

  const text = [
    `Здравствуйте, ${params.fullName}!`,
    "",
    `Вас пригласили на платформу MARRA с ролью ${params.roleCode}${params.bankName ? ` (${params.bankName})` : ""}.`,
    `Для активации аккаунта перейдите по одноразовой ссылке:`,
    params.inviteUrl,
    "",
    `Ссылка действительна до: ${expiresLocal}`,
    "Если вы не ожидали это письмо, просто проигнорируйте его.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Приглашение в MARRA</h2>
      <p>Здравствуйте, <strong>${safeName}</strong>!</p>
      <p>Вам выдан доступ на платформу спортивных соревнований MARRA с ролью <strong>${safeRole}</strong>${safeBank ? ` (${safeBank})` : ""}.</p>
      <p style="margin: 20px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #E10600; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Активировать аккаунт
        </a>
      </p>
      <p style="font-size: 13px; color: #4b5563;">Одноразовая ссылка действительна до ${escapeHtml(expiresLocal)}.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: "Приглашение в MARRA — платформу спортивных соревнований",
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
  const expiresLocal = `${formatMarraDateTime(params.expiresAt)} (Ташкент)`;

  const text = [
    `Здравствуйте, ${params.fullName}!`,
    "",
    "Поступил запрос на сброс пароля для вашего аккаунта MARRA.",
    "Перейдите по одноразовой ссылке для установки нового пароля:",
    params.resetUrl,
    "",
    `Ссылка действительна 60 минут (до ${expiresLocal}).`,
    "После смены пароля все активные сессии будут автоматически завершены.",
    "Если вы не запрашивали сброс пароля, проигнорируйте это письмо.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Сброс пароля — MARRA</h2>
      <p>Здравствуйте, <strong>${safeName}</strong>!</p>
      <p>Для установки нового пароля перейдите по одноразовой ссылке ниже:</p>
      <p style="margin: 20px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #E10600; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Установить новый пароль
        </a>
      </p>
      <p style="font-size: 13px; color: #4b5563;">Ссылка действует 60 минут (до ${escapeHtml(expiresLocal)}). После смены пароля все активные сессии будут завершены.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: "Сброс пароля — MARRA",
    text,
    html,
    category: "password_reset",
    meta: {
      resetUrl: params.resetUrl,
    },
  });
}

function formatMarraDateTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const ORGANIZATION_TYPE_LABELS: Record<string, string> = {
  UNIVERSITY: "Университет",
  CORPORATE: "Корпоративная организация",
  SCHOOL: "Школа",
};

export async function sendApplicationSubmittedEmail(params: {
  to: string;
  applicantName: string;
  organizationName: string;
  organizationType: string;
  applicationId: string;
  city: string;
  /** One-time link proving the applicant owns this address. */
  confirmUrl: string;
  confirmExpiresAt: Date;
  /** True when the admin re-sends the link for an existing application. */
  resend?: boolean;
}): Promise<DeliveredEmailRecord> {
  const safeName = escapeHtml(params.applicantName);
  const safeOrg = escapeHtml(params.organizationName);
  const typeLabel =
    ORGANIZATION_TYPE_LABELS[params.organizationType] ?? params.organizationType;
  const safeType = escapeHtml(typeLabel);
  const safeCity = escapeHtml(params.city);
  const safeUrl = escapeHtml(params.confirmUrl);
  const expiresLocal = formatMarraDateTime(params.confirmExpiresAt);

  const text = [
    `Здравствуйте, ${params.applicantName}!`,
    "",
    `Заявка на регистрацию организации «${params.organizationName}» на платформе MARRA получена.`,
    `Тип организации: ${typeLabel}`,
    `Город: ${params.city}`,
    `Номер заявки: ${params.applicationId}`,
    "",
    "Подтвердите, что это ваша почта — без этого заявку нельзя одобрить:",
    params.confirmUrl,
    `Ссылка действует до ${expiresLocal} (Ташкент).`,
    "",
    "Статус заявки: на рассмотрении. Мы уведомим вас по email и SMS после проверки.",
    "Если вы не отправляли заявку, просто проигнорируйте это письмо: без подтверждения она не будет одобрена.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Подтвердите почту — заявка в MARRA</h2>
      <p>Здравствуйте, <strong>${safeName}</strong>!</p>
      <p>Мы получили заявку организации <strong>${safeOrg}</strong> на платформе MARRA.</p>
      <p>Подтвердите, что это ваша почта. Без этого заявку нельзя одобрить.</p>
      <p style="margin: 20px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #E10600; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Подтвердить почту
        </a>
      </p>
      <p style="font-size: 13px; color: #4b5563;">Ссылка действует до ${escapeHtml(expiresLocal)} (Ташкент).</p>
      <table style="font-size: 14px; color: #374151; margin: 16px 0;">
        <tr><td style="padding: 2px 12px 2px 0;">Тип:</td><td>${safeType}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Город:</td><td>${safeCity}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Номер заявки:</td><td>${escapeHtml(params.applicationId)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Статус:</td><td><strong>На рассмотрении</strong></td></tr>
      </table>
      <p>Мы уведомим вас по email и SMS после проверки заявки.</p>
      <p style="font-size: 13px; color: #4b5563;">Если вы не отправляли заявку, просто проигнорируйте это письмо: без подтверждения она не будет одобрена.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: params.resend
      ? "Подтвердите почту — заявка в MARRA"
      : "Заявка в MARRA получена — подтвердите почту",
    text,
    html,
    category: "application_submitted",
    meta: {
      applicationId: params.applicationId,
      organizationName: params.organizationName,
      confirmUrl: params.confirmUrl,
    },
  });
}

export async function sendApplicationReviewedEmail(params: {
  to: string;
  applicantName: string;
  organizationName: string;
  decision: "APPROVED" | "REJECTED";
  reviewNotes?: string | null;
}): Promise<DeliveredEmailRecord> {
  const safeName = escapeHtml(params.applicantName);
  const safeOrg = escapeHtml(params.organizationName);
  const approved = params.decision === "APPROVED";
  const notes = params.reviewNotes?.trim();
  const safeNotes = notes ? escapeHtml(notes) : null;

  const text = approved
    ? [
        `Здравствуйте, ${params.applicantName}!`,
        "",
        `Заявка организации «${params.organizationName}» одобрена.`,
        "Доступ к платформе MARRA активирован.",
        "",
        "Пожалуйста, проверьте данные профиля в личном кабинете.",
      ].join("\n")
    : [
        `Здравствуйте, ${params.applicantName}!`,
        "",
        `К сожалению, заявка организации «${params.organizationName}» была отклонена.`,
        notes ? `Комментарий проверяющего: ${notes}` : "",
        "",
        "Вы можете отправить новую заявку после устранения замечаний или связаться с поддержкой MARRA.",
      ]
        .filter((line) => line !== "")
        .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">${
        approved ? "Заявка одобрена — MARRA" : "Решение по заявке — MARRA"
      }</h2>
      <p>Здравствуйте, <strong>${safeName}</strong>!</p>
      <p>${
        approved
          ? `Заявка организации <strong>${safeOrg}</strong> одобрена. Доступ к платформе MARRA активирован.`
          : `К сожалению, заявка организации <strong>${safeOrg}</strong> была отклонена.`
      }</p>
      ${
        !approved && safeNotes
          ? `<p style="padding: 12px; background: #f3f4f6; border-left: 3px solid #E10600;"><strong>Комментарий:</strong> ${safeNotes}</p>`
          : ""
      }
      ${
        !approved
          ? "<p>Вы можете отправить новую заявку после устранения замечаний или связаться с поддержкой MARRA.</p>"
          : ""
      }
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: approved
      ? "Заявка в MARRA одобрена"
      : "Решение по заявке в MARRA",
    text,
    html,
    category: "application_reviewed",
    meta: {
      decision: params.decision,
      organizationName: params.organizationName,
    },
  });
}

export async function sendAdminApplicationAlertEmail(params: {
  to: string;
  applicationId: string;
  organizationName: string;
  organizationType: string;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string;
  city: string;
}): Promise<DeliveredEmailRecord> {
  const typeLabel =
    ORGANIZATION_TYPE_LABELS[params.organizationType] ?? params.organizationType;

  const text = [
    "Новая заявка на регистрацию организации в MARRA.",
    "",
    `Организация: ${params.organizationName} (${typeLabel})`,
    `Город: ${params.city}`,
    `Заявитель: ${params.applicantName}`,
    `Email: ${params.applicantEmail}`,
    `Телефон: ${params.applicantPhone}`,
    `ID заявки: ${params.applicationId}`,
    "",
    "Откройте панель администратора MARRA для проверки заявки.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Новая заявка организации</h2>
      <table style="font-size: 14px; color: #374151;">
        <tr><td style="padding: 2px 12px 2px 0;">Организация:</td><td><strong>${escapeHtml(params.organizationName)}</strong></td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Тип:</td><td>${escapeHtml(typeLabel)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Город:</td><td>${escapeHtml(params.city)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Заявитель:</td><td>${escapeHtml(params.applicantName)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Email:</td><td>${escapeHtml(params.applicantEmail)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Телефон:</td><td>${escapeHtml(params.applicantPhone)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">ID заявки:</td><td>${escapeHtml(params.applicationId)}</td></tr>
      </table>
      <p style="margin-top: 16px;">Откройте панель администратора MARRA для проверки заявки.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: `MARRA: новая заявка — ${params.organizationName}`,
    text,
    html,
    category: "application_submitted",
    meta: {
      applicationId: params.applicationId,
      organizationName: params.organizationName,
    },
  });
}

export async function sendChallengeCreatedEmail(params: {
  to: string;
  recipientName: string;
  challengerOrganizationName: string;
  challengerTeamName: string;
  opponentOrganizationName: string;
  disciplineName: string;
  proposedAt: string;
  venue?: string | null;
  isRated: boolean;
}): Promise<DeliveredEmailRecord> {
  const proposed = formatMarraDateTime(params.proposedAt);

  const text = [
    `Здравствуйте, ${params.recipientName}!`,
    "",
    `Организация «${params.challengerOrganizationName}» (команда «${params.challengerTeamName}») вызывает «${params.opponentOrganizationName}» на матч.`,
    `Вид спорта или олимпиада: ${params.disciplineName}`,
    `Предлагаемая дата: ${proposed} (Ташкент)`,
    params.venue ? `Место: ${params.venue}` : "",
    `Тип матча: ${params.isRated ? "рейтинговый" : "товарищеский"}`,
    "",
    "Откройте раздел «Вызовы» в MARRA, чтобы принять или отклонить вызов.",
  ]
    .filter((line) => line !== "")
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Новый вызов на матч</h2>
      <p>Здравствуйте, <strong>${escapeHtml(params.recipientName)}</strong>!</p>
      <p>Организация <strong>${escapeHtml(params.challengerOrganizationName)}</strong> (команда «${escapeHtml(params.challengerTeamName)}») вызывает <strong>${escapeHtml(params.opponentOrganizationName)}</strong>.</p>
      <table style="font-size: 14px; color: #374151; margin: 16px 0;">
        <tr><td style="padding: 2px 12px 2px 0;">Вид спорта или олимпиада:</td><td>${escapeHtml(params.disciplineName)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Дата:</td><td>${escapeHtml(proposed)} (Ташкент)</td></tr>
        ${params.venue ? `<tr><td style="padding: 2px 12px 2px 0;">Место:</td><td>${escapeHtml(params.venue)}</td></tr>` : ""}
        <tr><td style="padding: 2px 12px 2px 0;">Тип:</td><td>${params.isRated ? "Рейтинговый" : "Товарищеский"}</td></tr>
      </table>
      <p>Откройте раздел «Вызовы» в MARRA, чтобы принять или отклонить вызов.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: `MARRA: вызов на матч от «${params.challengerOrganizationName}»`,
    text,
    html,
    category: "challenge_created",
    meta: {
      challengerOrganizationName: params.challengerOrganizationName,
      disciplineName: params.disciplineName,
    },
  });
}

export async function sendChallengeAcceptedEmail(params: {
  to: string;
  recipientName: string;
  challengerOrganizationName: string;
  opponentOrganizationName: string;
  disciplineName: string;
  proposedAt: string;
  venue?: string | null;
  isRated: boolean;
  matchId: string;
}): Promise<DeliveredEmailRecord> {
  const proposed = formatMarraDateTime(params.proposedAt);

  const text = [
    `Здравствуйте, ${params.recipientName}!`,
    "",
    `Организация «${params.opponentOrganizationName}» приняла ваш вызов на матч.`,
    `Вид спорта или олимпиада: ${params.disciplineName}`,
    `Дата: ${proposed} (Ташкент)`,
    params.venue ? `Место: ${params.venue}` : "",
    `Тип матча: ${params.isRated ? "рейтинговый" : "товарищеский"}`,
    `ID матча: ${params.matchId}`,
    "",
    "Матч создан и доступен в расписании MARRA.",
  ]
    .filter((line) => line !== "")
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111827; max-width: 560px; line-height: 1.55;">
      <h2 style="margin-bottom: 12px;">Вызов принят — матч создан</h2>
      <p>Здравствуйте, <strong>${escapeHtml(params.recipientName)}</strong>!</p>
      <p>Организация <strong>${escapeHtml(params.opponentOrganizationName)}</strong> приняла вызов от <strong>${escapeHtml(params.challengerOrganizationName)}</strong>.</p>
      <table style="font-size: 14px; color: #374151; margin: 16px 0;">
        <tr><td style="padding: 2px 12px 2px 0;">Вид спорта или олимпиада:</td><td>${escapeHtml(params.disciplineName)}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">Дата:</td><td>${escapeHtml(proposed)} (Ташкент)</td></tr>
        ${params.venue ? `<tr><td style="padding: 2px 12px 2px 0;">Место:</td><td>${escapeHtml(params.venue)}</td></tr>` : ""}
        <tr><td style="padding: 2px 12px 2px 0;">Тип:</td><td>${params.isRated ? "Рейтинговый" : "Товарищеский"}</td></tr>
        <tr><td style="padding: 2px 12px 2px 0;">ID матча:</td><td>${escapeHtml(params.matchId)}</td></tr>
      </table>
      <p>Матч создан и доступен в расписании MARRA.</p>
    </div>
  `.trim();

  return sendMail({
    to: params.to,
    subject: `MARRA: вызов принят — «${params.opponentOrganizationName}»`,
    text,
    html,
    category: "challenge_accepted",
    meta: {
      opponentOrganizationName: params.opponentOrganizationName,
      matchId: params.matchId,
    },
  });
}
