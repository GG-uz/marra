import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export function EmptyState({
  message,
  actionHref,
  actionLabel,
}: {
  message: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="mt-6 flex flex-col items-start gap-4 rounded-[var(--radius-md)] border border-border bg-surface/60 px-6 py-8">
      <p className="max-w-[56ch] text-[15px] text-muted-foreground">{message}</p>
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
