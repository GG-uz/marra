"use client";

import { useTransition, type FormEvent, type ReactNode } from "react";
import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";

/**
 * Lights the header's busy line while a navigation is on its way (globals.css
 * watches for `data-nav-pending`). Needed where no skeleton appears: filters
 * and season links change only the query, so Next keeps the old page on screen.
 */
function PendingMark({ pending }: { pending: boolean }) {
  return <span hidden data-nav-pending={pending ? "true" : undefined} />;
}

/** Put inside a `<Link>`. */
export function LinkPending() {
  return <PendingMark pending={useLinkStatus().pending} />;
}

/** GET filter form without a full page reload; still a plain form without JS. */
export function FilterForm({
  action,
  className,
  children,
}: {
  action: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const qs = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim() && value !== "all") {
        qs.set(key, value.trim());
      }
    }
    const query = qs.toString();
    startTransition(() => router.push(query ? `${action}?${query}` : action));
  }

  return (
    <form
      method="GET"
      action={action}
      onSubmit={handleSubmit}
      aria-busy={pending || undefined}
      className={className}
    >
      <PendingMark pending={pending} />
      {children}
    </form>
  );
}
