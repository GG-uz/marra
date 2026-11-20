import { NextResponse } from "next/server";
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

  const stored = await getLogoStorage().get(filename);
  if (!stored) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(Buffer.from(stored.bytes), {
    status: 200,
    headers: {
      "Content-Type": stored.contentType,
      "Content-Length": String(stored.bytes.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
