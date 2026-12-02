import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { SessionUser } from "@/types/domain";
import type { Theme } from "@/lib/theme";
import { HeaderClient } from "@/components/layout/header-client";

export function SiteHeader({
  locale,
  t,
  user,
  theme,
}: {
  locale: Locale;
  t: Dictionary;
  user: SessionUser | null;
  theme: Theme;
}) {
  return <HeaderClient locale={locale} t={t} user={user} theme={theme} />;
}
