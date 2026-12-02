import type { Dictionary } from "@/i18n/ru";
import { API_ERROR_PATTERNS } from "@/i18n/api-errors";

/**
 * Turns an API error payload (`{ error: "<English message>" }`) into a user-facing
 * message in the current UI language. Unknown English messages never leak to the
 * user: they fall back to the localized `fallback` (default: "action failed").
 */
export function localizeApiError(
  payload: unknown,
  t: Pick<Dictionary, "apiErrors" | "common">,
  fallback: string = t.common.actionFailed
): string {
  const raw =
    typeof payload === "string"
      ? payload
      : payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : undefined;
  if (typeof raw !== "string" || raw.trim() === "") return fallback;

  const exact = t.apiErrors.messages[raw];
  if (exact) return exact;

  for (const pattern of API_ERROR_PATTERNS) {
    const match = pattern.re.exec(raw);
    if (match) {
      const template = t.apiErrors.patterns[pattern.id];
      if (template) {
        return template.replace(/\{(\d+)\}/g, (_, n: string) => match[Number(n)] ?? "");
      }
    }
  }

  // Already-localized text (e.g. Cyrillic) is shown as is; English never leaks.
  if (/[А-Яа-яЁё]/.test(raw)) return raw;
  return fallback;
}
