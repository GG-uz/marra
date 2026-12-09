import type { Locale } from "@/i18n/config";
import { LOCALE_COOKIE_NAME, normalizeLocale } from "@/i18n/config";

/**
 * Words for the crash screens (src/app/error.tsx, src/app/global-error.tsx).
 * Kept apart from the big dictionaries so the error bundles stay small.
 */
export const ERROR_TEXT: Record<
  Locale,
  { code: string; title: string; body: string; retry: string; home: string }
> = {
  ru: {
    code: "Ошибка",
    title: "Что-то пошло не так",
    body: "Мы уже получили отчёт об ошибке. Попробуйте ещё раз или вернитесь на главную.",
    retry: "Попробовать снова",
    home: "На главную",
  },
  uz: {
    code: "Xato",
    title: "Nimadir notöğri ketdi",
    body: "Xato haqidagi hisobot bizga yetib keldi. Qayta urinib köring yoki boş sahifaga qayting.",
    retry: "Qayta urinish",
    home: "Boş sahifaga",
  },
};

/** Browser-side locale: `?lang=` wins, then the cookie, then Russian. */
export function readClientLocale(): Locale {
  if (typeof window === "undefined") return "ru";
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  if (fromUrl === "ru" || fromUrl === "uz") return fromUrl;
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${LOCALE_COOKIE_NAME}=([^;]*)`),
  );
  return normalizeLocale(match?.[1]);
}
