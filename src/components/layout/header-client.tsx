"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, LogOut, Shield, Trophy, Building2 } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { SessionUser } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";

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
  const [isPending, startTransition] = useTransition();

  const publicLinks = [
    { href: "/tournaments", label: t.nav.tournaments },
    { href: "/banks", label: t.nav.banks },
    { href: "/rankings", label: t.nav.rankings },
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

  async function switchLocale(nextLocale: Locale) {
    if (nextLocale === locale) return;
    await fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
    window.location.assign(window.location.origin);
  }

  return (
    <header className="sticky top-0 z-300 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="bsl-container flex min-h-[72px] items-center justify-between gap-4">
        <div className="flex items-center gap-5 xl:gap-8 min-w-0">
          <Link
            href="/"
            aria-label={t.brand.name}
            className="flex items-center gap-3 whitespace-nowrap shrink-0"
          >
            <span
              className="flex size-9 items-center justify-center rounded-[var(--radius-sm)] bg-primary font-display text-base font-bold text-primary-foreground"
              aria-hidden="true"
            >
              BSL
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-foreground">
              {t.brand.name}
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 lg:flex"
          >
            {publicLinks.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap rounded-[var(--radius-sm)] px-2.5 py-2 text-[15px] font-medium transition-colors duration-[120ms] xl:px-3.5",
                    active
                      ? "bg-surface text-foreground"
                      : "text-muted-foreground hover:bg-surface/60 hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            {roleLinks.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] px-2.5 py-2 text-[15px] font-medium transition-colors duration-[120ms] xl:px-3.5",
                    active
                      ? "bg-surface-raised text-foreground"
                      : "text-muted-foreground hover:bg-surface/60 hover:text-foreground"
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
          </nav>
        </div>

        <div className="hidden items-center gap-3 lg:flex shrink-0">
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
                "min-h-9 rounded-[var(--radius-sm)] px-2.5 text-sm font-medium transition-colors duration-[120ms] cursor-pointer",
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
                "min-h-9 rounded-[var(--radius-sm)] px-2.5 text-sm font-medium transition-colors duration-[120ms] cursor-pointer",
                locale === "uz"
                  ? "bg-surface-raised text-foreground"
                  : "text-subtle-foreground hover:text-foreground"
              )}
            >
              UZ
            </button>
          </div>

          {user ? (
            <div className="flex items-center gap-3">
              <span className="hidden max-w-[160px] truncate text-sm text-muted-foreground 2xl:inline">
                {user.fullName}
              </span>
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
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                {t.nav.login}
              </Link>
              <Link
                href="/register"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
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
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-sm font-medium text-foreground"
            aria-label={locale === "ru" ? "Switch to Uzbek" : "Переключить на русский"}
          >
            {locale === "ru" ? "UZ" : "RU"}
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? t.nav.menuClose : t.nav.menuOpen}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-foreground"
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div
          id="mobile-navigation"
          className="border-t border-border bg-surface lg:hidden"
        >
          <div className="bsl-container flex flex-col gap-2 py-4">
            {publicLinks.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    "flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[120ms]",
                    active
                      ? "bg-surface-raised text-foreground"
                      : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            {roleLinks.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    "flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors duration-[120ms]",
                    active
                      ? "bg-surface-raised text-foreground"
                      : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-2 flex flex-col gap-2 border-t border-border pt-3">
              {user ? (
                <>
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
