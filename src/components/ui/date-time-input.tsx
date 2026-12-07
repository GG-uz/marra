"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { CALENDAR_TEXT } from "@/i18n/calendar";
import type { Locale } from "@/i18n/config";
import { usePopoverPosition } from "@/components/ui/use-popover-position";

const triggerClasses =
  "flex min-h-11 w-full items-center gap-2.5 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-left text-base text-foreground transition-[border-color,background-color,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-border-strong hover:bg-surface-raised/55 focus-visible:border-primary/80 focus-visible:bg-surface-raised/75 focus-visible:shadow-[0_0_0_3px_var(--color-accent-a16)] disabled:cursor-not-allowed disabled:opacity-55";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

function parse(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]) - 1,
    d: Number(match[3]),
    hh: match[4] ?? null,
    mm: match[5] ?? null,
  };
}

function subscribeLang(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });
  return () => observer.disconnect();
}
function useDocumentLocale(): Locale {
  return React.useSyncExternalStore(
    subscribeLang,
    () => (document.documentElement.lang === "uz" ? "uz" : "ru"),
    () => "ru",
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = Array.from({ length: 12 }, (_, i) => pad(i * 5));

export type DateTimeInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type"
> & {
  type: "date" | "datetime-local";
};

/**
 * Calendar picker for `<Input type="date">` and `<Input type="datetime-local">`:
 * same value format ("2026-12-31" / "2026-12-31T19:00") and the same change
 * event, through a hidden native input.
 */
export const DateTimeInput = React.forwardRef<
  HTMLInputElement,
  DateTimeInputProps
>(function DateTimeInput(
  {
    type,
    value,
    onChange,
    id,
    className,
    disabled,
    required,
    min,
    max,
    placeholder,
    "aria-label": ariaLabel,
    "aria-describedby": ariaDescribedBy,
    ...nativeProps
  },
  forwardedRef,
) {
  const locale = useDocumentLocale();
  const text = CALENDAR_TEXT[locale];
  const withTime = type === "datetime-local";
  const current = String(value ?? "");
  const parsed = parse(current);

  const nativeRef = React.useRef<HTMLInputElement | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const panelId = React.useId();
  const [open, setOpen] = React.useState(false);
  // Phones get a bottom sheet: the calendar and the time never fit under a field.
  const [sheet, setSheet] = React.useState(false);
  const today = new Date();
  const [view, setView] = React.useState({
    y: today.getFullYear(),
    m: today.getMonth(),
  });
  const position = usePopoverPosition(open, triggerRef, panelRef, {
    minWidth: withTime ? 472 : 300,
    maxHeight: 560,
  });

  const setRefs = (el: HTMLInputElement | null) => {
    nativeRef.current = el;
    if (typeof forwardedRef === "function") forwardedRef(el);
    else if (forwardedRef) forwardedRef.current = el;
  };

  // Writes through the hidden input so callers get their usual onChange.
  function emit(next: string) {
    const el = nativeRef.current;
    if (!el || el.value === next) return;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(el, next);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function openPanel() {
    if (disabled) return;
    const base = parsed ?? { y: today.getFullYear(), m: today.getMonth() };
    setView({ y: base.y, m: base.m });
    setSheet(window.matchMedia("(max-width: 639px)").matches);
    setOpen(true);
  }
  function close(focusTrigger = true) {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }

  function pickDay(y: number, m: number, d: number) {
    const date = ymd(y, m, d);
    if (!withTime) {
      emit(date);
      close();
      return;
    }
    emit(`${date}T${parsed?.hh ?? "10"}:${parsed?.mm ?? "00"}`);
  }
  function pickTime(part: "hh" | "mm", v: string) {
    const base = parsed ?? {
      y: today.getFullYear(),
      m: today.getMonth(),
      d: today.getDate(),
    };
    const hh = part === "hh" ? v : (parsed?.hh ?? "10");
    const mm = part === "mm" ? v : (parsed?.mm ?? "00");
    emit(`${ymd(base.y, base.m, base.d)}T${hh}:${mm}`);
  }

  // Focus the chosen (or today's) day when the panel opens.
  React.useEffect(() => {
    if (!open || (!position && !sheet)) return;
    const panel = panelRef.current;
    const target =
      panel?.querySelector<HTMLElement>('[data-day][aria-pressed="true"]') ??
      panel?.querySelector<HTMLElement>("[data-today]") ??
      panel?.querySelector<HTMLElement>("[data-day]:not(:disabled)");
    target?.focus({ preventScroll: true });
    // Bring the chosen time into view in its column.
    panel
      ?.querySelectorAll<HTMLElement>('[data-time][aria-pressed="true"]')
      .forEach((el) => el.scrollIntoView({ block: "center" }));
  }, [open, position, sheet]);

  React.useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      )
        return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const label = parsed
    ? locale === "uz"
      ? `${parsed.d}-${text.monthsGenitive[parsed.m]}, ${parsed.y}`
      : `${parsed.d} ${text.monthsGenitive[parsed.m]} ${parsed.y}`
    : null;
  const timeLabel = parsed?.hh ? `${parsed.hh}:${parsed.mm}` : null;

  // Month grid, Monday first, always six weeks so the panel keeps its height.
  const first = new Date(view.y, view.m, 1);
  const offset = (first.getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => {
    const date = new Date(view.y, view.m, 1 - offset + i);
    return { y: date.getFullYear(), m: date.getMonth(), d: date.getDate() };
  });
  const todayKey = ymd(today.getFullYear(), today.getMonth(), today.getDate());
  const selectedKey = parsed ? ymd(parsed.y, parsed.m, parsed.d) : null;
  const minKey = min ? String(min).slice(0, 10) : null;
  const maxKey = max ? String(max).slice(0, 10) : null;

  function shiftMonth(step: number) {
    setView((v) => {
      const date = new Date(v.y, v.m + step, 1);
      return { y: date.getFullYear(), m: date.getMonth() };
    });
  }

  const timeColumn = (part: "hh" | "mm", values: string[], heading: string) => {
    const chosen = part === "hh" ? parsed?.hh : parsed?.mm;
    const list =
      chosen && !values.includes(chosen) ? [...values, chosen].sort() : values;
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-center text-[11px] font-semibold tracking-[0.08em] text-subtle-foreground uppercase">
          {heading}
        </span>
        <div className="flex max-h-[200px] flex-col sm:max-h-[248px] gap-1 overflow-y-auto overscroll-contain pr-0.5">
          {list.map((v) => {
            const on = v === chosen;
            return (
              <button
                key={v}
                type="button"
                data-time
                aria-pressed={on}
                onClick={() => pickTime(part, v)}
                className={cn(
                  "tabular-nums-mono min-h-9 shrink-0 rounded-[var(--radius-sm)] text-sm transition-colors duration-[150ms]",
                  on
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "text-foreground hover:bg-foreground/[0.07]",
                )}
              >
                {v}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <input
        ref={setRefs}
        type="text"
        value={current}
        onChange={onChange}
        required={required}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        {...nativeProps}
      />
      <button
        ref={triggerRef}
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        onClick={() => (open ? close() : openPanel())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            openPanel();
          }
        }}
        className={cn(triggerClasses, open && "border-primary/80", className)}
      >
        <CalendarDays
          className="size-4 shrink-0 text-subtle-foreground"
          aria-hidden="true"
        />
        {label ? (
          <span className="min-w-0 truncate">
            {label}
            {withTime && timeLabel ? (
              <span className="tabular-nums-mono ml-2 text-muted-foreground">
                {timeLabel}
              </span>
            ) : null}
          </span>
        ) : (
          <span className="min-w-0 truncate text-subtle-foreground">
            {placeholder ?? (withTime ? text.pickDateTime : text.pickDate)}
          </span>
        )}
      </button>
      {open && (position || sheet)
        ? createPortal(
            <>
              {sheet ? (
                <div
                  aria-hidden="true"
                  className="fixed inset-0 z-[399] bg-black/45"
                />
              ) : null}
              <div
                ref={panelRef}
                id={panelId}
                role="dialog"
                aria-label={withTime ? text.pickDateTime : text.pickDate}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    close();
                  }
                }}
                style={sheet ? undefined : (position ?? undefined)}
                className={cn(
                  "fixed z-[400] flex flex-col gap-3 overflow-y-auto overscroll-contain border border-border-strong bg-surface-raised p-3 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.45)]",
                  sheet
                    ? "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[var(--radius-md)] pb-[max(12px,env(safe-area-inset-bottom))]"
                    : "rounded-[var(--radius-md)]",
                )}
              >
                <div
                  className={cn(
                    "flex flex-col gap-3",
                    withTime && "sm:flex-row sm:gap-4",
                  )}
                >
                  <div className="flex min-w-0 flex-col gap-2 sm:min-w-[272px]">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        aria-label={text.prevMonth}
                        onClick={() => shiftMonth(-1)}
                        className="inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] text-foreground hover:bg-foreground/[0.07]"
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                      </button>
                      <span
                        className="font-display text-sm font-bold text-foreground"
                        aria-live="polite"
                      >
                        {text.months[view.m]} {view.y}
                      </span>
                      <button
                        type="button"
                        aria-label={text.nextMonth}
                        onClick={() => shiftMonth(1)}
                        className="inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] text-foreground hover:bg-foreground/[0.07]"
                      >
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-0.5 text-center">
                      {text.weekdays.map((w) => (
                        <span
                          key={w}
                          className="py-1 text-[11px] font-semibold text-subtle-foreground"
                        >
                          {w}
                        </span>
                      ))}
                      {cells.map((c) => {
                        const key = ymd(c.y, c.m, c.d);
                        const outside = c.m !== view.m;
                        const blocked =
                          (minKey && key < minKey) || (maxKey && key > maxKey);
                        const on = key === selectedKey;
                        const isToday = key === todayKey;
                        return (
                          <button
                            key={key}
                            type="button"
                            data-day
                            data-today={isToday || undefined}
                            aria-pressed={on}
                            aria-label={`${c.d} ${text.monthsGenitive[c.m]} ${c.y}`}
                            disabled={!!blocked}
                            onClick={() => pickDay(c.y, c.m, c.d)}
                            className={cn(
                              "tabular-nums-mono inline-flex aspect-square min-h-9 items-center justify-center rounded-[var(--radius-sm)] text-sm transition-colors duration-[150ms] disabled:cursor-not-allowed disabled:opacity-30",
                              on
                                ? "bg-primary font-semibold text-primary-foreground"
                                : "hover:bg-foreground/[0.07]",
                              !on &&
                                (outside
                                  ? "text-subtle-foreground/70"
                                  : "text-foreground"),
                              !on &&
                                isToday &&
                                "ring-1 ring-primary/70 ring-inset",
                            )}
                          >
                            {c.d}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {withTime ? (
                    <div className="flex gap-2 border-t border-border pt-3 sm:w-[150px] sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                      {timeColumn("hh", HOURS, text.hours)}
                      {timeColumn("mm", MINUTES, text.minutes)}
                    </div>
                  ) : null}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setView({
                          y: today.getFullYear(),
                          m: today.getMonth(),
                        });
                        pickDay(
                          today.getFullYear(),
                          today.getMonth(),
                          today.getDate(),
                        );
                      }}
                      className="min-h-9 rounded-[var(--radius-sm)] px-2.5 text-sm font-medium text-foreground hover:bg-foreground/[0.07]"
                    >
                      {text.today}
                    </button>
                    {!required && current ? (
                      <button
                        type="button"
                        onClick={() => {
                          emit("");
                          close();
                        }}
                        className="min-h-9 rounded-[var(--radius-sm)] px-2.5 text-sm font-medium text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
                      >
                        {text.clear}
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => close()}
                    className="min-h-9 rounded-[var(--radius-sm)] bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    {text.done}
                  </button>
                </div>
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  );
});
