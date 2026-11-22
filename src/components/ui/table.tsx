import * as React from "react";
import { cn } from "@/lib/utils";

export function DataTableWrap({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "w-full overflow-x-auto rounded-[var(--radius-md)] border border-border bg-background",
        className
      )}
    >
      {children}
    </div>
  );
}

export function DataTable({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <table
      className={cn(
        "w-full border-collapse text-left [&_tbody_tr:last-child_td]:border-b-0",
        className
      )}
    >
      {children}
    </table>
  );
}

export function DataTh({
  children,
  className,
  align = "left",
}: {
  children: React.ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
}) {
  return (
    <th
      scope="col"
      className={cn(
        "relative border-b border-border-strong bg-surface/85 px-3 py-3 text-xs font-semibold tracking-[0.03em] text-subtle-foreground whitespace-nowrap [&:has([role=tooltip])]:z-30",
        align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left",
        className
      )}
    >
      {children}
    </th>
  );
}

export function DataTd({
  children,
  className,
  align = "left",
}: {
  children: React.ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
}) {
  return (
    <td
      className={cn(
        "border-b border-border/60 px-3 py-3.5 text-[15px] text-foreground align-middle",
        align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left",
        className
      )}
    >
      {children}
    </td>
  );
}
