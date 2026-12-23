"use client";

import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  X,
  LogOut,
  LogIn,
  Building2,
  Users,
  ClipboardList,
  Layers,
  Sun,
  Moon,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
import { LOCALE_COOKIE_NAME } from "@/i18n/config";
import { THEME_COOKIE_NAME, type Theme } from "@/lib/theme";
import type { Dictionary } from "@/i18n/ru";
import type { SessionUser } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, type DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { MarraLogo } from "@/components/brand/marra-logo";
import { LinkPending } from "@/components/ui/nav-pending";

export function HeaderClient({
  locale,
  t,
  user,
  theme,
}: {
  locale: Locale;
  t: Dictionary;
  user: SessionUser | null;
  theme: Theme;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  // Switches answer at once; the server refresh catches up in the background.
  const [shownTheme, setShownTheme] = useOptimistic(theme);
  const [shownLocale, setShownLocale] = useOptimistic(locale);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  // Scroll-linked floating header: --float follows the first FLOAT_DISTANCE
  // pixels of scroll (0 at the top, 1 below), CSS mixes the two looks.
  // Written straight to the style, so scrolling never re-renders React.
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const FLOAT_DISTANCE = 72;
    let frame = 0;
    function update() {
      frame = 0;
      const progress = menuOpen
        ? 0
        : Math.min(1, Math.max(0, window.scrollY / FLOAT_DISTANCE));
      header!.style.setProperty("--float", progress.toFixed(3));
    }
    function onScroll() {
      if (!frame) frame = window.requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleMobileEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        mobileToggleRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleMobileEscape);
    return () => window.removeEventListener("keydown", handleMobileEscape);
  }, [menuOpen]);

  const primaryNavLinks = [
    {
      href: "/rankings",
      label: t.nav.rankings,
      isActive: pathname === "/rankings" || pathname.startsWith("/rankings/"),
    },
    {
      href: "/tournaments",
      label: t.nav.tournaments,
      isActive:
        pathname === "/tournaments" ||
        pathname.startsWith("/tournaments/") ||
        pathname.startsWith("/matches/"),
    },
    {
      href: "/organizations",
      label: t.nav.organizations,
      isActive:
        pathname === "/organizations" ||
        pathname.startsWith("/organizations/") ||
        pathname === "/banks" ||
        pathname.startsWith("/banks/"),
    },
  ];

  // Signed-in users already belong to MARRA: instead of the "what is MARRA" page
  // they get a direct link to their own workspace.
  const workspaceLink = !user
    ? null
    : user.role === "SUPER_ADMIN"
      ? { href: "/admin", label: t.nav.admin }
      : user.role === "ORGANIZER"
        ? { href: "/organizer", label: t.nav.organizer }
        : { href: "/dashboard", label: t.nav.dashboard };
  primaryNavLinks.push(
    workspaceLink
      ? {
          ...workspaceLink,
          isActive:
            pathname === workspaceLink.href ||
            pathname.startsWith(`${workspaceLink.href}/`),
        }
      : {
          href: "/for-organizations",
          label: t.nav.forOrganizations,
          isActive: pathname === "/for-organizations",
        }
  );
  // The super admin also runs tournaments: the organizer console sits in the
  // bar next to the admin panel instead of the account menu.
  if (user?.role === "SUPER_ADMIN") {
    primaryNavLinks.push({
      href: "/organizer",
      label: t.nav.organizer,
      isActive: pathname === "/organizer" || pathname.startsWith("/organizer/"),
    });
  }

  const roleLinks: { href: string; label: string; icon: "org" | "organizer" | "admin" }[] = [];
  if (user?.role === "ORG_MANAGER") {
    roleLinks.push({ href: "/dashboard", label: t.nav.dashboard, icon: "org" });
  }
  if (user?.role === "ORGANIZER" || user?.role === "SUPER_ADMIN") {
    roleLinks.push({ href: "/organizer", label: t.nav.organizer, icon: "organizer" });
  }
  if (user?.role === "SUPER_ADMIN") {
    roleLinks.push({ href: "/admin", label: t.nav.admin, icon: "admin" });
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
    setMenuOpen(false);
    window.location.assign(window.location.origin);
  }

  const accountMenuItems: DropdownMenuItem[] = [];
  if (user) {
    if (user.role === "ORG_MANAGER") {
      accountMenuItems.push(
        {
          label: t.dashboard.profileTab,
          href: "/dashboard",
          icon: <Building2 className="size-4 shrink-0 text-primary" aria-hidden="true" />,
        },
        {
          label: t.dashboard.teamsTab,
          href: "/dashboard/teams",
          icon: <Users className="size-4 shrink-0 text-primary" aria-hidden="true" />,
        },
        {
          label: t.dashboard.applicationsTab,
          href: "/dashboard/applications",
          icon: <ClipboardList className="size-4 shrink-0 text-primary" aria-hidden="true" />,
        }
      );
    }
    // Organizer console and admin panel are already in the bar.
    accountMenuItems.push({
      label: t.nav.logout,
      onClick: handleLogout,
      icon: <LogOut className="size-4 shrink-0" aria-hidden="true" />,
      variant: "danger",
    });
  }

  function switchLocale(nextLocale: Locale) {
    if (nextLocale === locale) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${LOCALE_COOKIE_NAME}=${nextLocale}; Path=/; Max-Age=${
      60 * 60 * 24 * 365
    }; SameSite=Lax${secure}`;
    startTransition(() => {
      setShownLocale(nextLocale);
      router.refresh();
    });
  }

  function toggleTheme() {
    const nextTheme: Theme = theme === "dark" ? "light" : "dark";
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${THEME_COOKIE_NAME}=${nextTheme}; Path=/; Max-Age=${
      60 * 60 * 24 * 365
    }; SameSite=Lax${secure}`;
    // Swap tokens instantly; the refresh then re-renders theme-specific logo assets.
    const root = document.documentElement;
    root.dataset.theme = nextTheme;
    root.style.colorScheme = nextTheme;
    startTransition(() => {
      setShownTheme(nextTheme);
      router.refresh();
    });
  }

  const themeToggleLabel =
    shownTheme === "dark" ? t.nav.themeToLight : t.nav.themeToDark;

  const isLoginActive = pathname === "/login";

  return (
    <header
      ref={headerRef}
      className="marra-header sticky top-0 z-300"
    >
      <span
        className="marra-busy-line"
        data-active={isPending ? "true" : undefined}
        aria-hidden="true"
      />
      <div className="marra-header-bar bsl-container flex min-h-[72px] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3 xl:gap-5 2xl:gap-7">
          <Link
            href="/"
            aria-label={t.brand.tagline}
            onClick={() => setMenuOpen(false)}
            className="hover-lift-text group inline-flex shrink-0 items-center py-1 transition-opacity duration-[230ms] hover:opacity-90"
          >
            <MarraLogo
              variant="full"
              theme="auto"
              size="header"
              alt={t.brand.name}
              priority
              className="h-[38px] self-center object-center sm:h-[42px]"
            />
          </Link>

          <nav
            aria-label={t.nav.primaryNav}
            className="hidden items-center gap-0.5 lg:flex xl:gap-1"
          >
            {primaryNavLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.isActive ? "page" : undefined}
                className={cn(
                  "bsl-nav-link hover-lift-text whitespace-nowrap rounded-[var(--radius-sm)] px-2.5 py-2 text-sm font-medium transition-colors duration-[230ms] xl:px-3 xl:text-[15px]",
                  item.isActive
                    ? "bg-surface/80 text-foreground"
                    : "text-muted-foreground hover:bg-surface/50 hover:text-foreground"
                )}
              >
                {item.label}
                <LinkPending />
              </Link>
            ))}

          </nav>
        </div>

        <div className="hidden shrink-0 items-center gap-2.5 lg:flex xl:gap-3">
          <div
            role="group"
            aria-label={t.nav.language}
            className="inline-flex items-center rounded-[var(--radius-md)] border border-border bg-surface p-0.5"
          >
            <button
              type="button"
              onClick={() => switchLocale("ru")}
              disabled={isPending}
              aria-pressed={shownLocale === "ru"}
              className={cn(
                "min-h-9 cursor-pointer rounded-[var(--radius-sm)] px-2.5 text-sm font-medium transition-[background-color,color] duration-[230ms]",
                shownLocale === "ru"
                  ? "bg-surface-raised text-foreground"
                  : "text-subtle-foreground hover:text-foreground"
              )}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => switchLocale("uz")}
              disabled={isPending}
              aria-pressed={shownLocale === "uz"}
              className={cn(
                "min-h-9 cursor-pointer rounded-[var(--radius-sm)] px-2.5 text-sm font-medium transition-[background-color,color] duration-[230ms]",
                shownLocale === "uz"
                  ? "bg-surface-raised text-foreground"
                  : "text-subtle-foreground hover:text-foreground"
              )}
            >
              UZ
            </button>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            disabled={isPending}
            aria-label={themeToggleLabel}
            title={themeToggleLabel}
            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-subtle-foreground transition-[background-color,border-color,color,transform] duration-[230ms] hover:border-border-strong hover:text-foreground active:scale-[0.94] active:duration-[90ms] [&_svg]:transition-transform [&_svg]:duration-[400ms] hover:[&_svg]:rotate-[18deg]"
          >
            <IconSwap first={shownTheme === "dark"} a={<Sun className="size-[18px]" />} b={<Moon className="size-[18px]" />} />
          </button>

          <span className="h-5 w-px bg-border" aria-hidden="true" />

          {user ? (
            <DropdownMenu
              avatar={initialsOf(user.fullName)}
              triggerLabel={`${t.common.accountMenu}: ${user.fullName}`}
              headerTitle={user.fullName}
              headerSubtitle={`${t.roles[user.role]} — ${user.email}`}
              items={accountMenuItems}
            />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                aria-current={isLoginActive ? "page" : undefined}
                className={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  isLoginActive ? "bg-surface text-foreground" : ""
                )}
              >
                <LogIn className="size-4 shrink-0 text-subtle-foreground" aria-hidden="true" />
                {t.nav.login}
              </Link>
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ variant: "secondary", size: "sm" }),
                  "border-primary/45 bg-primary/10 text-foreground hover:border-primary hover:bg-primary hover:text-primary-foreground"
                )}
              >
                {t.nav.register}
              </Link>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => switchLocale(shownLocale === "ru" ? "uz" : "ru")}
            disabled={isPending}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-sm font-medium text-foreground transition-colors duration-[230ms] hover:border-border-strong hover:bg-surface-raised"
            aria-label={t.nav.switchLanguage}
          >
            {shownLocale === "ru" ? "UZ" : "RU"}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            disabled={isPending}
            aria-label={themeToggleLabel}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-foreground transition-colors duration-[230ms] hover:border-border-strong hover:bg-surface-raised"
          >
            <IconSwap first={shownTheme === "dark"} a={<Sun className="size-5" />} b={<Moon className="size-5" />} />
          </button>
          <button
            ref={mobileToggleRef}
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? t.nav.menuClose : t.nav.menuOpen}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-foreground transition-colors duration-[230ms] hover:border-border-strong hover:bg-surface-raised"
          >
            <IconSwap first={!menuOpen} a={<Menu className="size-5" />} b={<X className="size-5" />} />
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div
          id="mobile-navigation"
          className="bsl-enter border-t border-border bg-surface lg:hidden"
        >
          <div className="bsl-container flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1">
              <p className="px-3 text-xs font-medium text-subtle-foreground">
                {t.nav.groupCompetitions}
              </p>
              {primaryNavLinks.slice(0, 3).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={item.isActive ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    "flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[230ms]",
                    item.isActive
                      ? "bg-surface-raised text-foreground"
                      : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </div>

            {user ? null : (
            <div className="flex flex-col gap-1 border-t border-border pt-3">
              <p className="px-3 text-xs font-medium text-subtle-foreground">
                {t.nav.groupPlatform}
              </p>
              <Link
                href="/for-organizations"
                aria-current={pathname === "/for-organizations" ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={cn(
                  "flex min-h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[230ms]",
                  pathname === "/for-organizations"
                    ? "bg-surface-raised text-foreground"
                    : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                )}
              >
                <Layers className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t.nav.forOrganizations}</span>
              </Link>
            </div>
            )}

            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <p className="px-3 text-xs font-medium text-subtle-foreground">
                {t.nav.groupAccount}
              </p>
              {user ? (
                <>
                  {roleLinks.map((item) => {
                    const active =
                      pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setMenuOpen(false)}
                        className={cn(
                          "flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[230ms]",
                          active
                            ? "bg-surface-raised text-foreground"
                            : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                        )}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                  <p className="px-3 text-sm text-muted-foreground">
                    {user.fullName}
                  </p>
                  <Button
                    variant="outline"
                    onClick={handleLogout}
                    className="w-full"
                  >
                    {t.nav.logout}
                  </Button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      buttonVariants({ variant: "secondary" }),
                      "w-full"
                    )}
                  >
                    <LogIn className="size-4 shrink-0" aria-hidden="true" />
                    {t.nav.login}
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      buttonVariants({ variant: "primary" }),
                      "w-full"
                    )}
                  >
                    {t.nav.register}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}

/** "MARRA Super Administrator" -> "MS"; single word -> first letter. */
function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

/** Two icons in one spot: the change crossfades through a short blur. */
function IconSwap({
  first,
  a,
  b,
}: {
  first: boolean;
  a: React.ReactNode;
  b: React.ReactNode;
}) {
  return (
    <span className="marra-icon-swap" aria-hidden="true">
      <span data-shown={first ? "true" : undefined}>{a}</span>
      <span data-shown={first ? undefined : "true"}>{b}</span>
    </span>
  );
}
