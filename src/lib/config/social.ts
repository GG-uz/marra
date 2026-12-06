/**
 * MARRA's official social accounts, shown on the homepage as phones and in
 * the site's structured data. Real accounts only: add one here when it
 * exists, and the homepage gets one more phone.
 */
export type SocialNetwork = "instagram" | "telegram" | "youtube" | "tiktok";

export interface SocialAccount {
  network: SocialNetwork;
  /** Handle as shown in the app, without "@". */
  handle: string;
  url: string;
}

export const SOCIAL_ACCOUNTS: readonly SocialAccount[] = [
  {
    network: "instagram",
    handle: "marra.platform",
    url: "https://www.instagram.com/marra.platform/",
  },
  {
    network: "telegram",
    handle: "marraapp",
    url: "https://t.me/marraapp",
  },
  {
    network: "youtube",
    handle: "marra_uz",
    url: "https://www.youtube.com/channel/UCNgN6Gwd3hwfwOOgMvjTBkA",
  },
];

export const SOCIAL_LABELS: Record<SocialNetwork, string> = {
  instagram: "Instagram",
  telegram: "Telegram",
  youtube: "YouTube",
  tiktok: "TikTok",
};
