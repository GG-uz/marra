"use client";

import {
  useLayoutEffect,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

const GAP = 6;
const MARGIN = 8;

/**
 * Fixed position for a popover under (or, without room, above) its trigger.
 * It follows the trigger while the page or any container scrolls, so the
 * popover stays open instead of closing like a native control.
 */
export function usePopoverPosition(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  {
    minWidth = 180,
    maxHeight = 320,
  }: { minWidth?: number; maxHeight?: number } = {},
): CSSProperties | null {
  const [style, setStyle] = useState<CSSProperties | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    function place() {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(Math.max(rect.width, minWidth), vw - MARGIN * 2);
      const left = Math.min(Math.max(rect.left, MARGIN), vw - width - MARGIN);
      const natural = Math.min(
        popoverRef.current?.scrollHeight ?? maxHeight,
        maxHeight,
      );
      const below = vh - rect.bottom - GAP - MARGIN;
      const above = rect.top - GAP - MARGIN;
      const upward = below < Math.min(natural, 220) && above > below;
      const room = Math.max(upward ? above : below, 120);
      setStyle(
        upward
          ? {
              left,
              width,
              bottom: vh - rect.top + GAP,
              maxHeight: Math.min(maxHeight, room),
            }
          : {
              left,
              width,
              top: rect.bottom + GAP,
              maxHeight: Math.min(maxHeight, room),
            },
      );
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    }
    // First pass places the popover; the second one runs once it has
    // rendered and knows its real height.
    frame = requestAnimationFrame(() => {
      place();
      frame = requestAnimationFrame(place);
    });
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [open, triggerRef, popoverRef, minWidth, maxHeight]);

  return open ? style : null;
}
