import type { MetadataRoute } from "next";
import { resolveSiteBaseUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  const origin = resolveSiteBaseUrl().origin;

  return {
    rules: [
      {
        userAgent: "*",
        // Organization logos are served from /api/uploads/; let crawlers load
        // them so public pages and their logos show up in search.
        allow: ["/", "/api/uploads/"],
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
