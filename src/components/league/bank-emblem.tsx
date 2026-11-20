import { cn } from "@/lib/utils";

export function BankEmblem({
  name,
  shortName,
  logoUrl,
  size = "md",
  className,
}: {
  name: string;
  shortName: string;
  logoUrl?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizeClass =
    size === "sm"
      ? "size-9 text-xs"
      : size === "lg"
        ? "size-16 text-lg"
        : "size-11 text-sm";

  if (logoUrl) {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface-raised",
          sizeClass,
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoUrl}
          alt={name}
          width={size === "lg" ? 64 : size === "sm" ? 36 : 44}
          height={size === "lg" ? 64 : size === "sm" ? 36 : 44}
          className="size-full object-contain p-1"
        />
      </div>
    );
  }

  const initials = shortName.trim().slice(0, 4).toUpperCase();
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border-strong bg-surface-raised font-display font-bold text-foreground",
        sizeClass,
        className
      )}
    >
      {initials}
    </div>
  );
}
