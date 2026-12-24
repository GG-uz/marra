import { expect, test, type Page } from "@playwright/test";
import { resolveDemoPassword } from "../../scripts/demo-password";

/**
 * MARRA end-to-end suite against the isolated demo dataset (`npm run demo:reset`,
 * then `DEMO_PORT=3005 npm run demo:start`). Accounts come from scripts/seed-demo.ts;
 * the password is resolved the same way the seeder sets it (DEMO_USER_PASSWORD).
 * Against another server: E2E_BASE_URL=http://localhost:3000 npm run test:e2e.
 */
const DEMO_PASSWORD = resolveDemoPassword();
const ACCOUNTS = {
  admin: "admin@marra-demo.example",
  organizer: "organizer@marra-demo.example",
  university: "manager.webster@marra-demo.example",
  bank: "manager.vostok@marra-demo.example",
} as const;

// Minimal valid 1x1 PNG
const TINY_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000060005147a0b7c0000000049454e44ae426082",
  "hex"
);

async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.fill("#login-email", email);
  await page.fill("#login-password", DEMO_PASSWORD);
  await page.getByRole("button", { name: /Войти в кабинет/i }).click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });
}

async function setLocale(page: Page, locale: "ru" | "uz") {
  const url = new URL(page.url() === "about:blank" ? "http://127.0.0.1" : page.url());
  await page.context().addCookies([
    { name: "bsl_locale", value: locale, domain: url.hostname, path: "/" },
  ]);
}

/** Elements that stick out of the viewport (ignoring intentionally scrollable/clipped containers). */
async function findHorizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const clippedByAncestor = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox !== "visible") return true;
      }
      return false;
    };
    return Array.from(document.querySelectorAll("body *"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        if (getComputedStyle(el).position === "fixed") return false;
        return r.right > vw + 1 && !clippedByAncestor(el);
      })
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
  });
}

