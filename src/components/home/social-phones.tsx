"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { Music2, Send } from "lucide-react";
import {
  SOCIAL_LABELS,
  type SocialAccount,
  type SocialNetwork,
} from "@/lib/config/social";

/**
 * Homepage social block: one drawn phone per official account. When the row
 * scrolls into view the phones rise from below one by one. Pure CSS motion
 * (`.marra-phones` in globals.css); with reduced motion they just appear.
 */
export function SocialPhones({
  accounts,
  copy,
}: {
  accounts: readonly SocialAccount[];
  copy: ScreenCopy & { openLabel: string };
}) {
  const rowRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      row.dataset.state = "in";
      return;
    }
    row.dataset.state = "out";
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          row.dataset.state = "in";
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  return (
    <ul
      ref={rowRef}
      className="marra-phones"
      style={{ "--count": accounts.length } as CSSProperties}
    >
      {accounts.map((account, index) => (
        <li
          key={account.network}
          className="marra-phone-slot"
          style={{ "--i": index } as CSSProperties}
        >
          <a
            href={account.url}
            target="_blank"
            rel="noopener noreferrer"
            className="marra-phone-link"
            aria-label={`${copy.openLabel}: ${SOCIAL_LABELS[account.network]} @${account.handle}`}
          >
            <PhoneFrame>
              <ProfileScreen account={account} copy={copy} />
            </PhoneFrame>
            <span className="marra-phone-pill" aria-hidden="true">
              <NetworkGlyph network={account.network} />
              {SOCIAL_LABELS[account.network]}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** A large flagship-style phone: thin titanium edge, black bezel, island. */
function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <span className="marra-phone" aria-hidden="true">
      <span className="marra-phone-screen">
        <span className="marra-phone-island" />
        {children}
      </span>
    </span>
  );
}

interface ScreenCopy {
  name: string;
  bio: string;
  follow: string;
  posts: string;
  channel: string;
  home: string;
  videos: string;
}

const ACCENT: Record<SocialNetwork, string> = {
  instagram: "#0095F6",
  telegram: "#2AABEE",
  youtube: "#F1F1F1",
  tiktok: "#FE2C55",
};

/** A drawn profile page of the account (no invented follower counts). */
function ProfileScreen({
  account,
  copy,
}: {
  account: SocialAccount;
  copy: ScreenCopy;
}) {
  if (account.network === "telegram") {
    return <TelegramScreen account={account} copy={copy} />;
  }
  if (account.network === "youtube") {
    return <YouTubeScreen account={account} copy={copy} />;
  }
  const accent = ACCENT[account.network];
  return (
    <span className="marra-screen">
      <span className="marra-screen-status">
        <span>9:41</span>
        <StatusIcons />
      </span>
      <span className="marra-screen-bar">
        <span className="marra-screen-back" />
        <span className="marra-screen-handle">{account.handle}</span>
        <span className="marra-screen-dots" />
      </span>
      <span className="marra-screen-head">
        <span className="marra-screen-avatar">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/marra-app-icon-512.png" alt="" width={64} height={64} />
        </span>
        <span className="marra-screen-name">{copy.name}</span>
        <span className="marra-screen-bio">{copy.bio}</span>
        <span className="marra-screen-site">marraapp.uz</span>
      </span>
      <span
        className="marra-screen-follow"
        style={{
          background: accent,
          color: "#FFFFFF",
        }}
      >
        {copy.follow}
      </span>
      <span className="marra-screen-tabs">
        <span className="is-active">{copy.posts}</span>
      </span>
      <span className="marra-screen-grid">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={`marra-tile marra-tile--${i % 3}`} />
        ))}
      </span>
    </span>
  );
}

/** A drawn Telegram channel: header, a few post bubbles, the join bar. */
function TelegramScreen({
  account,
  copy,
}: {
  account: SocialAccount;
  copy: ScreenCopy;
}) {
  return (
    <span className="marra-screen marra-screen--tg">
      <span className="marra-screen-status">
        <span>9:41</span>
        <StatusIcons />
      </span>
      <span className="marra-tg-bar">
        <span className="marra-screen-back" />
        <span className="marra-tg-avatar">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/marra-app-icon-512.png" alt="" width={40} height={40} />
        </span>
        <span className="marra-tg-title">
          <span className="marra-tg-name">{copy.name}</span>
          <span className="marra-tg-sub">
            {copy.channel} · @{account.handle}
          </span>
        </span>
      </span>
      <span className="marra-tg-feed">
        <span className="marra-tg-post">
          <span className="marra-tg-media" />
          <span className="marra-tg-line" style={{ width: "92%" }} />
          <span className="marra-tg-line" style={{ width: "70%" }} />
        </span>
        <span className="marra-tg-post">
          <span className="marra-tg-line" style={{ width: "86%" }} />
          <span className="marra-tg-line" style={{ width: "94%" }} />
          <span className="marra-tg-line" style={{ width: "48%" }} />
        </span>
        <span className="marra-tg-post">
          <span className="marra-tg-media marra-tg-media--alt" />
          <span className="marra-tg-line" style={{ width: "64%" }} />
        </span>
      </span>
      <span className="marra-tg-join">{copy.follow}</span>
    </span>
  );
}

