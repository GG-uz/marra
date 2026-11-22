import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function EmptyState({
  message,
  actionHref,
  actionLabel,
  className,
}: {
  message: string;
  actionHref?: string;
  actionLabel?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-4 rounded-[var(--radius-md)] border border-border bg-surface/60 px-5 py-7 sm:px-6",
        className
      )}
    >
      <p className="max-w-[56ch] text-[15px] leading-relaxed text-muted-foreground">
        {message}
      </p>
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
