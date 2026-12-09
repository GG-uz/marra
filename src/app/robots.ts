import type { MetadataRoute } from "next";
import { resolveSiteBaseUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  const origin = resolveSiteBaseUrl().origin;

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/admin",
          "/organizer",
          "/dashboard",
          "/invite",
          "/login",
          "/forgot-password",
          "/reset-password",
          "/confirm-email",
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
