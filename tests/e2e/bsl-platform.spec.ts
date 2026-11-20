import { expect, test } from "@playwright/test";

test.describe("Bank Sports League — E2E, Responsive & Security Flows", () => {
  test("public routes render cleanly without errors, support RU/UZ switching, and pass responsive layout checks", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Desktop 1280x800 above-the-fold check (Hallmark Gate 44b)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const h1 = page.locator("h1").first();
    await expect(h1).toBeVisible();
    const h1Box = await h1.boundingBox();
    expect(h1Box).not.toBeNull();
    expect(h1Box!.y + h1Box!.height).toBeLessThan(800);

    // Zero horizontal overflow at 1280px
    const overflow1280 = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
    );
    expect(overflow1280).toBe(true);

    // Language switch RU -> UZ -> RU
    await page.getByRole("button", { name: "UZ", exact: true }).click();
    await expect(page.locator("h1")).toContainText("O'zbekiston banklararo sport ligasi");
    await page.getByRole("button", { name: "RU", exact: true }).click();
    await expect(page.locator("h1")).toContainText("Межбанковская спортивная лига Узбекистана");

    // Navigate public directories
    await page.goto("/banks");
    await expect(page.locator("h1")).toBeVisible();

    await page.goto("/tournaments");
    await expect(page.locator("h1")).toBeVisible();
    const firstTournamentLink = page.locator('a[href^="/tournaments/"]').first();
    await expect(firstTournamentLink).toBeVisible();
    await firstTournamentLink.click();
    await expect(page).toHaveURL(/\/tournaments\//);
    await expect(page.locator("h1")).toBeVisible();

    await page.goto("/rankings");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("table").first()).toBeVisible();

    // Mobile 390x844 responsive overflow & menu check
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ["/", "/banks", "/tournaments", "/rankings"]) {
      await page.goto(route);
      const noHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      );
      expect(noHorizontalOverflow, `Horizontal overflow on ${route} at 390px`).toBe(true);
    }

    // Ultrawide 1920x1080 capped container check (Hallmark Gate 44d)
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    const containerWidth = await page
      .locator(".bsl-container")
      .first()
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(containerWidth).toBeLessThanOrEqual(1361);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("complete bank onboarding -> super admin approval -> bank manager team & player persistence + unauthorized admin block", async ({
    page,
  }) => {
    const uniqueSuffix = Date.now().toString(36);
    const repEmail = `e2e.rep.${uniqueSuffix}@bsl-dev.example`;
    const bankName = `E2E Fergana Bank ${uniqueSuffix}`;
    const teamName = `Fergana FC ${uniqueSuffix}`;

    // 1. Submit representative verification application on /register
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/register");
    await page.fill("#reg-bank-name", bankName);
    await page.fill("#reg-short-name", "EFB");
    await page.fill("#reg-city", "Fergana");
    await page.fill("#reg-rep-name", "E2E Representative");
    await page.fill("#reg-rep-title", "Corporate Sports Manager");
    await page.fill("#reg-rep-email", repEmail);
    await page.fill("#reg-rep-phone", "+998 71 999 88 77");
    await page.fill("#reg-password", "E2eBankPass2026!");
    await page.getByRole("button", { name: /Отправить заявку/i }).click();
    await expect(page.getByText(/ID:/i)).toBeVisible();

    // 2. Log in as SUPER_ADMIN and approve the new bank application
    await page.goto("/login");
    await page.fill("#login-email", "admin@bsl-dev.example");
    await page.fill("#login-password", "BslDemo2026!");
    await page.getByRole("button", { name: /Войти в кабинет/i }).click();
    await expect(page).toHaveURL(/\/admin/);

    const appRow = page.locator("tr", { hasText: bankName });
    await expect(appRow).toBeVisible();
    await appRow.getByRole("button", { name: /Одобрить/i }).click();
    await expect(appRow.getByText("APPROVED")).toBeVisible();

    // Log out of admin
    await page.getByRole("button", { name: /Выйти/i }).click();
    await expect(page).toHaveURL("/");

    // 3. Log in as the newly verified BANK_MANAGER
    await page.goto("/login");
    await page.fill("#login-email", repEmail);
    await page.fill("#login-password", "E2eBankPass2026!");
    await page.getByRole("button", { name: /Войти в кабинет/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // 4. Create a team & register a player -> verify persistence across reload
    await page.goto("/dashboard/teams");
    await page.fill("#team-name", teamName);
    await page.fill("#team-code", "EFB");
    await page.locator("form").first().getByRole("button", { name: /Создать/i }).click();
    await expect(page.locator("#player-team")).toContainText(teamName);

    await page.fill("#player-name", "Akmal E2E Striker");
    await page.fill("#player-num", "9");
    await page.locator("form").nth(1).getByRole("button", { name: /Создать/i }).click();
    await expect(page.getByText("Akmal E2E Striker")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Akmal E2E Striker")).toBeVisible();

    // 5. Security: BANK_MANAGER cannot access /admin or mutate admin API
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/dashboard/);

    const adminApiStatus = await page.evaluate(async () => {
      const res = await fetch("/api/admin/seasons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Rogue Season",
          year: 2029,
          startsAt: "2029-01-01T00:00:00Z",
          endsAt: "2029-12-31T00:00:00Z",
        }),
      });
      return res.status;
    });
    expect(adminApiStatus).toBe(403);
  });
});
