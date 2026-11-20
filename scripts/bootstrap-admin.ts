import { closeDb, ensureDbReady, query } from "../src/lib/db/client";
import { hashPassword } from "../src/lib/auth/password";
import { writeAuditLog } from "../src/lib/security/audit";

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const fullName = process.env.ADMIN_NAME?.trim() || "BSL Super Administrator";

  if (!email || !password || password.length < 10) {
    console.error(
      "Usage: ADMIN_EMAIL=admin@bsl.uz ADMIN_PASSWORD=<10+ chars> ADMIN_NAME='...' npm run db:bootstrap-admin"
    );
    process.exit(1);
  }

  await ensureDbReady();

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

  await writeAuditLog({
    actorUserId: res.rows[0]!.id,
    actorRole: "SUPER_ADMIN",
    action: "BOOTSTRAP_SUPER_ADMIN",
    entityType: "user",
    entityId: res.rows[0]!.id,
    after: { email, fullName },
  });

  console.info(`[BSL bootstrap-admin] SUPER_ADMIN ready: ${email}`);
  await closeDb();
}

main().catch((err) => {
  console.error("[BSL bootstrap-admin] Failed:", err);
  process.exit(1);
});
