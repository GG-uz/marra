import type { Dictionary } from "@/i18n/ru";
import { isSafeHttpsUrl } from "@/lib/validation/schemas";

/** Public "Supported by <sponsor>" strip. Renders nothing when no real sponsor is set. */
export function TournamentSponsor({
  name,
  url,
  logoUrl,
  t,
}: {
  name: string | null;
  url: string | null;
  logoUrl: string | null;
  t: Dictionary;
}) {
  if (!name) return null;

  const safeUrl = url && isSafeHttpsUrl(url) ? url : null;
  const content = (
    <>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- served from our own validated upload route
        <img
          src={logoUrl}
          alt=""
          width={40}
          height={40}
          className="size-10 shrink-0 rounded-[var(--radius-sm)] border border-border bg-background object-contain p-1"
        />
      ) : null}
      <span className="flex min-w-0 flex-col">
        <span className="text-xs text-subtle-foreground">{t.marra.sponsor.supportedBy}</span>
        <span className="truncate font-semibold text-foreground">{name}</span>
      </span>
    </>
  );

  return (
    <div
      data-testid="tournament-sponsor"
      className="inline-flex max-w-full items-center gap-3 self-start rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2.5"
    >
      {safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="sponsored noopener noreferrer"
          className="inline-flex min-w-0 items-center gap-3 rounded-[var(--radius-sm)] hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {content}
        </a>
      ) : (
        content
      )}
    </div>
  );
}
