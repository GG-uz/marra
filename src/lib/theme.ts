export const THEMES = ["dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

/** Dark is the brand default; light is an opt-in reading mode. */
export const DEFAULT_THEME: Theme = "dark";
export const THEME_COOKIE_NAME = "marra_theme";

export function normalizeTheme(value: string | undefined | null): Theme {
  return value === "light" ? "light" : "dark";
}
