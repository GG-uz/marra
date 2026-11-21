import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/lib/auth/password";
import { createSession, getSessionUserByToken } from "@/lib/auth/session";
import {
  acceptInvitationTx,
  confirmPasswordResetTx,
  inspectInvitationToken,
  inspectPasswordResetToken,
  requestPasswordResetTx,
} from "@/lib/auth/onboarding";
import {
  clearDevMailbox,
  getDevMailbox,
  sendMail,
} from "@/lib/mail/mailer";
import { HttpError } from "@/lib/http";

describe("Account Onboarding — Invitations, Password Reset & Mailer", () => {
  let adminId: string;
  let organizerRoleId: string;
  let bankManagerRoleId: string;
  let bankId: string;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    process.env.BSL_MAIL_SINK_DISABLE_DISK = "true";
    delete process.env.MAIL_TRANSPORT;
    await closeDb();
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    organizerRoleId = roleMap.get("ORGANIZER")!;
    bankManagerRoleId = roleMap.get("BANK_MANAGER")!;

    adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('onb-admin@test.example', $1, 'Onb Admin', $2, TRUE, NOW()) RETURNING id`,
        [hashPassword("AdminSecret2026!"), roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    bankId = (
      await query<{ id: string }>(
        `INSERT INTO banks (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('Onboarding Bank', 'ONB', 'onboarding-bank', 'Tashkent', 'VERIFIED', NOW(), $1) RETURNING id`,
        [adminId]
      )
    ).rows[0]!.id;
  });

  beforeEach(() => {
    clearDevMailbox();
  });

  afterAll(async () => {
    delete process.env.BSL_MAIL_SINK_DISABLE_DISK;
    await closeDb();
  });

  it("handles valid, single-use, expired, and invalid invitation tokens securely", async () => {
    // 1. Invalid token
    expect(await inspectInvitationToken("short")).toEqual({ status: "invalid" });
    expect(await inspectInvitationToken(generateSecureToken(24))).toEqual({
      status: "invalid",
    });

    // 2. Expired token
    const expiredRaw = generateSecureToken(24);
    await query(
      `INSERT INTO invitations (email, full_name, role_id, token_hash, invited_by, expires_at)
       VALUES ('expired-org@test.example', 'Expired Org', $1, $2, $3, NOW() - INTERVAL '1 hour')`,
      [organizerRoleId, hashToken(expiredRaw), adminId]
    );
    expect(await inspectInvitationToken(expiredRaw)).toEqual({
      status: "expired",
    });
    await expect(
      acceptInvitationTx({ token: expiredRaw, password: "NewPassword123!" })
    ).rejects.toMatchObject({ statusCode: 410 });

    // 3. Valid invitation -> inspect -> accept -> session valid -> reuse blocked
    const validRaw = generateSecureToken(24);
    await query(
      `INSERT INTO invitations (email, full_name, role_id, bank_id, token_hash, invited_by, expires_at)
       VALUES ('rep-invite@test.example', 'Invited Manager', $1, $2, $3, $4, NOW() + INTERVAL '3 days')`,
      [bankManagerRoleId, bankId, hashToken(validRaw), adminId]
    );

    // Ensure raw token is NOT stored in DB
    const dbCheck = await query<{ token_hash: string }>(
      "SELECT token_hash FROM invitations WHERE email = 'rep-invite@test.example'"
    );
    expect(dbCheck.rows[0]?.token_hash).not.toBe(validRaw);
    expect(dbCheck.rows[0]?.token_hash).toBe(hashToken(validRaw));

    const inspected = await inspectInvitationToken(validRaw);
    expect(inspected).toMatchObject({
      status: "valid",
      email: "rep-invite@test.example",
      fullName: "Invited Manager",
      roleCode: "BANK_MANAGER",
      bankName: "Onboarding Bank",
    });

    const accepted = await acceptInvitationTx({
      token: validRaw,
      password: "InvitedPass2026!",
      phone: "+998901112233",
      ipAddress: "127.0.0.1",
    });
    expect(accepted.user.role).toBe("BANK_MANAGER");
    expect(accepted.user.bankId).toBe(bankId);

    const sessionUser = await getSessionUserByToken(accepted.session.token);
    expect(sessionUser?.email).toBe("rep-invite@test.example");

    // Token is now marked used and cannot be replayed
    expect(await inspectInvitationToken(validRaw)).toEqual({ status: "used" });
    await expect(
      acceptInvitationTx({ token: validRaw, password: "ReplayPass2026!" })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("prevents account enumeration, resets password, invalidates ALL existing sessions, and enforces single-use reset tokens", async () => {
    const email = "reset-target@test.example";
    const userId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, bank_id, is_active, email_verified_at)
         VALUES ($1, $2, 'Reset Target', $3, $4, TRUE, NOW()) RETURNING id`,
        [email, hashPassword("InitialPass2026!"), bankManagerRoleId, bankId]
      )
    ).rows[0]!.id;

    // Create two concurrent active sessions (e.g., laptop + phone)
    const sessionA = await createSession(userId, { ipAddress: "10.0.0.1" });
    const sessionB = await createSession(userId, { ipAddress: "10.0.0.2" });
    expect((await getSessionUserByToken(sessionA.token))?.id).toBe(userId);
    expect((await getSessionUserByToken(sessionB.token))?.id).toBe(userId);

    // 1. Unknown email: dispatches nothing (route still returns 200 OK)
    const unknownRes = await requestPasswordResetTx({
      email: "nobody-here@test.example",
      baseUrl: "http://127.0.0.1:3000",
    });
    expect(unknownRes.dispatched).toBe(false);
    expect(getDevMailbox()).toHaveLength(0);

    // 2. Valid user: first reset request, then second reset request invalidates the first
    await requestPasswordResetTx({
      email,
      baseUrl: "http://127.0.0.1:3000",
      ipAddress: "127.0.0.1",
    });
    await requestPasswordResetTx({
      email,
      baseUrl: "http://127.0.0.1:3000",
      ipAddress: "127.0.0.1",
    });

    const mail = getDevMailbox();
    expect(mail).toHaveLength(2);
    expect(mail[0]!.subject).toContain("MARRA");
    expect(mail[0]!.subject).not.toContain("Bank Sports League");
    expect(mail[0]!.text).toContain("MARRA");
    const firstResetUrl = mail[0]!.meta?.resetUrl ?? "";
    const secondResetUrl = mail[1]!.meta?.resetUrl ?? "";
    const firstToken = firstResetUrl.split("/reset-password/")[1]!;
    const secondToken = secondResetUrl.split("/reset-password/")[1]!;

    // First token was automatically superseded & invalidated
    expect(await inspectPasswordResetToken(firstToken)).toEqual({
      status: "used",
    });
    expect((await inspectPasswordResetToken(secondToken)).status).toBe("valid");

    // Verify raw token is NOT stored in DB
    const rawInDb = await query<{ token_hash: string }>(
      "SELECT token_hash FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL",
      [userId]
    );
    expect(rawInDb.rows).toHaveLength(1);
    expect(rawInDb.rows[0]!.token_hash).toBe(hashToken(secondToken));

    // 3. Confirm password reset with second token
    const confirmed = await confirmPasswordResetTx({
      token: secondToken,
      password: "BrandNewPassword2026!",
      ipAddress: "127.0.0.1",
    });
    expect(confirmed.userId).toBe(userId);
    expect(confirmed.revokedSessionsCount).toBe(2);

    // Both previously active sessions are IMMEDIATELY revoked!
    expect(await getSessionUserByToken(sessionA.token)).toBeNull();
    expect(await getSessionUserByToken(sessionB.token)).toBeNull();

    // Password hash updated cleanly
    const updatedUser = await query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1",
      [userId]
    );
    expect(verifyPassword("InitialPass2026!", updatedUser.rows[0]!.password_hash)).toBe(false);
    expect(verifyPassword("BrandNewPassword2026!", updatedUser.rows[0]!.password_hash)).toBe(true);

    // Token reuse is blocked (409)
    expect(await inspectPasswordResetToken(secondToken)).toEqual({
      status: "used",
    });
    await expect(
      confirmPasswordResetTx({
        token: secondToken,
        password: "AnotherPassword2026!",
      })
    ).rejects.toBeInstanceOf(HttpError);

    // Expired reset token is rejected (410)
    const expiredReset = generateSecureToken(32);
    await query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() - INTERVAL '5 minutes')`,
      [userId, hashToken(expiredReset)]
    );
    expect(await inspectPasswordResetToken(expiredReset)).toEqual({
      status: "expired",
    });
    await expect(
      confirmPasswordResetTx({
        token: expiredReset,
        password: "ExpiredPassword2026!",
      })
    ).rejects.toMatchObject({ statusCode: 410 });
  });

  it("rejects SMTP transport configuration when SMTP_HOST is missing instead of hardcoding credentials", async () => {
    await expect(
      sendMail(
        {
          to: "user@test.example",
          subject: "Test",
          text: "Test",
          html: "<p>Test</p>",
          category: "password_reset",
        },
        { NODE_ENV: "test", MAIL_TRANSPORT: "smtp" }
      )
    ).rejects.toThrow(/SMTP_HOST/);
  });
});
