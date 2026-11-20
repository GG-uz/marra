import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { SessionUser } from "@/types/domain";
import { HeaderClient } from "@/components/layout/header-client";

export function SiteHeader({
  locale,
  t,
  user,
}: {
  locale: Locale;
  t: Dictionary;
  user: SessionUser | null;
}) {
  return <HeaderClient locale={locale} t={t} user={user} />;
}
