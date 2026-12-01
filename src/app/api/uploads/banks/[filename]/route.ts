import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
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
    const verifiedOwner = await withTenantTransaction(null, async (tx) => {
      // Also serve images actively bound to a tournament sponsor or a match photo.
      const res = await tx.query<{ id: string }>(
        `SELECT id
         FROM organizations
         WHERE status = 'VERIFIED'
           AND (logo_url = $1 OR logo_url LIKE $2 ESCAPE '\\')
         UNION ALL
         SELECT id
         FROM tournaments
         WHERE sponsor_logo_url = $1 OR sponsor_logo_url LIKE $2 ESCAPE '\\'
         UNION ALL
         SELECT id
         FROM match_photos
         WHERE image_url = $1 OR image_url LIKE $2 ESCAPE '\\'
         LIMIT 1`,
        [canonicalPath, `%/${filename}`]
      );
      return res.rows.length > 0;
    });

    if (!verifiedOwner) {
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
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
