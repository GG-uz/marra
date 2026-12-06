import type { ComponentProps } from "react";
import { MarraLogo } from "@/components/brand/marra-logo";

/** Logo that follows the site theme (both artworks, switched by CSS). */
export function ThemedMarraLogo(
  props: Omit<ComponentProps<typeof MarraLogo>, "theme">
) {
  return <MarraLogo {...props} theme="auto" />;
}
