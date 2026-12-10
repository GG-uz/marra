import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { hashPassword, hashToken } from "@/lib/auth/password";
import { reviewBankApplicationTx } from "@/lib/db/tournament-ops";
import { confirmApplicationEmail } from "@/lib/auth/application-email";
import { clearDevMailbox, getDevMailbox } from "@/lib/mail/mailer";
import { clearDevSmsOutbox, getDevSmsOutbox } from "@/lib/notifications/sms";
import {
  flushNotificationDelivery,
  notifyApplicationReviewed,
  notifyChallengeAccepted,
  notifyChallengeCreated,
} from "@/lib/notifications/events";
import { POST as submitOrgApplicationRoute } from "@/app/api/bank-applications/route";
import type { SessionUser } from "@/types/domain";

describe("MARRA notifications — non-blocking Email + SMS lifecycle", () => {
  let adminActor: SessionUser;
  let orgAId: string;
  let orgBId: string;
  let footballId: string;
  let teamAId: string;
  let teamBId: string;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    process.env.BSL_MAIL_SINK_DISABLE_DISK = "true";
    process.env.SMS_TRANSPORT = "log";
    delete process.env.MAIL_TRANSPORT;
    delete process.env.NOTIFY_ADMIN_EMAIL;
    delete process.env.NOTIFY_ADMIN_PHONE;
    await closeDb();
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    const managerRoleId = roleMap.get("ORG_MANAGER")!;

    const discRes = await query<{ id: string; slug: string }>(
      "SELECT id, slug FROM disciplines"
    );
    footballId = discRes.rows.find((d) => d.slug === "football")!.id;

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('notify-admin@marra.test', $1, 'Notify Admin', $2, TRUE, NOW()) RETURNING id`,
        [hashPassword("NotifyAdmin2026!"), roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    adminActor = {
      id: adminId,
      email: "notify-admin@marra.test",
      fullName: "Notify Admin",
      role: "SUPER_ADMIN",
      organizationId: null,
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };

    const insertOrg = async (name: string, slug: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO organizations (name, short_name, slug, type, city, status, verified_at, verified_by)
           VALUES ($1, $2, $3, 'CORPORATE', 'Tashkent', 'VERIFIED', NOW(), $4) RETURNING id`,
          [name, slug.slice(0, 6).toUpperCase(), slug, adminId]
        )
      ).rows[0]!.id;

    orgAId = await insertOrg("Alpha Corp", "notify-alpha");
    orgBId = await insertOrg("Beta Bank", "notify-beta");

    const insertManager = async (params: {
      email: string;
      phone: string;
      name: string;
      organizationId: string;
    }) =>
      query(
        `INSERT INTO users (email, password_hash, full_name, phone, role_id, organization_id, is_active, email_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, NOW())`,
        [
          params.email,
          hashPassword("NotifyManager2026!"),
          params.name,
          params.phone,
          managerRoleId,
          params.organizationId,
        ]
      );

    await insertManager({
      email: "manager.alpha@marra.test",
      phone: "+998901112233",
      name: "Alpha Manager",
      organizationId: orgAId,
    });
    await insertManager({
      email: "manager.beta@marra.test",
      phone: "+998935554433",
      name: "Beta Manager",
      organizationId: orgBId,
    });

    await query(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ('Notifications 2026', 'notify-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)`
    );

    teamAId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, is_active)
         VALUES ($1, $2, 'Alpha FC', 'AFC', TRUE) RETURNING id`,
        [orgAId, footballId]
      )
    ).rows[0]!.id;

    teamBId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, is_active)
         VALUES ($1, $2, 'Beta FC', 'BFC', TRUE) RETURNING id`,
        [orgBId, footballId]
      )
    ).rows[0]!.id;
  });

  beforeEach(() => {
    clearDevMailbox();
    clearDevSmsOutbox();
  });

  afterAll(async () => {
    delete process.env.BSL_MAIL_SINK_DISABLE_DISK;
    delete process.env.SMS_TRANSPORT;
    delete process.env.NOTIFY_ADMIN_EMAIL;
    delete process.env.NOTIFY_ADMIN_PHONE;
    await closeDb();
  });

  async function submitApplication(email: string, orgName: string) {
    const request = new Request("http://localhost:3000/api/bank-applications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Host: "localhost:3000",
      },
      body: JSON.stringify({
        organizationType: "CORPORATE",
        bankName: orgName,
        shortName: "NTF",
        city: "Tashkent",
        applicantName: "Notification Applicant",
        applicantEmail: email,
        applicantPhone: "+998901234567",
        applicantTitle: "Sports Lead",
        password: "NotifyPassword2026!",
        acceptedLegal: true,
      }),
    });
    const response = await submitOrgApplicationRoute(request);
    expect(response.status).toBe(201);
    return (await response.json()) as { id: string; status: string };
  }

  it("dispatches applicant confirmation + admin alert without blocking the HTTP response", async () => {
    process.env.NOTIFY_ADMIN_EMAIL = "notify-admin@marraapp.uz";
    process.env.NOTIFY_ADMIN_PHONE = "+998909998877";

    const created = await submitApplication(
      "applicant.notify@marra.test",
      "Notify Submitted LLC"
    );
    await flushNotificationDelivery();

    const mail = getDevMailbox();
    expect(mail).toHaveLength(2);
    expect(mail.map((m) => m.to).sort()).toEqual([
      "applicant.notify@marra.test",
      "notify-admin@marraapp.uz",
    ]);
    const applicantMail = mail.find(
      (m) => m.to === "applicant.notify@marra.test"
    )!;
    expect(applicantMail.category).toBe("application_submitted");
    expect(applicantMail.subject).toContain("MARRA");
    expect(applicantMail.meta?.applicationId).toBe(created.id);

    // Only the operator's own phone: no SMS to the applicant's unverified number.
    const sms = getDevSmsOutbox();
    expect(sms.map((s) => s.to)).toEqual(["+998909998877"]);

    delete process.env.NOTIFY_ADMIN_EMAIL;
    delete process.env.NOTIFY_ADMIN_PHONE;
  });

  it("sends SMS only on approval (no duplicate email) and both Email + SMS on rejection", async () => {
    const approvedApp = await submitApplication(
      "approve.notify@marra.test",
      "Notify Approved Corp"
    );
    await flushNotificationDelivery();

    // The applicant email carries a one-time confirmation link.
    const confirmUrl = String(
      getDevMailbox().find((m) => m.to === "approve.notify@marra.test")?.meta?.confirmUrl ?? ""
    );
    expect(confirmUrl).toMatch(/\/confirm-email\/[a-f0-9]{64}$/);
    const token = confirmUrl.split("/").pop()!;

    // Approval is refused until the applicant proves they own the email.
    await expect(
      reviewBankApplicationTx({
        applicationId: approvedApp.id,
        decision: "APPROVED",
        reviewNotes: "Too early",
        actor: adminActor,
      })
    ).rejects.toThrow("Applicant email is not confirmed yet");

    expect(await confirmApplicationEmail("0".repeat(64))).toBe("invalid");
    expect(await confirmApplicationEmail("not-a-token")).toBe("invalid");
    expect(await confirmApplicationEmail(token)).toBe("confirmed");
    expect(await confirmApplicationEmail(token)).toBe("already");

    // The raw token is never stored, only its hash.
    const stored = await query<{ email_confirm_token_hash: string }>(
      "SELECT email_confirm_token_hash FROM organization_applications WHERE id = $1",
      [approvedApp.id]
    );
    expect(stored.rows[0]!.email_confirm_token_hash).not.toBe(token);

    clearDevMailbox();
    clearDevSmsOutbox();

    const approved = await reviewBankApplicationTx({
      applicationId: approvedApp.id,
      decision: "APPROVED",
      reviewNotes: "Approved by notification test",
      actor: adminActor,
    });
    expect(approved.status).toBe("APPROVED");

    notifyApplicationReviewed({
      decision: "APPROVED",
      organizationName: approved.organizationName,
      applicantName: approved.applicantName,
      applicantEmail: approved.applicantEmail,
      applicantPhone: approved.applicantPhone,
      reviewNotes: approved.reviewNotes,
    });
    await flushNotificationDelivery();

    // No duplicate email on approval; SMS is delivered on top of the invite email.
    expect(getDevMailbox()).toHaveLength(0);
    expect(getDevSmsOutbox()).toHaveLength(1);
    expect(getDevSmsOutbox()[0]!.to).toBe("+998901234567");

    const rejectedApp = await submitApplication(
      "reject.notify@marra.test",
      "Notify Rejected Corp"
    );
    await flushNotificationDelivery();
    clearDevMailbox();
    clearDevSmsOutbox();

    // An expired link does not confirm; a link of a reviewed application is dead.
    const staleToken = "a".repeat(64);
    await query(
      `UPDATE organization_applications
       SET email_confirm_token_hash = $2, email_confirm_expires_at = NOW() - INTERVAL '1 day'
       WHERE id = $1`,
      [rejectedApp.id, hashToken(staleToken)]
    );
    expect(await confirmApplicationEmail(staleToken)).toBe("expired");

    const rejected = await reviewBankApplicationTx({
      applicationId: rejectedApp.id,
      decision: "REJECTED",
      reviewNotes: "Incomplete license documents",
      actor: adminActor,
    });
    expect(rejected.status).toBe("REJECTED");
    await query(
      "UPDATE organization_applications SET email_confirm_expires_at = NOW() + INTERVAL '1 day' WHERE id = $1",
      [rejectedApp.id]
    );
    expect(await confirmApplicationEmail(staleToken)).toBe("invalid");

    notifyApplicationReviewed({
      decision: "REJECTED",
      organizationName: rejected.organizationName,
      applicantName: rejected.applicantName,
      applicantEmail: rejected.applicantEmail,
      applicantPhone: rejected.applicantPhone,
      reviewNotes: rejected.reviewNotes,
    });
    await flushNotificationDelivery();

    const mail = getDevMailbox();
    expect(mail).toHaveLength(1);
    expect(mail[0]!.category).toBe("application_reviewed");
    expect(mail[0]!.to).toBe("reject.notify@marra.test");
    expect(mail[0]!.text).toContain("отклонена");
    expect(getDevSmsOutbox()).toHaveLength(1);
  });

  it("notifies the challenged managers on challenge creation and the initiator managers on acceptance", async () => {
    notifyChallengeCreated({
      challengeId: "00000000-0000-4000-8000-000000000001",
      challengerOrgId: orgAId,
      challengerTeamId: teamAId,
      opponentOrgId: orgBId,
      disciplineId: footballId,
      proposedAt: "2026-12-01T14:00:00.000Z",
      venue: "Tashkent Arena",
      isRated: true,
    });
    await flushNotificationDelivery();

    let mail = getDevMailbox();
    expect(mail).toHaveLength(1);
    expect(mail[0]!.to).toBe("manager.beta@marra.test");
    expect(mail[0]!.category).toBe("challenge_created");
    expect(mail[0]!.text).toContain("Alpha Corp");
    expect(mail[0]!.text).toContain("Alpha FC");

    let sms = getDevSmsOutbox();
    expect(sms).toHaveLength(1);
    expect(sms[0]!.to).toBe("+998935554433");

    clearDevMailbox();
    clearDevSmsOutbox();

    notifyChallengeAccepted({
      challengeId: "00000000-0000-4000-8000-000000000001",
      challengerOrgId: orgAId,
      opponentOrgId: orgBId,
      challengerTeamId: teamAId,
      opponentTeamId: teamBId,
      disciplineId: footballId,
      proposedAt: "2026-12-01T14:00:00.000Z",
      venue: "Tashkent Arena",
      isRated: true,
      matchId: "00000000-0000-4000-8000-000000000002",
    });
    await flushNotificationDelivery();

    mail = getDevMailbox();
    expect(mail).toHaveLength(1);
    expect(mail[0]!.to).toBe("manager.alpha@marra.test");
    expect(mail[0]!.category).toBe("challenge_accepted");

    sms = getDevSmsOutbox();
    expect(sms).toHaveLength(1);
    expect(sms[0]!.to).toBe("+998901112233");
  });
});
