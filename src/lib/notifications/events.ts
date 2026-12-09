import { after } from "next/server";
import { withAuthSystemTransaction } from "@/lib/db/client";
import {
  sendAdminApplicationAlertEmail,
  sendApplicationReviewedEmail,
  sendApplicationSubmittedEmail,
  sendChallengeAcceptedEmail,
  sendChallengeCreatedEmail,
} from "@/lib/mail/mailer";
import { sendSms } from "@/lib/notifications/sms";

/**
 * Every external gateway call is bounded. Combined with `after()` and
 * `Promise.allSettled`, this guarantees notification failures never delay or
 * fail the primary API response on Vercel serverless.
 */
export const NOTIFICATION_TIMEOUT_MS = 3500;

interface ManagerContact {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
}

const pendingDeliveries = new Set<Promise<unknown>>();

function errorCode(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: string }).code;
    return code ?? error.name ?? "NOTIFICATION_ERROR";
  }
  return "NOTIFICATION_ERROR";
}

function withTimeout<T>(
  promise: Promise<T>,
  label: string,
  timeoutMs = NOTIFICATION_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
      timeoutMs
    );
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function track<T>(promise: Promise<T>): Promise<T> {
  pendingDeliveries.add(promise);
  void promise.finally(() => pendingDeliveries.delete(promise));
  return promise;
}

/**
 * Starts background delivery without awaiting it. Inside a Next.js request
 * `after()` keeps the invocation alive until the task settles; outside a
 * request context (Vitest, scripts) we fall back to a tracked fire-and-forget
 * promise so tests can await `flushNotificationDelivery()`.
 */
function scheduleInBackground(run: () => Promise<void>): void {
  let started: Promise<void> | null = null;
  const start = (): Promise<void> => {
    if (!started) {
      started = track(
        (async () => {
          try {
            await run();
          } catch (error) {
            console.error("[MARRA Notification Error]", {
              code: errorCode(error),
            });
          }
        })()
      );
    }
    return started;
  };

  try {
    after(start);
  } catch {
    // `after()` throws outside a Next.js request scope (e.g. Vitest).
    void start();
  }
}

/**
 * Awaits every in-flight notification. Intended for tests and graceful shutdown
 * scripts; API routes must never call this.
 */
export async function flushNotificationDelivery(): Promise<void> {
  while (pendingDeliveries.size > 0) {
    await Promise.allSettled([...pendingDeliveries]);
  }
}

async function deliverAll(
  tasks: Array<() => Promise<unknown>>
): Promise<void> {
  await Promise.allSettled(
    tasks.map((task) => withTimeout(task(), "notification delivery"))
  );
}

async function resolveOrganizationManagers(
  organizationId: string
): Promise<ManagerContact[]> {
  return withAuthSystemTransaction(async (tx) => {
    const res = await tx.query<{
      id: string;
      email: string;
      full_name: string;
      phone: string | null;
    }>(
      `SELECT u.id, u.email, u.full_name, u.phone
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.organization_id = $1
         AND r.code = 'ORG_MANAGER'
         AND u.is_active = TRUE
       ORDER BY u.created_at ASC`,
      [organizationId]
    );
    return res.rows;
  });
}

interface ChallengeContext {
  challengerOrganizationName: string;
  opponentOrganizationName: string;
  challengerTeamName: string;
  opponentTeamName: string | null;
  disciplineName: string;
}

