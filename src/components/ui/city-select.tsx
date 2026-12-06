"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import { CITY_OPTIONS } from "@/lib/constants/cities";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

type CityItem = { value: string; label: string; custom?: boolean };

function normalize(text: string) {
  return text.trim().toLocaleLowerCase().replace(/[ʻʼ'‘’`]/g, "");
}

/**
 * Searchable city picker (ARIA combobox). The list is rendered in the page
 * flow under the field, so it stays open while the page scrolls — unlike a
 * native <select>, which the browser closes on scroll. A city outside the
 * catalog can be typed in and added as is.
 */
export function CitySelect({
  id,
  value,
  onChange,
  locale,
  t,
  required = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  locale: Locale;
  t: Dictionary;
  required?: boolean;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const labelFor = (city: string) => {
    const known = CITY_OPTIONS.find((c) => c.value === city);
    if (!known) return city;
    return locale === "uz" ? known.uz : known.ru;
  };
  const shownText = query ?? (value ? labelFor(value) : "");

  const items = useMemo<CityItem[]>(() => {
    const all = CITY_OPTIONS.map((c) => ({
      value: c.value,
      label: locale === "uz" ? c.uz : c.ru,
      search: [c.ru, c.uz, c.value].map(normalize),
    }));
    const q = normalize(query ?? "");
    if (!q) return all;
    const starts = all.filter((c) => c.search.some((s) => s.startsWith(q)));
    const contains = all.filter(
      (c) => !starts.includes(c) && c.search.some((s) => s.includes(q))
    );
    const found: CityItem[] = [...starts, ...contains];
    // Offer a custom city only once no catalog name starts with the text.
    if (starts.length === 0 && query && query.trim().length >= 2) {
      found.push({ value: query.trim(), label: query.trim(), custom: true });
    }
    return found;
  }, [locale, query]);

  // Close when focus or a click leaves the picker.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) commitTyped();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  });

  // Keep the highlighted option visible while moving with the keyboard.
  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(item: CityItem) {
    onChange(item.value);
    setQuery(null);
    setOpen(false);
  }

  // Leaving the field: an exact name picks that city; text that matches no
  // catalog city becomes a custom one; a half-typed catalog name or an
  // emptied field keeps the previous choice.
  function commitTyped() {
    if (query !== null) {
      const q = normalize(query);
      const names = (c: (typeof CITY_OPTIONS)[number]) =>
        [c.ru, c.uz, c.value].map(normalize);
      const match = CITY_OPTIONS.find((c) => names(c).includes(q));
      const partial = CITY_OPTIONS.some((c) => names(c).some((n) => n.includes(q)));
      if (match) onChange(match.value);
      else if (q.length >= 2 && !partial) onChange(query.trim());
    }
    setQuery(null);
    setOpen(false);
  }

  function openList() {
    setOpen(true);
    const index = CITY_OPTIONS.findIndex((c) => c.value === value);
    setActive(index >= 0 ? index : 0);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openList();
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + items.length) % Math.max(items.length, 1));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const item = items[active];
      if (item) choose(item);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setQuery(null);
      setOpen(false);
    } else if (event.key === "Tab") {
      commitTyped();
    }
  }

  const activeId = open && items[active] ? `${listId}-${active}` : undefined;

  return (
    <div ref={rootRef} className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        autoComplete="off"
        spellCheck={false}
        required={required}
        maxLength={120}
        placeholder={t.common.citySearchPlaceholder}
        value={shownText}
        className="pr-10"
        onFocus={(e) => {
          e.currentTarget.select();
          openList();
        }}
        onClick={(e) => {
          if (open) return;
          // Reopening after a choice: typing should replace, not append.
          e.currentTarget.select();
          openList();
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-subtle-foreground transition-transform duration-[230ms]",
          open && "rotate-180"
        )}
      />

      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={t.auth.city}
          className="absolute top-full right-0 left-0 z-50 mt-1.5 max-h-64 overflow-y-auto overscroll-contain rounded-[var(--radius-md)] border border-border-strong bg-surface-raised p-1.5 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.45)]"
        >
          {items.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted-foreground">
              {t.common.cityNoMatch}
            </li>
          ) : (
            items.map((item, index) => {
              const selected = !item.custom && item.value === value;
              return (
                <li
                  key={item.custom ? `custom-${item.value}` : item.value}
                  id={`${listId}-${index}`}
                  data-index={index}
                  role="option"
                  aria-selected={selected}
                  // Keep focus in the input so typing continues after a click.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(item)}
                  onPointerMove={() => setActive(index)}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] px-3 text-[15px] text-foreground sm:min-h-10",
                    index === active && "bg-foreground/[0.07]",
                    item.custom && "text-muted-foreground",
                    item.custom && index > 0 && "mt-1 border-t border-border"
                  )}
                >
                  {item.custom ? (
                    <Plus className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <Check
                      className={cn(
                        "size-4 shrink-0 text-primary",
                        !selected && "invisible"
                      )}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">
                    {item.custom
                      ? t.common.cityUseCustom.replace("{city}", item.label)
                      : item.label}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}
