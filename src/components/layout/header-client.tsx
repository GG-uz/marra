"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  X,
  LogOut,
  LogIn,
  Shield,
  Trophy,
  Building2,
  Users,
  ClipboardList,
  Layers,
  User as UserIcon,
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
  const mobileToggleRef = useRef<HTMLButtonElement>(null);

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
    {
      href: "/for-organizations",
      label: t.nav.forOrganizations,
      isActive: pathname === "/for-organizations",
    },
  ];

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
    if (user.role === "ORGANIZER" || user.role === "SUPER_ADMIN") {
      accountMenuItems.push({
        label: t.nav.organizer,
        href: "/organizer",
        icon: <Trophy className="size-4 shrink-0 text-primary" aria-hidden="true" />,
      });
    }
    if (user.role === "SUPER_ADMIN") {
      accountMenuItems.push({
        label: t.nav.admin,
        href: "/admin",
        icon: <Shield className="size-4 shrink-0 text-primary" aria-hidden="true" />,
      });
    }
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
      router.refresh();
    });
  }

  const themeToggleLabel =
    theme === "dark" ? t.nav.themeToLight : t.nav.themeToDark;
  const ThemeIcon = theme === "dark" ? Sun : Moon;

  const isLoginActive = pathname === "/login";

  return (
    <header className="sticky top-0 z-300 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="bsl-container flex min-h-[72px] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3 xl:gap-5 2xl:gap-7">
          <Link
            href="/"
            aria-label={t.brand.tagline}
            onClick={() => setMenuOpen(false)}
            className="hover-lift-text group inline-flex shrink-0 items-center py-1 transition-opacity duration-[230ms] hover:opacity-90"
          >
            <MarraLogo
              variant="full"
              theme={theme}
              size="header"
              alt={t.brand.name}
              priority
              className="h-[38px] self-center object-center sm:h-[42px]"
            />
          </Link>

          <nav
            aria-label="Primary"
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
              </Link>
            ))}

            {roleLinks.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    // These links are always available in the account dropdown. A single role link
                    // fits the bar from xl; several (super admin) never fit next to RU/UZ + account,
                    // so they stay in the dropdown only and the header never overlaps.
                    "bsl-nav-link hover-lift-text hidden items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] px-2.5 py-2 text-sm font-medium transition-colors duration-[230ms] xl:px-3 xl:text-[15px]",
                    roleLinks.length === 1 ? "xl:inline-flex" : null,
                    active
                      ? "bg-surface-raised/85 text-foreground"
                      : "text-muted-foreground hover:bg-surface/50 hover:text-foreground"
                  )}
                >
                  {item.icon === "admin" ? (
                    <Shield className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : item.icon === "organizer" ? (
                    <Trophy className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <Building2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  )}
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden shrink-0 items-center gap-2.5 lg:flex xl:gap-3">
          <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center rounded-[var(--radius-md)] border border-border bg-surface p-0.5"
          >
            <button
              type="button"
              onClick={() => switchLocale("ru")}
              disabled={isPending}
              aria-pressed={locale === "ru"}
              className={cn(
                "min-h-9 cursor-pointer rounded-[var(--radius-sm)] px-2.5 text-sm font-medium transition-[background-color,color] duration-[230ms]",
                locale === "ru"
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
              aria-pressed={locale === "uz"}
              className={cn(
                "min-h-9 cursor-pointer rounded-[var(--radius-sm)] px-2.5 text-sm font-medium transition-[background-color,color] duration-[230ms]",
                locale === "uz"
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
            <ThemeIcon className="size-[18px]" aria-hidden="true" />
          </button>

          <span className="h-5 w-px bg-border" aria-hidden="true" />

          {user ? (
            <div className="flex items-center gap-2">
              <DropdownMenu
                triggerLabel={user.fullName}
                triggerIcon={
                  <UserIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                }
                headerTitle={user.fullName}
                headerSubtitle={`${t.roles[user.role]} — ${user.email}`}
                items={accountMenuItems}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={handleLogout}
                disabled={isPending}
              >
                <LogOut className="size-4 shrink-0" aria-hidden="true" />
                {t.nav.logout}
              </Button>
            </div>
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
            onClick={() => switchLocale(locale === "ru" ? "uz" : "ru")}
            disabled={isPending}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-sm font-medium text-foreground transition-colors duration-[230ms] hover:border-border-strong hover:bg-surface-raised"
            aria-label={locale === "ru" ? "Switch to Uzbek" : "Переключить на русский"}
          >
            {locale === "ru" ? "UZ" : "RU"}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            disabled={isPending}
            aria-label={themeToggleLabel}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-foreground transition-colors duration-[230ms] hover:border-border-strong hover:bg-surface-raised"
          >
            <ThemeIcon className="size-5" aria-hidden="true" />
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
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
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