test.describe("MARRA — platform E2E (demo dataset)", () => {
  test("1. Public pages render without errors or horizontal overflow (RU/UZ, 390–1920px)", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const routes = [
      "/",
      "/tournaments",
      "/tournaments/marra-corporate-football-league-2026",
      "/organizations",
      "/organizations?orgType=CORPORATE",
      "/organizations/demo-bank-vostok",
      "/rankings",
      "/rankings?orgType=CORPORATE",
      "/for-organizations",
      "/register",
      "/login",
      "/privacy",
      "/terms",
    ];

    await page.goto("/");
    for (const locale of ["ru", "uz"] as const) {
      await setLocale(page, locale);
      for (const width of [390, 768, 1280, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        for (const route of routes) {
          const res = await page.goto(route);
          expect(res?.status(), `${locale} ${width}px ${route}`).toBeLessThan(400);
          await expect(page.locator("h1").first()).toBeVisible();
          expect(await findHorizontalOverflow(page), `${locale} ${width}px ${route}`).toEqual([]);
        }
      }
    }
    expect(pageErrors).toEqual([]);

    // No old brand names or domains on public surfaces
    await setLocale(page, "ru");
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const route of ["/", "/tournaments", "/organizations", "/for-organizations"]) {
      await page.goto(route);
      const text = await page.locator("body").innerText();
      expect(text, route).not.toMatch(/Bank Sports League|\bBSL\b|mara\.uz|marrasport\.uz/);
    }
  });

  test("2. Homepage shows ecosystem counts and division badges", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page).toHaveTitle(/MARRA/);
    await expect(page.getByText("Корпорации и банки").first()).toBeVisible();

    await page.goto("/tournaments");
    await expect(page.getByText("Дивизион компаний и банков").first()).toBeVisible();
    await expect(page.getByText("Дивизион университетов").first()).toBeVisible();
  });

  test("3. Registration: corporate shows bank/company choice, the form goes step by step", async ({
    page,
  }) => {
    await page.goto("/register?type=CORPORATE");
    const kind = page.getByRole("radiogroup", { name: "Кто вы?" });
    await expect(kind).toBeVisible();
    await expect(kind.getByText("Банк")).toBeVisible();
    await expect(kind.getByText("Компания")).toBeVisible();
    await expect(page.locator('input[name="organizationType"][value="SCHOOL"]')).toBeEnabled();

    // Step 1 → 2 → 3; the submit button appears only on the last step
    await expect(page.getByText("Шаг 1 из 3")).toBeVisible();
    await page.getByRole("button", { name: "Далее" }).click();
    await expect(page.getByText("Шаг 2 из 3")).toBeVisible();
    await page.getByRole("button", { name: "Далее" }).click();
    // Required organization name stops the step
    await expect(page.getByText("Шаг 2 из 3")).toBeVisible();
    await page.locator("#reg-bank-name").fill("E2E Company");
    await page.locator("#reg-short-name").fill("E2E");
    await page.getByRole("button", { name: "Далее" }).click();
    await expect(page.getByText("Шаг 3 из 3")).toBeVisible();
    await expect(page.getByRole("button", { name: "Отправить заявку на проверку" })).toBeVisible();
    await page.getByRole("button", { name: "Назад" }).click();
    await expect(page.locator("#reg-bank-name")).toHaveValue("E2E Company");
  });

  test("4. University manager can withdraw and re-submit a tournament entry", async ({ page }) => {
    await signIn(page, ACCOUNTS.university);
    await page.goto("/dashboard/applications");

    const withdraw = page.getByRole("button", { name: "Отозвать заявку" }).first();
    if (await withdraw.isVisible()) {
      await withdraw.click();
      await page.getByRole("dialog").getByRole("button", { name: "Отозвать заявку" }).click();
      await expect(page.getByRole("button", { name: "Отозвать заявку" })).toHaveCount(0);
    }

    // Without the players' consent the entry is not sent
    const consent = page.getByRole("checkbox", { name: /каждый игрок заявки дал согласие/ });
    await expect(consent).not.toBeChecked();
    await page.getByRole("button", { name: "Отправить" }).click();
    await expect(page.getByText("Заявка на турнир отправлена на рассмотрение организатору.")).toHaveCount(0);

    await consent.check();
    await page.getByRole("button", { name: "Отправить" }).click();
    await expect(page.getByText("Заявка на турнир отправлена на рассмотрение организатору.")).toBeVisible();
  });

  test("5. Bank manager only sees its own division; corporate rankings are sports-only", async ({
    page,
  }) => {
    await signIn(page, ACCOUNTS.bank);
    await page.goto("/dashboard/applications");
    const options = await page.locator("#app-tournament option").allTextContents();
    expect(options.join(" ")).not.toMatch(/University/i);

    await page.goto("/rankings?orgType=CORPORATE");
    await expect(page.getByRole("button", { name: "Академия" })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: /Академия/ })).toHaveCount(0);

    await page.goto("/organizations/demo-bank-vostok");
    await expect(page.getByText("Банк").first()).toBeVisible();
    await expect(page.getByText(/Половина суммы очков по видам спорта/).first()).toBeVisible();
  });

  test("6. Admin: header never overlaps, sponsor block, match photos on a played match", async ({
    page,
  }) => {
    await signIn(page, ACCOUNTS.admin);

    for (const width of [1024, 1280, 1536]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin");
      const gap = await page.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Основное меню"]')!;
        const lang = document.querySelector('[role="group"][aria-label="Язык"]')!;
        const links = Array.from(nav.querySelectorAll("a")).filter(
          (a) => (a as HTMLElement).offsetParent !== null
        );
        return lang.getBoundingClientRect().left - links.at(-1)!.getBoundingClientRect().right;
      });
      expect(gap, `${width}px`).toBeGreaterThan(0);
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/tournaments/marra-corporate-football-league-2026");
    const editor = page.getByTestId("sponsor-editor");
    await expect(editor).toBeVisible();
    await editor.getByLabel(/Название спонсора/).fill("Демо Банк «Восток»");
    await editor.getByLabel(/Сайт спонсора/).fill("https://example.com");
    await editor.locator('input[type="file"]').setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await editor.getByRole("button", { name: "Сохранить спонсора" }).click();
    await expect(editor.getByText("Спонсор сохранён")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("tournament-sponsor")).toContainText("Демо Банк «Восток»");

    // Insecure sponsor URL is rejected by the server
    const tournamentId = await page.evaluate(async () => {
      const data = await (await fetch("/api/tournaments")).json();
      return data.tournaments.find(
        (t: { slug: string }) => t.slug === "marra-corporate-football-league-2026"
      ).id as string;
    });
    const insecure = await page.evaluate(async (id) => {
      const fd = new FormData();
      fd.set("name", "Insecure Sponsor");
      fd.set("url", "http://insecure.example");
      return (await fetch(`/api/tournaments/${id}/sponsor`, { method: "POST", body: fd })).status;
    }, tournamentId);
    expect(insecure).toBe(400);

    // Photos: find a finished corporate match and upload one photo
    const html = await (await page.request.get("/tournaments/marra-corporate-football-league-2026")).text();
    const matchIds = Array.from(new Set(Array.from(html.matchAll(/\/matches\/([0-9a-f-]{36})/g), (m) => m[1]!)));
    let photoUploaded = false;
    for (const id of matchIds) {
      await page.goto(`/matches/${id}`);
      const addInput = page.getByTestId("match-photos").locator('input[type="file"]');
      if (await addInput.count()) {
        await addInput.setInputFiles({ name: "team.png", mimeType: "image/png", buffer: TINY_PNG });
        await expect(page.getByText("Фото добавлено")).toBeVisible();
        photoUploaded = true;
        break;
      }
    }
    expect(photoUploaded).toBe(true);
  });

  test("7. Organizer tournament form offers UNIVERSITY / CORPORATE / OPEN divisions", async ({ page }) => {
    await signIn(page, ACCOUNTS.organizer);
    await page.goto("/organizer");
    const division = page.locator("#org-division");
    await expect(division).toBeVisible();
    await division.click();
    await page.getByRole("option", { name: /Открыт/ }).click();
    await expect(
      page.getByText("Открытый турнир — показательный", { exact: false })
    ).toBeVisible();
    await division.click();
    await page.getByRole("option", { name: /компан/i }).first().click();
  });
});
