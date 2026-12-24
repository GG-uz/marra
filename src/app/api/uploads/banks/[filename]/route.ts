import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { withTenantTransaction } from "@/lib/db/client";
import { matchPhotosBlockedSql } from "@/lib/db/match-photos";
import {
  getLogoStorage,
  isSafeLogoFilename,
} from "@/lib/storage/logo-storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!isSafeLogoFilename(filename)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    // Serve ONLY logos actively bound to a VERIFIED organization (prevents lingering public access
    // after organization suspension/rejection or logo replacement).
    const canonicalPath = `/api/uploads/banks/${filename}`;
    const bindings = [canonicalPath, `%/${filename}`];
    let kind = await withTenantTransaction(null, async (tx) => {
      // Also serve images actively bound to a tournament sponsor or a match photo.
      const res = await tx.query<{ kind: "PUBLIC" | "MATCH_PHOTO" }>(
        `SELECT 'PUBLIC' AS kind
         FROM organizations
         WHERE status = 'VERIFIED'
           AND (logo_url = $1 OR logo_url LIKE $2 ESCAPE '\\')
         UNION ALL
         SELECT 'PUBLIC'
         FROM tournaments
         WHERE sponsor_logo_url = $1 OR sponsor_logo_url LIKE $2 ESCAPE '\\'
         UNION ALL
         SELECT 'MATCH_PHOTO'
         FROM match_photos ph
         WHERE (ph.image_url = $1 OR ph.image_url LIKE $2 ESCAPE '\\')
           AND NOT ${matchPhotosBlockedSql("ph.match_id")}
         LIMIT 1`,
        bindings
      );
      return res.rows[0]?.kind ?? null;
    });

    // Score report photos are proof for a dispute: only MARRA's admin opens them.
    if (!kind) {
      const user = await getCurrentUser();
      if (user?.role === "SUPER_ADMIN") {
        kind = await withTenantTransaction(user, async (tx) => {
          const res = await tx.query(
            `SELECT 1 FROM match_score_reports
             WHERE photo_url = $1 OR photo_url LIKE $2 ESCAPE '\\'
             LIMIT 1`,
            bindings
          );
          return res.rows.length > 0 ? "MATCH_PHOTO" : null;
        });
      }
    }

    if (!kind) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const stored = await getLogoStorage().get(filename);
    if (!stored) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return new NextResponse(Buffer.from(stored.bytes), {
      status: 200,
      headers: {
        "Content-Type": stored.contentType,
        "Content-Length": String(stored.bytes.byteLength),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'none'; frame-ancestors 'none'; sandbox",
        // People are on match photos, and consent can be withdrawn at any time:
        // no cached copies, no search index.
        ...(kind === "MATCH_PHOTO"
          ? { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" }
          : { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" }),
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
