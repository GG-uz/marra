import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ru } from "@/i18n/ru";
import { uz } from "@/i18n/uz";
import { API_ERROR_MESSAGES, API_ERROR_PATTERNS } from "@/i18n/api-errors";
import { localizeApiError } from "@/lib/api-error";

function collectSourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe("API error localization (RU / UZ)", () => {
  it("translates exact messages into the UI language", () => {
    expect(localizeApiError({ error: "Tournament not found" }, ru)).toBe("Турнир не найден.");
    expect(localizeApiError({ error: "Tournament not found" }, uz)).toBe("Turnir topilmadi.");
    expect(
      localizeApiError({ error: "This team already has an application for this tournament" }, ru)
    ).toBe("У этой команды уже есть заявка на этот турнир.");
  });

  it("fills numbers into pattern messages", () => {
    expect(
      localizeApiError({ error: "Tournament roster must include between 5 and 18 players" }, ru)
    ).toBe("В заявке должно быть от 5 до 18 игроков.");
    expect(localizeApiError({ error: "Too many login attempts. Retry in 42s" }, uz)).toBe(
      "Juda köp urinişlar. 42 soniyadan keyin qayta urinib köring."
    );
  });

  it("never shows unknown English text; uses the localized fallback", () => {
    expect(localizeApiError({ error: "Some brand new server message" }, ru)).toBe(
      ru.common.actionFailed
    );
    expect(localizeApiError({}, uz)).toBe(uz.common.actionFailed);
    expect(localizeApiError(null, ru, "Запасной текст")).toBe("Запасной текст");
    expect(localizeApiError({ error: "Уже по-русски" }, ru)).toBe("Уже по-русски");
  });

  it("has a non-empty RU and UZ translation for every message and pattern", () => {
    for (const [en, ruText, uzText] of API_ERROR_MESSAGES) {
      expect(ruText.trim(), en).not.toBe("");
      expect(uzText.trim(), en).not.toBe("");
    }
    for (const p of API_ERROR_PATTERNS) {
      expect(p.ru.trim(), p.id).not.toBe("");
      expect(p.uz.trim(), p.id).not.toBe("");
    }
  });

  it("covers every literal HttpError / AuthorizationError message thrown in src/", () => {
    const srcDir = path.join(process.cwd(), "src");
    const known = new Set(API_ERROR_MESSAGES.map(([en]) => en));
    const missing: string[] = [];
    const ctor = /new (?:HttpError|AuthorizationError)\(\s*(`[^`]*`|"[^"]*")/g;

    // src/i18n holds the translations themselves (its docs mention `HttpError("...")`).
    const files = collectSourceFiles(srcDir).filter(
      (file) => !file.includes(`${path.sep}i18n${path.sep}`)
    );
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      for (const match of source.matchAll(ctor)) {
        const literal = match[1]!;
        if (literal.startsWith("`")) {
          // Template literal: check against patterns using a sample with numbers filled in.
          const sample = literal.slice(1, -1).replace(/\$\{[^}]+\}/g, "1");
          if (!known.has(sample) && !API_ERROR_PATTERNS.some((p) => p.re.test(sample))) {
            missing.push(`${path.relative(srcDir, file)}: ${literal}`);
          }
        } else {
          const text = literal.slice(1, -1);
          if (!known.has(text) && !API_ERROR_PATTERNS.some((p) => p.re.test(text))) {
            missing.push(`${path.relative(srcDir, file)}: ${literal}`);
          }
        }
      }
    }
    expect(missing, "Add these to src/i18n/api-errors.ts").toEqual([]);
  });
});