async function loadChallengeContext(params: {
  challengerOrgId: string;
  opponentOrgId: string;
  challengerTeamId: string;
  opponentTeamId?: string | null;
  disciplineId: string;
}): Promise<ChallengeContext> {
  return withAuthSystemTransaction(async (tx) => {
    const orgRes = await tx.query<{ id: string; name: string }>(
      "SELECT id, name FROM organizations WHERE id = ANY($1::uuid[])",
      [[params.challengerOrgId, params.opponentOrgId]]
    );
    const orgNames = new Map(orgRes.rows.map((row) => [row.id, row.name]));

    const teamIds = [params.challengerTeamId, params.opponentTeamId].filter(
      (id): id is string => Boolean(id)
    );
    const teamRes = await tx.query<{ id: string; name: string }>(
      "SELECT id, name FROM teams WHERE id = ANY($1::uuid[])",
      [teamIds]
    );
    const teamNames = new Map(teamRes.rows.map((row) => [row.id, row.name]));

    const disciplineRes = await tx.query<{ name_ru: string }>(
      "SELECT name_ru FROM disciplines WHERE id = $1",
      [params.disciplineId]
    );

    return {
      challengerOrganizationName:
        orgNames.get(params.challengerOrgId) ?? "Организация",
      opponentOrganizationName:
        orgNames.get(params.opponentOrgId) ?? "Организация",
      challengerTeamName:
        teamNames.get(params.challengerTeamId) ?? "Команда",
      opponentTeamName: params.opponentTeamId
        ? (teamNames.get(params.opponentTeamId) ?? null)
        : null,
      disciplineName: disciplineRes.rows[0]?.name_ru ?? "Вид спорта или олимпиада",
    };
  });
}

export interface ApplicationSubmittedNotification {
  applicationId: string;
  organizationName: string;
  organizationType: string;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string;
  city: string;
  /** One-time "confirm your email" link; approval waits for it. */
  confirmUrl: string;
  confirmExpiresAt: Date;
}

/**
 * New organization application: confirmation to the applicant + optional
 * `NOTIFY_ADMIN_*` alert. Never blocks or fails `POST /api/bank-applications`.
 */
export function notifyApplicationSubmitted(
  params: ApplicationSubmittedNotification
): void {
  scheduleInBackground(async () => {
    const tasks: Array<() => Promise<unknown>> = [
      () =>
        sendApplicationSubmittedEmail({
          to: params.applicantEmail,
          applicantName: params.applicantName,
          organizationName: params.organizationName,
          organizationType: params.organizationType,
          applicationId: params.applicationId,
          city: params.city,
          confirmUrl: params.confirmUrl,
          confirmExpiresAt: params.confirmExpiresAt,
        }),
      () =>
        sendSms({
          to: params.applicantPhone,
          category: "application_submitted",
          text: `MARRA: заявка организации «${params.organizationName}» получена и находится на рассмотрении.`,
          meta: { applicationId: params.applicationId },
        }),
    ];

    const adminEmail = process.env.NOTIFY_ADMIN_EMAIL?.trim();
    if (adminEmail) {
      tasks.push(() =>
        sendAdminApplicationAlertEmail({
          to: adminEmail,
          applicationId: params.applicationId,
          organizationName: params.organizationName,
          organizationType: params.organizationType,
          applicantName: params.applicantName,
          applicantEmail: params.applicantEmail,
          applicantPhone: params.applicantPhone,
          city: params.city,
        })
      );
    }

    const adminPhone = process.env.NOTIFY_ADMIN_PHONE?.trim();
    if (adminPhone) {
      tasks.push(() =>
        sendSms({
          to: adminPhone,
          category: "admin_alert",
          text: `MARRA: новая заявка «${params.organizationName}» (${params.city}). Проверьте панель администратора.`,
          meta: { applicationId: params.applicationId },
        })
      );
    }

    await deliverAll(tasks);
  });
}

export interface ApplicationReviewedNotification {
  decision: "APPROVED" | "REJECTED";
  organizationName: string;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string;
  reviewNotes?: string | null;
}

/**
 * Review decision:
 * - APPROVED: SMS only. The onboarding/invite email is already delivered by the
 *   admin flow, so sending another email here would duplicate it.
 * - REJECTED: Email + SMS so the applicant understands the outcome.
 */
export function notifyApplicationReviewed(
  params: ApplicationReviewedNotification
): void {
  scheduleInBackground(async () => {
    const approved = params.decision === "APPROVED";

    if (approved) {
      await deliverAll([
        () =>
          sendSms({
            to: params.applicantPhone,
            category: "application_reviewed",
            text: `MARRA: заявка организации «${params.organizationName}» одобрена. Доступ активирован.`,
          }),
      ]);
      return;
    }

    await deliverAll([
      () =>
        sendApplicationReviewedEmail({
          to: params.applicantEmail,
          applicantName: params.applicantName,
          organizationName: params.organizationName,
          decision: "REJECTED",
          reviewNotes: params.reviewNotes,
        }),
      () =>
        sendSms({
          to: params.applicantPhone,
          category: "application_reviewed",
          text: `MARRA: заявка организации «${params.organizationName}» отклонена. Подробности — в письме на ${params.applicantEmail}.`,
        }),
    ]);
  });
}

