import { cn } from "@/lib/utils";

export type MarraLogoVariant = "full" | "symbol";
/** "auto" renders both artworks; CSS shows the one for the current `data-theme`. */
export type MarraLogoTheme = "dark" | "light" | "auto";
export type MarraLogoSize = "header" | "sm" | "md" | "lg";

const ASSET_MAP = {
  full: {
    dark: {
      header: { src: "/brand/marra-logo-dark-sm.png", width: 290, height: 194 },
      sm: { src: "/brand/marra-logo-dark-sm.png", width: 290, height: 194 },
      md: { src: "/brand/marra-logo-dark.png", width: 580, height: 388 },
      lg: { src: "/brand/marra-logo-dark.png", width: 580, height: 388 },
    },
    light: {
      header: { src: "/brand/marra-logo-light.png", width: 580, height: 388 },
      sm: { src: "/brand/marra-logo-light.png", width: 580, height: 388 },
      md: { src: "/brand/marra-logo-light.png", width: 580, height: 388 },
      lg: { src: "/brand/marra-logo-light.png", width: 580, height: 388 },
    },
  },
  symbol: {
    dark: {
      header: { src: "/brand/marra-symbol-dark.png", width: 256, height: 146 },
      sm: { src: "/brand/marra-symbol-dark.png", width: 256, height: 146 },
      md: { src: "/brand/marra-symbol-dark.png", width: 256, height: 146 },
      lg: { src: "/brand/marra-symbol-dark.png", width: 256, height: 146 },
    },
    light: {
      header: { src: "/brand/marra-symbol-light.png", width: 256, height: 146 },
      sm: { src: "/brand/marra-symbol-light.png", width: 256, height: 146 },
      md: { src: "/brand/marra-symbol-light.png", width: 256, height: 146 },
      lg: { src: "/brand/marra-symbol-light.png", width: 256, height: 146 },
    },
  },
} as const;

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
  const asset = ASSET_MAP[variant][theme][size];

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={asset.src}
      alt={alt}
      width={asset.width}
      height={asset.height}
      loading="eager"
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={cn(
        "block shrink-0 self-start select-none object-contain object-left",
        SIZE_CLASSES[variant][size],
        className
      )}
    />
  );
}
