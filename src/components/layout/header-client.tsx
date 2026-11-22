"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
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
  ClipboardCheck,
  Compass,
  Info,
  Layers,
  ChevronDown,
  User as UserIcon,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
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
}: {
  locale: Locale;
  t: Dictionary;
  user: SessionUser | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [banksMenuOpen, setBanksMenuOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const banksMenuId = useId();
  const banksMenuRootRef = useRef<HTMLDivElement>(null);
  const banksTriggerRef = useRef<HTMLButtonElement>(null);
  const banksPanelRef = useRef<HTMLDivElement>(null);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!banksMenuOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (
        banksMenuRootRef.current &&
        !banksMenuRootRef.current.contains(e.target as Node)
      ) {
        setBanksMenuOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setBanksMenuOpen(false);
        banksTriggerRef.current?.focus();
        return;
      }
      const focusables = Array.from(
        banksPanelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ??
          []
      );
      if (focusables.length === 0) return;

      const idx = focusables.indexOf(document.activeElement as HTMLElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        focusables[(idx + 1) % focusables.length]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        focusables[(idx - 1 + focusables.length) % focusables.length]?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        focusables[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        focusables[focusables.length - 1]?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [banksMenuOpen]);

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

  const authenticatedPublicLinks = [
    { href: "/tournaments", label: t.nav.tournaments },
    { href: "/banks", label: t.nav.banks },
    { href: "/rankings", label: t.nav.rankings },
  ];

  const forBanksMenuItems = [
    {
      href: "/for-organizations",
      label: t.nav.forOrganizations,
      description: t.nav.forOrganizationsDesc,
      icon: (
        <Layers className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      ),
    },
    {
      href: "/banks",
      label: t.nav.participatingBanks,
      description: t.nav.participatingBanksDesc,
      icon: (
        <Building2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      ),
    },
    {
      href: "/register",
      label: t.nav.register,
      description: t.nav.applyBankDesc,
      icon: (
        <ClipboardCheck
          className="mt-0.5 size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
      ),
    },
    {
      href: "/#about-marra",
      label: t.nav.aboutPlatform,
      description: t.nav.aboutSectionDesc,
      icon: (
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      ),
    },
  ];

  const roleLinks: { href: string; label: string; icon: "bank" | "org" | "admin" }[] = [];
  if (user?.role === "BANK_MANAGER") {
    roleLinks.push({ href: "/dashboard", label: t.nav.dashboard, icon: "bank" });
  }
  if (user?.role === "ORGANIZER" || user?.role === "SUPER_ADMIN") {
    roleLinks.push({ href: "/organizer", label: t.nav.organizer, icon: "org" });
  }
  if (user?.role === "SUPER_ADMIN") {
    roleLinks.push({ href: "/admin", label: t.nav.admin, icon: "admin" });
  }

  const accountMenuItems: DropdownMenuItem[] = [];
  if (user) {
    if (user.role === "BANK_MANAGER") {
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

  async function switchLocale(nextLocale: Locale) {
    if (nextLocale === locale) return;
    await fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ locale: nextLocale }),
    });
    startTransition(() => {
      router.refresh();
    });
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
    setMenuOpen(false);
    setBanksMenuOpen(false);
    window.location.assign(window.location.origin);
  }

  function handleBanksTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" && !banksMenuOpen) {
      e.preventDefault();
      setBanksMenuOpen(true);
      requestAnimationFrame(() => {
        banksPanelRef.current
          ?.querySelector<HTMLElement>('[role="menuitem"]')
          ?.focus();
      });
    }
  }

  function handleBanksMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = banksPanelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!items || items.length === 0) return;
    const currentIndex = Array.from(items).indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  const isTournamentsActive =
    pathname === "/tournaments" ||
    pathname.startsWith("/tournaments/") ||
    pathname.startsWith("/matches/");
  const isRankingsActive =
    pathname === "/rankings" || pathname.startsWith("/rankings/");
  const isBanksGroupActive =
    pathname === "/for-organizations" ||
    pathname === "/banks" ||
    pathname.startsWith("/banks/") ||
    pathname === "/register";
  const isLoginActive = pathname === "/login";

  return (
    <header className="sticky top-0 z-300 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="bsl-container flex min-h-[72px] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3 xl:gap-5 2xl:gap-7">
          <Link
            href="/"
            aria-label={t.brand.tagline}
            onClick={() => {
              setBanksMenuOpen(false);
              setMenuOpen(false);
            }}
            className="group inline-flex shrink-0 flex-col items-center justify-center gap-[2.5px] py-1 transition-opacity duration-[230ms] hover:opacity-90"
          >
            <MarraLogo
              variant="full"
              theme="dark"
              size="header"
              alt={t.brand.name}
              priority
              className="h-[38px] self-center object-center sm:h-[42px]"
            />
            <span
              aria-hidden="true"
              data-brand-sublabel="sport"
              className="select-none whitespace-nowrap pl-[0.34em] font-sans text-[8.5px] font-bold uppercase leading-none tracking-[0.34em] text-muted-foreground/90 sm:text-[9.5px]"
            >
              SPORT
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-0.5 lg:flex xl:gap-1"
          >
            {user ? (
              <>
                {authenticatedPublicLinks.map((item) => {
                  const active =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "bsl-nav-link whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-2 text-sm font-medium transition-colors duration-[230ms] xl:px-2.5 xl:text-[15px] 2xl:px-3",
                        active
                          ? "bg-surface/80 text-foreground"
                          : "text-muted-foreground hover:bg-surface/50 hover:text-foreground"
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                {roleLinks.map((item) => {
                  const active =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "bsl-nav-link inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-2 text-sm font-medium transition-colors duration-[230ms] xl:px-2.5 xl:text-[15px] 2xl:px-3",
                        active
                          ? "bg-surface-raised/85 text-foreground"
                          : "text-muted-foreground hover:bg-surface/50 hover:text-foreground"
                      )}
                    >
                      {item.icon === "admin" ? (
                        <Shield className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      ) : item.icon === "org" ? (
                        <Trophy className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      ) : (
                        <Building2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      )}
                      {item.label}
                    </Link>
                  );
                })}
              </>
            ) : (
              <>
                <Link
                  href="/tournaments"
                  aria-current={isTournamentsActive ? "page" : undefined}
                  onClick={() => setBanksMenuOpen(false)}
                  className={cn(
                    "bsl-nav-link whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-2 text-sm font-medium transition-colors duration-[230ms] xl:px-2.5 xl:text-[15px] 2xl:px-3",
                    isTournamentsActive
                      ? "bg-surface/80 text-foreground"
                      : "text-muted-foreground hover:bg-surface/50 hover:text-foreground"
                  )}
                >
                  {t.nav.tournaments}
                </Link>

                <Link
                  href="/rankings"
                  aria-current={isRankingsActive ? "page" : undefined}
                  onClick={() => setBanksMenuOpen(false)}
                  className={cn(
                    "bsl-nav-link whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-2 text-sm font-medium transition-colors duration-[230ms] xl:px-2.5 xl:text-[15px] 2xl:px-3",
                    isRankingsActive
                      ? "bg-surface/80 text-foreground"
                      : "text-muted-foreground hover:bg-surface/50 hover:text-foreground"
                  )}
                >
                  {t.nav.rankings}
                </Link>

                <div ref={banksMenuRootRef} className="relative">
                  <button
                    ref={banksTriggerRef}
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={banksMenuOpen}
                    aria-controls={banksMenuId}
                    onClick={() => setBanksMenuOpen((prev) => !prev)}
                    onKeyDown={handleBanksTriggerKeyDown}
                    className={cn(
                      "bsl-nav-link inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-2 text-sm font-medium transition-colors duration-[230ms] xl:px-2.5 xl:text-[15px] 2xl:px-3",
                      isBanksGroupActive || banksMenuOpen
                        ? "bg-surface/80 text-foreground"
                        : "text-muted-foreground hover:bg-surface/50 hover:text-foreground"
                    )}
                  >
                    <span>{t.nav.forBanks}</span>
                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 text-subtle-foreground transition-transform duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)]",
                        banksMenuOpen ? "rotate-180 text-foreground" : ""
                      )}
                      aria-hidden="true"
                    />
                  </button>

                  {banksMenuOpen ? (
                    <div
                      id={banksMenuId}
                      ref={banksPanelRef}
                      role="menu"
                      aria-label={t.nav.forBanks}
                      onKeyDown={handleBanksMenuKeyDown}
                      className="bsl-enter absolute left-0 top-[calc(100%+10px)] z-50 w-[312px] rounded-[var(--radius-md)] border border-border-strong bg-surface p-1.5 shadow-[var(--shadow-floating)]"
                    >
                      <div className="flex flex-col gap-0.5">
                        {forBanksMenuItems.map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            role="menuitem"
                            onClick={() => setBanksMenuOpen(false)}
                            className="group flex items-start gap-3 rounded-[var(--radius-sm)] px-3 py-2.5 text-left transition-colors duration-[200ms] hover:bg-surface-raised"
                          >
                            {item.icon}
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <span className="text-sm font-semibold text-foreground">
                                {item.label}
                              </span>
                              <span className="text-xs leading-snug text-subtle-foreground group-hover:text-muted-foreground">
                                {item.description}
                              </span>
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                <Link
                  href="/#how-it-works"
                  onClick={() => setBanksMenuOpen(false)}
                  className="bsl-nav-link whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-2 text-sm font-medium text-muted-foreground transition-colors duration-[230ms] hover:bg-surface/50 hover:text-foreground xl:px-2.5 xl:text-[15px] 2xl:px-3"
                >
                  {t.nav.howItWorks}
                </Link>
              </>
            )}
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
              <Link
                href="/tournaments"
                aria-current={isTournamentsActive ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={cn(
                  "flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[230ms]",
                  isTournamentsActive
                    ? "bg-surface-raised text-foreground"
                    : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                )}
              >
                {t.nav.tournaments}
              </Link>
              <Link
                href="/rankings"
                aria-current={isRankingsActive ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={cn(
                  "flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[230ms]",
                  isRankingsActive
                    ? "bg-surface-raised text-foreground"
                    : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                )}
              >
                {t.nav.rankings}
              </Link>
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
              <Link
                href="/#about-marra"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-base font-medium text-muted-foreground transition-colors duration-[230ms] hover:bg-surface-raised hover:text-foreground"
              >
                <Info className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t.nav.aboutPlatform}</span>
              </Link>
              <Link
                href="/#how-it-works"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-base font-medium text-muted-foreground transition-colors duration-[230ms] hover:bg-surface-raised hover:text-foreground"
              >
                <Compass className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t.nav.howItWorks}</span>
              </Link>
              <Link
                href="/banks"
                aria-current={
                  pathname === "/banks" || pathname.startsWith("/banks/")
                    ? "page"
                    : undefined
                }
                onClick={() => setMenuOpen(false)}
                className={cn(
                  "flex min-h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[230ms]",
                  pathname === "/banks" || pathname.startsWith("/banks/")
                    ? "bg-surface-raised text-foreground"
                    : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                )}
              >
                <Building2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t.nav.participatingBanks}</span>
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
