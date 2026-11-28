import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LegacyBanksRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const sp = await searchParams;
  const q = sp.q?.trim();
  redirect(q ? `/organizations?q=${encodeURIComponent(q)}` : "/organizations");
}
