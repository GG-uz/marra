import Image from "next/image";
import { cn } from "@/lib/utils";

export type MarraLogoVariant = "full" | "symbol";
/** "auto" renders both artworks; CSS shows the one for the current `data-theme`. */
export type MarraLogoTheme = "dark" | "light" | "auto";
export type MarraLogoSize = "header" | "sm" | "md" | "lg";

// One full-size artwork per theme; next/image serves a resized, compressed
// copy (WebP/AVIF) at the displayed size. The files themselves stay untouched.
const ASSET_SRC = {
  full: { dark: "/brand/marra-logo-dark.png", light: "/brand/marra-logo-light.png" },
  symbol: { dark: "/brand/marra-symbol-dark.png", light: "/brand/marra-symbol-light.png" },
} as const;

/** Displayed size in CSS px (largest breakpoint); keeps the artwork's ratio. */
const DISPLAY_SIZE: Record<MarraLogoVariant, Record<MarraLogoSize, { width: number; height: number }>> = {
  full: {
    header: { width: 72, height: 48 },
    sm: { width: 60, height: 40 },
    md: { width: 84, height: 56 },
    lg: { width: 120, height: 80 },
  },
  symbol: {
    header: { width: 63, height: 36 },
    sm: { width: 49, height: 28 },
    md: { width: 70, height: 40 },
    lg: { width: 98, height: 56 },
  },
};

const SIZE_CLASSES: Record<MarraLogoVariant, Record<MarraLogoSize, string>> = {
  full: {
    header: "h-11 w-auto sm:h-12",
    sm: "h-10 w-auto",
    md: "h-14 w-auto",
    lg: "h-16 w-auto sm:h-20",
  },
  symbol: {
    header: "h-8 w-auto sm:h-9",
    sm: "h-7 w-auto",
    md: "h-10 w-auto",
    lg: "h-14 w-auto",
  },
};

export function MarraLogo({
  variant = "full",
  theme = "dark",
  size = "header",
  alt = "MARRA",
  priority = false,
  className,
}: {
  variant?: MarraLogoVariant;
  theme?: MarraLogoTheme;
  size?: MarraLogoSize;
  alt?: string;
  priority?: boolean;
  className?: string;
}) {
  // Both artworks are in the page, so the theme toggle swaps the logo in the
  // same frame as the colour tokens instead of waiting for a server refresh.
  if (theme === "auto") {
    return (
      <>
        <LogoImage variant={variant} theme="dark" size={size} alt={alt} priority={priority} className={cn("marra-logo-dark", className)} />
        <LogoImage variant={variant} theme="light" size={size} alt={alt} className={cn("marra-logo-light", className)} />
      </>
    );
  }
  return (
    <LogoImage variant={variant} theme={theme} size={size} alt={alt} priority={priority} className={className} />
  );
}

function LogoImage({
  variant,
  theme,
  size,
  alt,
  priority = false,
  className,
}: {
  variant: MarraLogoVariant;
  theme: "dark" | "light";
  size: MarraLogoSize;
  alt: string;
  priority?: boolean;
  className?: string;
}) {
  const { width, height } = DISPLAY_SIZE[variant][size];

  return (
    // Lazy, so the artwork for the inactive theme (display: none) is never
    // downloaded; fetchPriority still puts the visible header logo first.
    <Image
      src={ASSET_SRC[variant][theme]}
      alt={alt}
      width={width}
      height={height}
      fetchPriority={priority ? "high" : undefined}
      className={cn(
        "block shrink-0 self-start select-none object-contain object-left",
        SIZE_CLASSES[variant][size],
        className
      )}
    />
  );
}
