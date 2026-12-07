/** Admin sections, one shown at a time; the choice lives in `?tab=`. */
export const ADMIN_TABS = [
  "applications",
  "organizations",
  "tournaments",
  "users",
  "invitations",
  "seasons",
  "audit",
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export const PANEL_IDS: Record<AdminTab, string> = {
  applications: "admin-applications",
  organizations: "admin-banks",
  tournaments: "admin-tournaments",
  users: "admin-users",
  invitations: "admin-invitations",
  seasons: "admin-seasons-venues",
  audit: "admin-audit",
};

/** Division filter over the admin lists; the choice lives in `?div=`. */
export const ADMIN_DIVISIONS = ["ALL", "UNIVERSITY", "CORPORATE", "SCHOOL"] as const;
export type AdminDivision = (typeof ADMIN_DIVISIONS)[number];

export function isAdminDivision(value: unknown): value is AdminDivision {
  return typeof value === "string" && (ADMIN_DIVISIONS as readonly string[]).includes(value);
}

export function isAdminTab(value: unknown): value is AdminTab {
  return typeof value === "string" && (ADMIN_TABS as readonly string[]).includes(value);
}
