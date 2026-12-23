import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import {
  createSession,
  getSessionUserByToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";

// The real requireRole() reads the session cookie through next/headers.
// Only the cookie jar is replaced, so role checks run for real.
const cookieRef: { token: string | null } = { token: null };

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && cookieRef.token
        ? { name, value: cookieRef.token }
        : undefined,
  }),
}));

const { PATCH } = await import("@/app/api/admin/banks/[id]/route");
const { POST: LOGIN } = await import("@/app/api/auth/login/route");

const TEST_DIR = path.join(process.cwd(), ".data", "test-org-suspend-pg");
const PASSWORD = "TestPass2026!";
const SAME_ORIGIN = { origin: "http://localhost", host: "localhost" };

function patchStatus(
  orgId: string,
  status: string,
  headers: Record<string, string> = SAME_ORIGIN,
) {
  return PATCH(
    new Request(`http://localhost/api/admin/banks/${orgId}`, {
      method: "PATCH",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ status }),
    }),
    { params: Promise.resolve({ id: orgId }) },
  );
}

function login(email: string) {
  return LOGIN(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { ...SAME_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );
}

async function orgStatus(orgId: string): Promise<string> {
  return (
    await query<{ status: string }>("SELECT status FROM organizations WHERE id = $1", [orgId])
  ).rows[0]!.status;
}

describe("Admin suspends an organization", () => {
  let roles: Map<string, string>;
  let adminToken: string;
  let orgId: string;
  let managerEmail: string;
  let managerToken: string;
  let invitationId: string;

  beforeAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = TEST_DIR;
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>("SELECT id, code FROM roles");
    roles = new Map(rolesRes.rows.map((r) => [r.code, r.id]));

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
         VALUES ('admin@org-suspend.example', $1, 'Admin', $2, TRUE) RETURNING id`,
        [hashPassword(PASSWORD), roles.get("SUPER_ADMIN")],
      )
    ).rows[0]!.id;
    adminToken = (await createSession(adminId)).token;

    orgId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at)
         VALUES ('Suspend Uni', 'SU', 'suspend-uni', 'Tashkent', 'VERIFIED', NOW()) RETURNING id`,
      )
    ).rows[0]!.id;
    managerEmail = "manager@org-suspend.example";
    await query(
      `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active)
       VALUES ($1, $2, 'Manager', $3, $4, TRUE)`,
      [managerEmail, hashPassword(PASSWORD), roles.get("ORG_MANAGER"), orgId],
    );
    invitationId = (
      await query<{ id: string }>(
        `INSERT INTO invitations (email, full_name, role_id, organization_id, token_hash, expires_at)
         VALUES ('invitee@org-suspend.example', 'Invitee', $1, $2, 'invite-hash-suspend-uni',
                 NOW() + INTERVAL '7 days') RETURNING id`,
        [roles.get("ORG_MANAGER"), orgId],
      )
    ).rows[0]!.id;
  });

  afterAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it("lets the manager of a VERIFIED organization log in first", async () => {
    const res = await login(managerEmail);
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    managerToken = new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`).exec(cookie)?.[1] ?? "";
    expect(managerToken).not.toBe("");
    expect(await getSessionUserByToken(managerToken)).not.toBeNull();
  });

  it("refuses the same PATCH from an ORG_MANAGER (403) and changes nothing", async () => {
    cookieRef.token = managerToken;
    const res = await patchStatus(orgId, "SUSPENDED");
    expect(res.status).toBe(403);
    expect(await orgStatus(orgId)).toBe("VERIFIED");
  });

  it("refuses a request without same-origin headers (403) and changes nothing", async () => {
    cookieRef.token = adminToken;
    const cookieHeader = { cookie: `${SESSION_COOKIE_NAME}=${adminToken}`, host: "localhost" };
    expect((await patchStatus(orgId, "SUSPENDED", cookieHeader)).status).toBe(403);
    expect(
      (await patchStatus(orgId, "SUSPENDED", { origin: "https://evil.example", host: "localhost" }))
        .status,
    ).toBe(403);
    expect(await orgStatus(orgId)).toBe("VERIFIED");
  });

  it("suspends: 200, status SUSPENDED, audit row, sessions and invitations end", async () => {
    cookieRef.token = adminToken;
    const res = await patchStatus(orgId, "SUSPENDED");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: "SUSPENDED" });
    expect(await orgStatus(orgId)).toBe("SUSPENDED");

    const audit = await query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM audit_logs
       WHERE action = 'BANK_STATUS_UPDATED' AND entity_id = $1`,
      [orgId],
    );
    expect(Number(audit.rows[0]!.n)).toBe(1);

    // The manager's existing session stops working, and is revoked in the table itself
    // (the session lookup alone would also hide it while the org is not VERIFIED).
    expect(await getSessionUserByToken(managerToken)).toBeNull();
    const active = await query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM user_sessions s JOIN users u ON u.id = s.user_id
       WHERE u.organization_id = $1 AND s.revoked_at IS NULL`,
      [orgId],
    );
    expect(Number(active.rows[0]!.n)).toBe(0);
    // ...and a new login is refused.
    expect((await login(managerEmail)).status).toBe(403);

    // Pending invitations of the organization are expired.
    const inv = await query<{ expired: boolean }>(
      "SELECT expires_at <= NOW() AS expired FROM invitations WHERE id = $1",
      [invitationId],
    );
    expect(inv.rows[0]!.expired).toBe(true);
  });

  it("re-verifying lets the manager log in again", async () => {
    cookieRef.token = adminToken;
    const res = await patchStatus(orgId, "VERIFIED");
    expect(res.status).toBe(200);
    expect(await orgStatus(orgId)).toBe("VERIFIED");
    expect((await login(managerEmail)).status).toBe(200);
  });
});
