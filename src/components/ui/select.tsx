"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePopoverPosition } from "@/components/ui/use-popover-position";

const triggerClasses =
  "flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-left text-base text-foreground transition-[border-color,background-color,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-border-strong hover:bg-surface-raised/55 focus-visible:border-primary/80 focus-visible:bg-surface-raised/75 focus-visible:shadow-[0_0_0_3px_var(--color-accent-a16)] disabled:cursor-not-allowed disabled:opacity-55";

type SelectOption = {
  value: string;
  label: React.ReactNode;
  text: string;
  disabled: boolean;
  group?: string;
};

function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return textOf(node.props.children);
  }
  return "";
}

/** Reads the <option>/<optgroup> children a native <select> would get. */
function collectOptions(
  children: React.ReactNode,
  group?: string,
): SelectOption[] {
  const out: SelectOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as {
      value?: string | number;
      children?: React.ReactNode;
      disabled?: boolean;
      label?: string;
    };
    if (child.type === "option") {
      const text = textOf(props.children);
      out.push({
        value: props.value !== undefined ? String(props.value) : text,
        label: props.children,
        text,
        disabled: !!props.disabled,
        group,
      });
    } else if (child.type === "optgroup") {
      out.push(...collectOptions(props.children, props.label));
    } else if (child.type === React.Fragment) {
      out.push(...collectOptions(props.children, group));
    }
  });
  return out;
}

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