/** A drawn YouTube channel page: banner, avatar, subscribe, video list. */
function YouTubeScreen({
  account,
  copy,
}: {
  account: SocialAccount;
  copy: ScreenCopy;
}) {
  return (
    <span className="marra-screen marra-screen--yt">
      <span className="marra-screen-status">
        <span>9:41</span>
        <StatusIcons />
      </span>
      <span className="marra-screen-bar">
        <span className="marra-screen-back" />
        <span className="marra-screen-handle">{copy.name}</span>
        <span className="marra-screen-dots" />
      </span>
      <span className="marra-yt-banner" />
      <span className="marra-yt-head">
        <span className="marra-yt-avatar">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/marra-app-icon-512.png" alt="" width={56} height={56} />
        </span>
        <span className="marra-yt-title">
          <span className="marra-yt-name">{copy.name}</span>
          <span className="marra-yt-handle">@{account.handle}</span>
        </span>
      </span>
      <span className="marra-yt-bio">{copy.bio}</span>
      <span className="marra-yt-subscribe">{copy.follow}</span>
      <span className="marra-yt-tabs">
        <span>{copy.home}</span>
        <span className="is-active">{copy.videos}</span>
        <span>Shorts</span>
      </span>
      <span className="marra-yt-list">
        {[0, 1].map((i) => (
          <span key={i} className="marra-yt-video">
            <span className={`marra-yt-thumb marra-tile--${i === 0 ? 0 : 2}`}>
              <span className="marra-yt-play" />
            </span>
            <span className="marra-tg-line" style={{ width: i === 0 ? "88%" : "72%" }} />
            <span className="marra-yt-meta" style={{ width: i === 0 ? "46%" : "38%" }} />
          </span>
        ))}
      </span>
    </span>
  );
}

/** Right side of the status bar: signal bars, LTE, battery. */
function StatusIcons() {
  return (
    <span className="marra-screen-status-icons">
      <svg viewBox="0 0 18 12" className="marra-status-signal">
        <rect x="0" y="8" width="3" height="4" rx="0.8" />
        <rect x="5" y="5.5" width="3" height="6.5" rx="0.8" />
        <rect x="10" y="3" width="3" height="9" rx="0.8" />
        <rect x="15" y="0" width="3" height="12" rx="0.8" />
      </svg>
      <span className="marra-status-lte">LTE</span>
      <svg viewBox="0 0 27 13" className="marra-status-battery">
        <rect x="0.6" y="0.6" width="22.8" height="11.8" rx="3.4" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.2" />
        <rect x="2.2" y="2.2" width="16" height="8.6" rx="2" />
        <path d="M25 4.4v4.2c.9-.3 1.5-1.1 1.5-2.1s-.6-1.8-1.5-2.1z" fillOpacity="0.45" />
      </svg>
    </span>
  );
}

function NetworkGlyph({ network }: { network: SocialNetwork }) {
  if (network === "telegram") {
    return <Send className="size-4 shrink-0 text-[#2AABEE]" />;
  }
  if (network === "tiktok") {
    return <Music2 className="size-4 shrink-0" />;
  }
  if (network === "youtube") {
    return (
      <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none">
        <rect x="2" y="5" width="20" height="14" rx="4" fill="#FF0033" />
        <path d="M10 9l5 3-5 3z" fill="#fff" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none">
      <defs>
        <linearGradient id="marra-ig" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#FEDA75" />
          <stop offset="0.35" stopColor="#FA7E1E" />
          <stop offset="0.65" stopColor="#D62976" />
          <stop offset="1" stopColor="#4F5BD5" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="18" height="18" rx="5.5" stroke="url(#marra-ig)" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" stroke="url(#marra-ig)" strokeWidth="2" />
      <circle cx="17.2" cy="6.8" r="1.2" fill="url(#marra-ig)" />
    </svg>
  );
}
