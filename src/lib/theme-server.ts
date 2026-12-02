import { cookies } from "next/headers";
import { cache } from "react";
import { THEME_COOKIE_NAME, normalizeTheme, type Theme } from "@/lib/theme";

export const getServerTheme = cache(async (): Promise<Theme> => {
  const cookieStore = await cookies();
  return normalizeTheme(cookieStore.get(THEME_COOKIE_NAME)?.value);
});