/**
 * Drop-in replacement for a native <select>: same props and <option>
 * children, same change event, but a themed list that stays open while the
 * page scrolls. A hidden native <select> keeps forms, `name`, `required` and
 * `defaultValue` working exactly as before.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      className,
      children,
      value,
      defaultValue,
      onChange,
      disabled,
      id,
      style,
      title,
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledBy,
      "aria-describedby": ariaDescribedBy,
      "aria-invalid": ariaInvalid,
      ...nativeProps
    },
    forwardedRef,
  ) {
    const options = React.useMemo(() => collectOptions(children), [children]);
    const nativeRef = React.useRef<HTMLSelectElement | null>(null);
    const triggerRef = React.useRef<HTMLButtonElement>(null);
    const listRef = React.useRef<HTMLUListElement>(null);
    const listId = React.useId();

    const controlled = value !== undefined;
    const [uncontrolled, setUncontrolled] = React.useState(() =>
      String(defaultValue ?? options[0]?.value ?? ""),
    );
    const current = controlled ? String(value) : uncontrolled;
    const selected = options.find((o) => o.value === current) ?? options[0];

    const [open, setOpen] = React.useState(false);
    const [active, setActive] = React.useState(0);
    const typeahead = React.useRef({ text: "", at: 0 });
    const position = usePopoverPosition(open, triggerRef, listRef);

    const setRefs = (el: HTMLSelectElement | null) => {
      nativeRef.current = el;
      if (typeof forwardedRef === "function") forwardedRef(el);
      else if (forwardedRef) forwardedRef.current = el;
    };

    function openList() {
      if (disabled) return;
      const index = options.findIndex((o) => o.value === current);
      setActive(index >= 0 ? index : 0);
      setOpen(true);
    }

    function close(focusTrigger = true) {
      setOpen(false);
      if (focusTrigger) triggerRef.current?.focus();
    }

    // Selecting goes through the hidden native <select> so callers get the
    // same change event (e.target.value) they always did.
    function choose(option: SelectOption) {
      if (option.disabled) return;
      const el = nativeRef.current;
      if (el && el.value !== option.value) {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLSelectElement.prototype,
          "value",
        )?.set;
        setter?.call(el, option.value);
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      close();
    }

    // Focus the list when it opens and keep the active option in view.
    React.useEffect(() => {
      if (!open) return;
      listRef.current?.focus({ preventScroll: true });
    }, [open]);
    React.useEffect(() => {
      if (!open) return;
      listRef.current
        ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }, [active, open]);

    // A click anywhere else closes the list.
    React.useEffect(() => {
      if (!open) return;
      function onPointerDown(event: PointerEvent) {
        const target = event.target as Node;
        if (
          triggerRef.current?.contains(target) ||
          listRef.current?.contains(target)
        )
          return;
        setOpen(false);
      }
      document.addEventListener("pointerdown", onPointerDown);
      return () => document.removeEventListener("pointerdown", onPointerDown);
    }, [open]);

    function move(from: number, step: 1 | -1) {
      for (let i = 1; i <= options.length; i += 1) {
        const next = (from + step * i + options.length) % options.length;
        if (!options[next]?.disabled) return next;
      }
      return from;
    }

    function onTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        openList();
      }
    }

    function onListKeyDown(event: React.KeyboardEvent<HTMLUListElement>) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setActive((i) => move(i, event.key === "ArrowDown" ? 1 : -1));
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        setActive(
          event.key === "Home" ? move(-1, 1) : move(options.length, -1),
        );
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const option = options[active];
        if (option) choose(option);
      } else if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "Tab") {
        close(false);
      } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
        // Type the first letters to jump to an option.
        const now = Date.now();
        const buffer =
          now - typeahead.current.at > 600
            ? event.key
            : typeahead.current.text + event.key;
        typeahead.current = { text: buffer, at: now };
        const match = options.findIndex(
          (o) =>
            !o.disabled &&
            o.text.toLocaleLowerCase().startsWith(buffer.toLocaleLowerCase()),
        );
        if (match >= 0) setActive(match);
      }
    }

    let lastGroup: string | undefined;

    return (
      <>
        <select
          ref={setRefs}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          onChange={(event) => {
            if (!controlled) setUncontrolled(event.target.value);
            onChange?.(event);
          }}
          tabIndex={-1}
          aria-hidden="true"
          aria-invalid={ariaInvalid}
          className="sr-only"
          {...nativeProps}
        >
          {children}
        </select>
        <button
          ref={triggerRef}
          type="button"
          id={id}
          title={title}
          style={style}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          onClick={() => (open ? close() : openList())}
          onKeyDown={onTriggerKeyDown}
          className={cn(
            triggerClasses,
            open && "border-primary/80",
            (ariaInvalid === true || ariaInvalid === "true") &&
              "border-[var(--color-danger)]",
            className,
          )}
        >
          <span
            className={cn(
              "min-w-0 truncate",
              !selected && "text-subtle-foreground",
            )}
          >
            {selected?.label}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-subtle-foreground transition-transform duration-[230ms]",
              open && "rotate-180",
            )}
          />
        </button>
        {open && position
          ? createPortal(
              <ul
                ref={listRef}
                id={listId}
                role="listbox"
                tabIndex={-1}
                aria-label={ariaLabel ?? selected?.text}
                aria-activedescendant={`${listId}-${active}`}
                onKeyDown={onListKeyDown}
                style={position}
                className="fixed z-[400] overflow-y-auto overscroll-contain rounded-[var(--radius-md)] border border-border-strong bg-surface-raised p-1.5 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.45)] outline-none"
              >
                {options.map((option, index) => {
                  const header =
                    option.group && option.group !== lastGroup
                      ? option.group
                      : null;
                  lastGroup = option.group;
                  const isSelected = option.value === selected?.value;
                  return (
                    <React.Fragment
                      key={`${option.group ?? ""}-${option.value}-${index}`}
                    >
                      {header ? (
                        <li
                          role="presentation"
                          className="px-3 pt-2.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-subtle-foreground uppercase"
                        >
                          {header}
                        </li>
                      ) : null}
                      <li
                        id={`${listId}-${index}`}
                        data-index={index}
                        role="option"
                        aria-selected={isSelected}
                        aria-disabled={option.disabled || undefined}
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => choose(option)}
                        onPointerMove={() =>
                          !option.disabled && setActive(index)
                        }
                        className={cn(
                          "flex min-h-11 items-center gap-2.5 rounded-[var(--radius-sm)] px-3 text-[15px] text-foreground sm:min-h-10",
                          option.disabled
                            ? "cursor-not-allowed opacity-45"
                            : "cursor-pointer",
                          index === active &&
                            !option.disabled &&
                            "bg-foreground/[0.07]",
                          isSelected && "font-semibold",
                        )}
                      >
                        <Check
                          aria-hidden="true"
                          className={cn(
                            "size-4 shrink-0 text-primary",
                            !isSelected && "invisible",
                          )}
                        />
                        <span className="min-w-0">{option.label}</span>
                      </li>
                    </React.Fragment>
                  );
                })}
              </ul>,
              document.body,
            )
          : null}
      </>
    );
  },
);
