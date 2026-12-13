import { NextResponse } from "next/server";
import { z } from "zod";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import {
  extractManagedLogoFilename,
  getLogoStorage,
} from "@/lib/storage/logo-storage";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

const statusSchema = z.object({
  status: z.enum(["VERIFIED", "SUSPENDED", "REJECTED"]),
});

/** Rename: the slug (public link) stays, only the shown names change. */
const renameSchema = z.object({
  name: z.string().trim().min(2).max(200),
  shortName: z.string().trim().min(2).max(40),
  nameUz: z.string().trim().max(200).optional().or(z.literal("")),
  shortNameUz: z.string().trim().max(40).optional().or(z.literal("")),
});

const schema = z.union([statusSchema, renameSchema]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id } = await context.params;
    const parsed = schema.parse(await readBoundedJson(request));

    if (!("status" in parsed)) {
      const input = parsed;
      await withTenantTransaction(actor, async (tx) => {
        const before = (
          await tx.query<{
            name: string;
            short_name: string;
            name_uz: string | null;
            short_name_uz: string | null;
          }>(
            "SELECT name, short_name, name_uz, short_name_uz FROM organizations WHERE id = $1 FOR UPDATE",
            [id],
          )
        ).rows[0];
        if (!before) throw new HttpError("Organization not found", 404);
        const after = {
          name: input.name,
          short_name: input.shortName,
          name_uz: input.nameUz || null,
          short_name_uz: input.shortNameUz || null,
        };
        await tx.query(
          `UPDATE organizations
           SET name = $2, short_name = $3, name_uz = $4, short_name_uz = $5, updated_at = NOW()
           WHERE id = $1`,
          [id, after.name, after.short_name, after.name_uz, after.short_name_uz],
        );
        await writeAuditLog(
          {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: "BANK_RENAMED",
            entityType: "bank",
            entityId: id,
            before,
            after,
            ipAddress: getClientIp(request),
          },
          tx,
        );
      });
      return NextResponse.json({ ok: true });
    }

    const input = parsed;
    await withTenantTransaction(actor, async (tx) => {
      const beforeRes = await tx.query<{ id: string; status: string }>(
        "SELECT id, status FROM organizations WHERE id = $1 FOR UPDATE",
        [id],
      );
      const before = beforeRes.rows[0];
      if (!before) throw new HttpError("Organization not found", 404);

      await tx.query(
        `UPDATE organizations
         SET status = $2,
             verified_at = CASE WHEN $2 = 'VERIFIED' THEN COALESCE(verified_at, NOW()) ELSE verified_at END,
             verified_by = CASE WHEN $2 = 'VERIFIED' THEN COALESCE(verified_by, $3) ELSE verified_by END,
             updated_at = NOW()
         WHERE id = $1`,
        [id, input.status, actor.id],
      );

      if (input.status !== "VERIFIED") {
        await tx.query(
          `UPDATE user_sessions
           SET revoked_at = NOW()
           WHERE revoked_at IS NULL
             AND user_id IN (SELECT id FROM users WHERE organization_id = $1)`,
          [id],
        );
        // Expire any pending unaccepted invitations targeting this suspended/rejected organization
        await tx.query(
          `UPDATE invitations
           SET expires_at = NOW()
           WHERE organization_id = $1
             AND accepted_at IS NULL
             AND expires_at > NOW()`,
          [id],
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "BANK_STATUS_UPDATED",
          entityType: "bank",
          entityId: id,
          before: { status: before.status },
          after: { status: input.status },
          ipAddress: getClientIp(request),
        },
        tx,
      );
    });

    return NextResponse.json({ ok: true, status: input.status });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Deletes an organization and everything that belongs only to it: its users
 * (and their sessions), teams, players, tournament entries, ratings and rating
 * history, invitations, challenges, its approved application and the matches
 * its teams have not played yet, plus the stored logo, certificates and match
 * photos. The append-only audit log keeps a record of the deletion.
 *
 * Refused (409) once its teams have played or are playing a match: those
 * results already moved other organizations' ratings, so the organization is
 * suspended instead of erased.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(
      `admin-orgs-delete:${actor.id}:${ip}`,
      10,
      60_000,
    );
    if (!rl.allowed) {
      throw new HttpError(
        `Too many requests. Retry in ${rl.retryAfterSeconds}s`,
        429,
      );
    }
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      throw new HttpError("Organization not found", 404);
    }

    const fileUrls = await withTenantTransaction(actor, async (tx) => {
      const orgRes = await tx.query<{
        id: string;
        name: string;
        short_name: string;
        slug: string;
        type: string;
        status: string;
        logo_url: string | null;
      }>(
        `SELECT id, name, short_name, slug, type, status, logo_url
         FROM organizations WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const org = orgRes.rows[0];
      if (!org) throw new HttpError("Organization not found", 404);

      const ownTeams = `SELECT id FROM teams WHERE organization_id = $1`;
      const played = await tx.query<{ n: string }>(
        `SELECT COUNT(*)::text AS n FROM matches
         WHERE status IN ('LIVE', 'FINISHED')
           AND (home_team_id IN (${ownTeams}) OR away_team_id IN (${ownTeams}))`,
        [id],
      );
      if (Number(played.rows[0]?.n ?? 0) > 0) {
        throw new HttpError(
          "Organization has played matches and cannot be deleted. Suspend it instead.",
          409,
        );
      }

      const superAdmins = await tx.query<{ n: string }>(
        `SELECT COUNT(*)::text AS n FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.organization_id = $1 AND r.code = 'SUPER_ADMIN'`,
        [id],
      );
      if (Number(superAdmins.rows[0]?.n ?? 0) > 0) {
        throw new HttpError(
          "A super administrator is attached to this organization",
          409,
        );
      }

      const photoRes = await tx.query<{ url: string }>(
        `SELECT p.image_url AS url FROM match_photos p JOIN matches m ON m.id = p.match_id
         WHERE m.home_team_id IN (${ownTeams}) OR m.away_team_id IN (${ownTeams})`,
        [id],
      );
      const certRes = await tx.query<{ url: string }>(
        `SELECT hemis_certificate_url AS url FROM players
         WHERE organization_id = $1 AND hemis_certificate_url IS NOT NULL`,
        [id],
      );

      const challenges = await tx.query(
        `DELETE FROM match_challenges
         WHERE challenger_org_id = $1 OR opponent_org_id = $1`,
        [id],
      );
      const matches = await tx.query(
        `DELETE FROM matches
         WHERE home_team_id IN (${ownTeams}) OR away_team_id IN (${ownTeams})`,
        [id],
      );
      const users = await tx.query(
        `DELETE FROM users WHERE organization_id = $1`,
        [id],
      );
      const applications = await tx.query(
        `DELETE FROM organization_applications WHERE approved_organization_id = $1`,
        [id],
      );
      // Teams, players, rosters, entries, ratings, rating ledger, placements,
      // awards and invitations go with the organization (ON DELETE CASCADE).
      await tx.query("DELETE FROM organizations WHERE id = $1", [id]);

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "ORGANIZATION_DELETED",
          entityType: "bank",
          entityId: id,
          before: {
            name: org.name,
            shortName: org.short_name,
            slug: org.slug,
            type: org.type,
            status: org.status,
          },
          after: {
            deletedUsers: users.rowCount ?? 0,
            deletedMatches: matches.rowCount ?? 0,
            deletedChallenges: challenges.rowCount ?? 0,
            deletedApplications: applications.rowCount ?? 0,
          },
          ipAddress: ip,
        },
        tx,
      );

      return [
        org.logo_url,
        ...photoRes.rows.map((r) => r.url),
        ...certRes.rows.map((r) => r.url),
      ];
    });

    // Stored files go after the rows are gone; a failed file delete leaves an
    // unreferenced blob, never a broken page.
    const storage = getLogoStorage();
    await Promise.all(
      fileUrls.map((url) => {
        const file = extractManagedLogoFilename(url);
        return file ? storage.delete(file).catch(() => {}) : null;
      }),
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
