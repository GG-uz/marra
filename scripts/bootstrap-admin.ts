import { closeDb, ensureDbReady, query } from "../src/lib/db/client";
import { hashPassword } from "../src/lib/auth/password";
import { writeAuditLog } from "../src/lib/security/audit";

async function main() {
  const email = (
    process.env.SEED_ADMIN_EMAIL || process.env.ADMIN_EMAIL
  )
    ?.trim()
    .toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;
  const fullName =
    (process.env.SEED_ADMIN_NAME || process.env.ADMIN_NAME)?.trim() ||
    "MARRA Super Administrator";

  if (!email || !password || password.length < 10) {
    console.error(
      "Usage: SEED_ADMIN_EMAIL=admin@marraapp.uz SEED_ADMIN_PASSWORD=<10+ chars> SEED_ADMIN_NAME='...' npm run db:bootstrap-admin"
    );
    process.exit(1);
  }

  await ensureDbReady({ preferDirect: true });

  const roleRes = await query<{ id: string }>(
    "SELECT id FROM roles WHERE code = 'SUPER_ADMIN' LIMIT 1"
  );
  const roleId = roleRes.rows[0]?.id;
  if (!roleId) {
    throw new Error("SUPER_ADMIN role not found");
  }

  const passwordHash = hashPassword(password);
  const res = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
     VALUES ($1, $2, $3, $4, TRUE, NOW())
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           role_id = EXCLUDED.role_id,
           is_active = TRUE,
           updated_at = NOW()
     RETURNING id`,
    [email, passwordHash, fullName, roleId]
  );

  const userId = res.rows[0]!.id;

  // Revoke any pre-existing sessions and unused password reset tokens for emergency rotation safety
  await query(
    "UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
    [userId]
  );
  await query(
    "UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL",
    [userId]
  );

  await writeAuditLog({
    actorUserId: userId,
    actorRole: "SUPER_ADMIN",
    action: "BOOTSTRAP_SUPER_ADMIN",
    entityType: "user",
    entityId: userId,
    after: { email, fullName, sessionsRevoked: true },
  });

  console.info(`[MARRA bootstrap-admin] SUPER_ADMIN ready: ${email}`);
  await closeDb();
}

main().catch((err) => {
  console.error("[MARRA bootstrap-admin] Failed:", err);
  process.exit(1);
});