export interface ChallengeCreatedNotification {
  challengeId: string;
  challengerOrgId: string;
  challengerTeamId: string;
  opponentOrgId: string;
  disciplineId: string;
  proposedAt: string;
  venue?: string | null;
  isRated: boolean;
}

/**
 * Challenge created: Email + SMS to the challenged organization's managers.
 */
export function notifyChallengeCreated(
  params: ChallengeCreatedNotification
): void {
  scheduleInBackground(async () => {
    // Keep transactions sequential: PGlite exposes a single connection and
    // concurrent BEGIN blocks would violate its transaction model.
    const managers = await resolveOrganizationManagers(params.opponentOrgId);
    const context = await loadChallengeContext({
      challengerOrgId: params.challengerOrgId,
      opponentOrgId: params.opponentOrgId,
      challengerTeamId: params.challengerTeamId,
      disciplineId: params.disciplineId,
    });

    const tasks: Array<() => Promise<unknown>> = [];
    for (const manager of managers) {
      if (manager.email) {
        tasks.push(() =>
          sendChallengeCreatedEmail({
            to: manager.email,
            recipientName: manager.full_name,
            challengerOrganizationName: context.challengerOrganizationName,
            challengerTeamName: context.challengerTeamName,
            opponentOrganizationName: context.opponentOrganizationName,
            disciplineName: context.disciplineName,
            proposedAt: params.proposedAt,
            venue: params.venue,
            isRated: params.isRated,
          })
        );
      }
      if (manager.phone) {
        tasks.push(() =>
          sendSms({
            to: manager.phone,
            category: "challenge_created",
            text: `MARRA: новый вызов от «${context.challengerOrganizationName}» (${context.disciplineName}). Откройте раздел «Вызовы».`,
            meta: { challengeId: params.challengeId },
          })
        );
      }
    }

    await deliverAll(tasks);
  });
}

export interface ChallengeAcceptedNotification {
  challengeId: string;
  challengerOrgId: string;
  opponentOrgId: string;
  challengerTeamId: string;
  opponentTeamId: string;
  disciplineId: string;
  proposedAt: string;
  venue?: string | null;
  isRated: boolean;
  matchId: string;
}

/**
 * Challenge accepted: Email + SMS to the initiator organization's managers.
 */
export function notifyChallengeAccepted(
  params: ChallengeAcceptedNotification
): void {
  scheduleInBackground(async () => {
    const managers = await resolveOrganizationManagers(params.challengerOrgId);
    const context = await loadChallengeContext({
      challengerOrgId: params.challengerOrgId,
      opponentOrgId: params.opponentOrgId,
      challengerTeamId: params.challengerTeamId,
      opponentTeamId: params.opponentTeamId,
      disciplineId: params.disciplineId,
    });

    const tasks: Array<() => Promise<unknown>> = [];
    for (const manager of managers) {
      if (manager.email) {
        tasks.push(() =>
          sendChallengeAcceptedEmail({
            to: manager.email,
            recipientName: manager.full_name,
            challengerOrganizationName: context.challengerOrganizationName,
            opponentOrganizationName: context.opponentOrganizationName,
            disciplineName: context.disciplineName,
            proposedAt: params.proposedAt,
            venue: params.venue,
            isRated: params.isRated,
            matchId: params.matchId,
          })
        );
      }
      if (manager.phone) {
        tasks.push(() =>
          sendSms({
            to: manager.phone,
            category: "challenge_accepted",
            text: `MARRA: «${context.opponentOrganizationName}» приняла ваш вызов (${context.disciplineName}). Матч создан.`,
            meta: { challengeId: params.challengeId, matchId: params.matchId },
          })
        );
      }
    }

    await deliverAll(tasks);
  });
}
