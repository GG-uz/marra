import type { ComponentProps } from "react";
import { getServerTheme } from "@/lib/theme-server";
import { MarraLogo } from "@/components/brand/marra-logo";

/** Server-only logo that picks the dark/light artwork from the `marra_theme` cookie. */
export async function ThemedMarraLogo(
  props: Omit<ComponentProps<typeof MarraLogo>, "theme">
) {
  const theme = await getServerTheme();
  return <MarraLogo {...props} theme={theme} />;
}
