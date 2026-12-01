import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Minimal valid 1x1 PNG bytes for real upload verification
const TINY_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000060005147a0b7c0000000049454e44ae426082",
  "hex"
);

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.fill("#login-email", email);
  await page.fill("#login-password", password);
  await page.getByRole("button", { name: /Войти в кабинет/i }).click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), {
    timeout: 15000,
  });
}

async function signOut(page: Page) {
  const logoutBtn = page.getByRole("button", { name: /Выйти/i });
  if (await logoutBtn.isVisible()) {
    await logoutBtn.click();
    await page.waitForURL("/", { timeout: 10000 });
  } else {
    await page.evaluate(async () => {
      await fetch("/api/auth/logout", { method: "POST" });
    });
    await page.goto("/");
  }
}

test.describe("MARRA — Full Independent Audit E2E Suite", () => {
  test("1. Public routes render with 0 errors, RU/UZ switching, and zero overflow across 390/768/1280/1920px", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Desktop 1280x800 above-the-fold check (Hallmark Gate 44b) + MARRA official branding & logo integrity
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page).toHaveTitle(/MARRA/);
    const h1 = page.locator("h1").first();
    await expect(h1).toBeVisible();
    await expect(h1).toContainText(
      "Спортивные турниры и рейтинги — на одной платформе"
    );
    await expect(page.locator("main section").first()).toContainText(
      "Первый этап — межбанковские соревнования Узбекистана."
    );
    const h1Box = await h1.boundingBox();
    expect(h1Box).not.toBeNull();
    expect(h1Box!.y + h1Box!.height).toBeLessThan(800);

    // Verify Manrope typography (H1=800, body=Manrope, CTA=600, mono=JetBrains Mono) & native Uzbek Ğ/ğ breve rendering
    const typoAudit = await page.evaluate(async () => {
      await document.fonts.ready;
      const h1El = document.querySelector("h1")!;
      const bodyEl = document.body;
      const ctaEl = document.querySelector('main a[href="/register"]')!;
      const monoEl = document.querySelector(".tabular-nums-mono")!;
      const h1Style = getComputedStyle(h1El);
      const bodyStyle = getComputedStyle(bodyEl);
      const ctaStyle = getComputedStyle(ctaEl);
      const monoStyle = getComputedStyle(monoEl);

      // Verify rendered Uzbek Ğ/ğ breve glyphs are distinct from plain G/g in live Manrope
      const canvas = document.createElement("canvas");
      canvas.width = 120;
      canvas.height = 120;
      const ctx = canvas.getContext("2d")!;
      const drawGlyph = (ch: string) => {
        ctx.clearRect(0, 0, 120, 120);
        ctx.fillStyle = "#fff";
        ctx.font = `700 64px ${bodyStyle.fontFamily}`;
        ctx.fillText(ch, 20, 90);
        return canvas.toDataURL();
      };
      return {
        h1Font: h1Style.fontFamily,
        h1Weight: h1Style.fontWeight,
        bodyFont: bodyStyle.fontFamily,
        ctaWeight: ctaStyle.fontWeight,
        monoFont: monoStyle.fontFamily,
        gBreveUpperDistinct: drawGlyph("G") !== drawGlyph("Ğ"),
        gBreveLowerDistinct: drawGlyph("g") !== drawGlyph("ğ"),
      };
    });
    expect(typoAudit.h1Font).toMatch(/Manrope/i);
    expect(typoAudit.h1Font).not.toMatch(/Tektur|Golos/i);
    expect(typoAudit.bodyFont).toMatch(/Manrope/i);
    expect(typoAudit.bodyFont).not.toMatch(/Tektur|Golos/i);
    expect(typoAudit.h1Weight).toBe("800");
    expect(typoAudit.ctaWeight).toBe("600");
    expect(typoAudit.monoFont).toMatch(/JetBrains/i);
    expect(typoAudit.gBreveUpperDistinct).toBe(true);
    expect(typoAudit.gBreveLowerDistinct).toBe(true);

    // Verify MARRA logo assets load cleanly with preserved aspect ratio (zero distortion) in header, hero & footer
    const logoAudit = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img[src^="/brand/marra-"]')) as HTMLImageElement[];
      return imgs.map((img) => {
        const rect = img.getBoundingClientRect();
        const naturalRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
        const renderedRatio = rect.width / Math.max(1, rect.height);
        return {
          src: img.getAttribute("src"),
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          ratioDiff: Math.abs(naturalRatio - renderedRatio),
        };
      });
    });
    expect(logoAudit.length).toBeGreaterThanOrEqual(3); // header + hero + footer
    for (const item of logoAudit) {
      expect(item.complete, `Logo not complete: ${item.src}`).toBe(true);
      expect(item.naturalWidth, `Logo broken: ${item.src}`).toBeGreaterThan(0);
      expect(item.ratioDiff, `Logo aspect distortion on ${item.src}`).toBeLessThan(0.05);
    }

    // Verify Mission 15.3 Option 1 header brand lockup: uppercase SPORT centered directly under MARRA in header ONLY
    const headerSportAudit = await page.evaluate(() => {
      const headerBrand = document.querySelector('header a[href="/"]');
      const headerImg = headerBrand?.querySelector("img");
      const headerSublabel = headerBrand?.querySelector('[data-brand-sublabel="sport"]');
      const allSublabels = document.querySelectorAll('[data-brand-sublabel="sport"]');
      if (!headerImg || !headerSublabel) {
        return { present: false, count: allSublabels.length };
      }
      const imgRect = headerImg.getBoundingClientRect();
      const labelRect = headerSublabel.getBoundingClientRect();
      const imgCenterX = imgRect.left + imgRect.width / 2;
      const labelCenterX = labelRect.left + labelRect.width / 2;
      const computed = getComputedStyle(headerSublabel);
      return {
        present: true,
        count: allSublabels.length,
        text: headerSublabel.textContent?.trim(),
        belowLogo: labelRect.top >= imgRect.bottom - 1,
        centerOffsetPx: Math.abs(imgCenterX - labelCenterX),
        smallerThanLogo: labelRect.height < imgRect.height / 3,
        letterSpacingPx: parseFloat(computed.letterSpacing || "0"),
        fontFamily: computed.fontFamily,
      };
    });
    expect(headerSportAudit.present).toBe(true);
    expect(headerSportAudit.count).toBe(1); // Main header only (hero & footer untouched)
    expect(headerSportAudit.text).toBe("SPORT");
    expect(headerSportAudit.belowLogo).toBe(true);
    expect(headerSportAudit.centerOffsetPx).toBeLessThan(3);
    expect(headerSportAudit.smallerThanLogo).toBe(true);
    expect(headerSportAudit.letterSpacingPx).toBeGreaterThan(2);
    expect(headerSportAudit.fontFamily).toMatch(/Manrope/i);

    // Verify UX Mission 01 + 03A: Public header discoverability, dual homepage anchors (#about-marra & #how-it-works), and universal MARRA explanation
    const aboutSection = page.locator("#about-marra");
    const howSection = page.locator("#how-it-works");
    await expect(aboutSection).toBeVisible();
    await expect(howSection).toBeVisible();
    await expect(aboutSection).toContainText("Что такое MARRA и как она работает");
    await expect(aboutSection).toContainText("универсальная мультиспортивная платформа");
    await expect(aboutSection).toContainText("Первый этап запуска — межбанковские соревнования Узбекистана");
    await expect(aboutSection).toContainText("Организаторам");
    await expect(aboutSection).toContainText("Организациям-участникам");
    await expect(aboutSection).toContainText("Игрокам и зрителям");
    await expect(howSection).toContainText("Как проходит соревновательный цикл");
    await expect(howSection.locator("ol > li")).toHaveCount(4);

    const howNavLink = page.locator('header nav[aria-label="Primary"] a[href="/#how-it-works"]');
    await expect(howNavLink).toContainText("Как это работает");
    await howNavLink.click();
    await page.waitForTimeout(200);
    const howScrollCheck = await page.evaluate(() => {
      const header = document.querySelector("header")!.getBoundingClientRect();
      const target = document.getElementById("how-it-works")!.getBoundingClientRect();
      return { hash: location.hash, top: Math.round(target.top), headerBottom: Math.round(header.bottom) };
    });
    expect(howScrollCheck.hash).toBe("#how-it-works");
    expect(howScrollCheck.top).toBeGreaterThanOrEqual(howScrollCheck.headerBottom - 2);

    const forOrgsBtn = page.getByRole("button", { name: "Организациям" });
    await expect(forOrgsBtn).toBeVisible();
    await forOrgsBtn.click();
    await expect(forOrgsBtn).toHaveAttribute("aria-expanded", "true");
    const forOrgsMenu = page.locator('header [role="menu"]');
    await expect(forOrgsMenu).toBeVisible();
    await expect(forOrgsMenu.locator('a[href="/for-organizations"]')).toBeVisible();
    await expect(forOrgsMenu.locator('a[href="/banks"]')).toBeVisible();
    await expect(forOrgsMenu.locator('a[href="/register"]')).toBeVisible();
    const aboutMenuLink = forOrgsMenu.locator('a[href="/#about-marra"]');
    await expect(aboutMenuLink).toBeVisible();
    await aboutMenuLink.click();
    await expect(forOrgsMenu).toBeHidden();
    await page.waitForTimeout(200);
    const aboutScrollCheck = await page.evaluate(() => {
      const header = document.querySelector("header")!.getBoundingClientRect();
      const target = document.getElementById("about-marra")!.getBoundingClientRect();
      return { hash: location.hash, top: Math.round(target.top), headerBottom: Math.round(header.bottom) };
    });
    expect(aboutScrollCheck.hash).toBe("#about-marra");
    expect(aboutScrollCheck.top).toBeGreaterThanOrEqual(aboutScrollCheck.headerBottom - 2);

    // Verify UX Mission 03B.1: /for-organizations landing page (RU + keyboard menu nav + CTAs + honest Stage 1 positioning)
    await forOrgsBtn.focus();
    await page.keyboard.press("ArrowDown");
    await expect(forOrgsMenu).toBeVisible();
    await expect(forOrgsMenu.locator('a[href="/for-organizations"]')).toBeFocused();
    await page.keyboard.press("Enter");
    await page.waitForURL("**/for-organizations");
    await expect(page.locator("h1")).toContainText("Участие организаций на платформе MARRA");
    await expect(page.locator("main")).toContainText("Первый этап запуска — банки Узбекистана");
    await expect(page.locator("main")).toContainText("Регистрация пока недоступна");
    await expect(page.locator('main a[href="/register"]').first()).toBeVisible();
    await expect(page.locator('main a[href="/tournaments"]').first()).toBeVisible();
    await expect(page.locator('main a[href="/banks"]').first()).toBeVisible();
    await expect(page.locator('main a[href="https://t.me/Xabibullayev_007"]')).toBeVisible();

    // Verify UX Mission 03B.2: /banks & /register clarity, non-endorsement copy, CTAs, and Telegram support
    await page.goto("/banks");
    await expect(page.locator("main")).not.toContainText("Официальный реестр");
    await expect(page.locator("main")).toContainText("Ваш банк ещё не участвует в MARRA?");
    await expect(page.locator('main a[href="/register"]')).toBeVisible();
    await expect(page.locator('main a[href="/for-organizations"]')).toBeVisible();

    await page.goto("/register");
    await expect(page.locator("main")).toContainText("Этап 1: регистрация открыта для банков Узбекистана");
    await expect(page.locator("main")).toContainText("доступ не выдаётся автоматически");
    await expect(page.locator('main a[href="/for-organizations"]')).toBeVisible();
    await expect(page.locator('main a[href="https://t.me/Xabibullayev_007"]')).toBeVisible();
    await expect(page.locator("main")).not.toContainText("@Xabibullayev_007");

    // Verify UX Mission 04A: /tournaments one-click status tabs, preserved filters, non-endorsement copy, and 2x2 cards
    await page.goto("/tournaments");
    await expect(page.locator("main")).not.toContainText("Официальные");
    const statusNav = page.locator('main nav[aria-label="Статус"]');
    await expect(statusNav).toBeVisible();
    await expect(statusNav.locator('a[href="/tournaments"]')).toHaveAttribute("aria-current", "page");
    await statusNav.locator('a[href="/tournaments?status=COMPLETED"]').click();
    await page.waitForURL("**/tournaments?status=COMPLETED");
    await expect(statusNav.locator('a[href="/tournaments?status=COMPLETED"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main")).toContainText("Итоги и сетка");
    await expect(page.locator('main a[href="/tournaments"]').first()).toBeVisible();

    // Preserve sport & season filters when clicking status tabs
    await page.goto("/tournaments?sport=football&season=season-2026");
    await statusNav.locator('a[href*="status=COMPLETED"]').click();
    await page.waitForURL(/sport=football.*season=season-2026.*status=COMPLETED/);
    await page.goto("/");

    // Verify SEO Open Graph + Favicon assets return HTTP 200
    const metaAudit = await page.evaluate(async () => {
      const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? "";
      const ogImg = document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? "";
      const favRes = await fetch("/brand/marra-favicon-64.png");
      const ogRes = await fetch("/brand/marra-og.png");
      return {
        ogTitle,
        ogImg,
        favStatus: favRes.status,
        ogStatus: ogRes.status,
      };
    });
    expect(metaAudit.ogTitle).toContain("MARRA");
    expect(metaAudit.ogImg).toContain("/brand/marra-og.png");
    expect(metaAudit.favStatus).toBe(200);
    expect(metaAudit.ogStatus).toBe(200);

    // Verify ZERO visible old "Bank Sports League" / "BSL" branding or old domains on public MARRA surfaces
    // (universities, companies/banks and the "coming soon" school division are all part of MARRA)
    for (const checkRoute of ["/", "/for-organizations", "/tournaments", "/banks", "/rankings", "/login", "/register", "/forgot-password"]) {
      await page.goto(checkRoute);
      const visibleText = await page.evaluate(() => {
        const header = document.querySelector("header")?.innerText ?? "";
        const footer = document.querySelector("footer")?.innerText ?? "";
        const main = document.querySelector("main")?.innerText ?? "";
        return { header, footer, main };
      });
      expect(visibleText.header).not.toMatch(/Bank Sports League|\bBSL\b/);
      expect(visibleText.footer).not.toMatch(/Bank Sports League|\bBSL\b/);
      expect(visibleText.main).not.toMatch(/Bank Sports League|\bBSL\b|mara\.uz|marrasport\.uz/);
      // Exclude seeded demo tournament/bank sample descriptions if any, check headings & chrome strictly
      const h1Text = await page.locator("h1").first().innerText();
      expect(h1Text).not.toMatch(/Bank Sports League|\bBSL\b/);
    }
    await page.goto("/");

    // Language switch RU -> UZ (Law O'RQ-1184 alphabet + tutuq sign) -> RU
    await page.getByRole("button", { name: "UZ", exact: true }).click();
    await expect(page.locator("h1")).toContainText(
      "Sport turnirlari va reytinglar — yagona platformada"
    );
    await expect(page.locator("main section").first()).toContainText(
      "Birinçi bosqiç — Özbekiston banklararo musobaqalari."
    );
    await expect(page.locator("#about-marra")).toContainText(
      "MARRA nima va u qanday işlaydi"
    );
    await expect(page.locator("#how-it-works")).toContainText(
      "Musobaqa sikli qanday ötadi"
    );
    await expect(page.locator("header")).toContainText("Taşkilotlarga");
    await expect(page.locator("header")).toContainText("Qanday işlaydi");
    await expect(page.locator("header")).toContainText("Bank arizasi topşiriş");
    await expect(page.locator("header")).toContainText("Kiriş");
    await expect(
      page.locator('header [data-brand-sublabel="sport"]')
    ).toHaveText("SPORT");
    await expect(page.locator("footer")).toContainText(
      "MARRA — Özbekiston"
    );

    await page.goto("/for-organizations");
    await expect(page.locator("h1")).toContainText(
      "MARRA platformasida taşkilotlar iştiroki"
    );
    await expect(page.locator("main")).toContainText(
      "Birinçi işga tuşiriş bosqiçi — Özbekiston banklari"
    );
    await expect(page.locator("main")).toContainText("Oçilmagan");
    await expect(page.locator("main")).not.toContainText(
      /universitet|talabalar|maktab/i
    );

    await page.goto("/banks");
    await expect(page.locator("main")).not.toContainText("rasmiy katalogi");
    await expect(page.locator("main")).toContainText(
      "Bankingiz hali MARRA platformasida emasmi?"
    );
    await expect(page.locator('main a[href="/for-organizations"]')).toBeVisible();

    await page.goto("/register");
    await expect(page.locator("h1")).toContainText(
      "Bankni tasdiqlaş uçun ariza"
    );
    await expect(page.locator("main")).toContainText(
      "1-bosqiç: röyxatdan ötiş Özbekiston banklari uçun oçiq"
    );
    await expect(page.locator("main")).toContainText(
      "Ariza yuborilgandan söng nima böladi"
    );
    await expect(page.locator("main")).toContainText("Bank ma'lumotlari");
    await expect(page.locator("main")).toContainText("Şahar");
    await expect(page.locator("main")).toContainText("Vakil F.I.Ş.");

    await page.goto("/tournaments");
    await expect(page.locator("main")).not.toContainText("rasmiy korporativ");
    await expect(page.locator('main nav[aria-label="Holat"]')).toContainText("Yakunlangan");

    await page.goto("/rankings");
    await expect(page.locator("main")).toContainText("Çempionlik");
    await expect(page.locator("main")).toContainText("Sovrinli örinlar");

    await page.goto("/");
    await page.getByRole("button", { name: "RU", exact: true }).click();
    await expect(page.locator("h1")).toContainText(
      "Спортивные турниры и рейтинги — на одной платформе"
    );

    // Check all 4 viewports across key public routes
    for (const vp of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of ["/", "/for-organizations", "/banks", "/register", "/tournaments", "/rankings"]) {
        await page.goto(route);
        const noOverflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth
        );
        expect(noOverflow, `Overflow on ${route} at ${vp.width}px`).toBe(true);
      }
    }

    // 1920px container cap check (Hallmark Gate 44d)
    const containerWidth = await page
      .locator(".bsl-container")
      .first()
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(containerWidth).toBeLessThanOrEqual(1361);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Localized 404 page check in RU & UZ (after 0-console-error check on valid routes)
    const res404Ru = await page.goto("/non-existent-route-bsl-audit");
    expect(res404Ru?.status()).toBe(404);
    await expect(page.locator("h1")).toContainText("Страница не найдена");
    await page.getByRole("button", { name: "UZ", exact: true }).click();
    await expect(page.locator("h1")).toContainText("Sahifa topilmadi");
    await expect(page.locator("main")).toContainText("Boş sahifaga qaytiş");
    await page.getByRole("button", { name: "RU", exact: true }).click();
    expect(pageErrors).toEqual([]);
  });

  test("2. Admin direct bank creation + self-registration approval + logo upload + strict cross-bank & RBAC isolation", async ({
    page,
  }) => {
    const suffix = Date.now().toString(36);
    const bankXName = `Audit Direct Bank ${suffix}`;
    const bankXEmail = `direct.x.${suffix}@bsl-dev.example`;
    const bankYName = `Audit Applied Bank ${suffix}`;
    const bankYEmail = `applied.y.${suffix}@bsl-dev.example`;

    await page.setViewportSize({ width: 1440, height: 900 });

    // A. Bank Y representative applies via /register
    await page.goto("/register");
    await page.fill("#reg-bank-name", bankYName);
    await page.fill("#reg-short-name", "AYB");
    await page.fill("#reg-city", "Andijan");
    await page.fill("#reg-rep-name", "Rep Bank Y");
    await page.fill("#reg-rep-title", "Corporate Sports Lead");
    await page.fill("#reg-rep-email", bankYEmail);
    await page.fill("#reg-rep-phone", "+998 71 200 30 40");
    await page.fill("#reg-password", "BankYPass2026!");
    await page.getByRole("button", { name: /Отправить заявку/i }).click();
    await expect(page.getByText(/ID:/i)).toBeVisible();

    // Duplicate PENDING bank application for same email must be blocked with 409
    const dupAppStatus = await page.evaluate(async (email) => {
      const res = await fetch("/api/bank-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationType: "CORPORATE",
          bankName: "Duplicate Pending Bank",
          shortName: "DPB",
          city: "Andijan",
          applicantName: "Rep Bank Y",
          applicantEmail: email,
          applicantPhone: "+998 71 200 30 40",
          applicantTitle: "Lead",
          password: "BankYPass2026!",
        }),
      });
      return res.status;
    }, bankYEmail);
    expect(dupAppStatus).toBe(409);

    // Pending applicant cannot log in before SUPER_ADMIN verification
    await page.goto("/login");
    await page.fill("#login-email", bankYEmail);
    await page.fill("#login-password", "BankYPass2026!");
    await page.getByRole("button", { name: /Войти в кабинет/i }).click();
    await expect(page.locator('main [role="alert"]')).toBeVisible();

    // B. SUPER_ADMIN creates & verifies Bank X directly AND approves Bank Y application
    await signIn(page, "admin@bsl-dev.example", "BslDemo2026!");
    await expect(page).toHaveURL(/\/admin/);

    await page.fill("#adm-bank-name", bankXName);
    await page.fill("#adm-bank-short", "AXB");
    await page.fill("#adm-bank-city", "Tashkent");
    await page.fill("#adm-rep-name", "Rep Bank X");
    await page.fill("#adm-rep-email", bankXEmail);
    await page.fill("#adm-rep-pass", "BankXPass2026!");
    await page
      .locator("form", { hasText: /Создать и верифицировать банк/i })
      .getByRole("button", { name: /Создать/i })
      .click();
    await expect(page.getByText(bankXName).first()).toBeVisible();

    const appRow = page.locator("tr", { hasText: bankYName });
    await expect(appRow).toBeVisible();
    await appRow.getByRole("button", { name: /Одобрить/i }).click();
    await expect(appRow.getByText("Одобрена")).toBeVisible();
    await signOut(page);

    // C. Bank X manager logs in, uploads PNG logo, creates Team X + 2 players
    await signIn(page, bankXEmail, "BankXPass2026!");
    await expect(page).toHaveURL(/\/dashboard/);

    const meX = await page.evaluate(async () => {
      const r = await fetch("/api/auth/me");
      return r.json();
    });
    const bankXId: string = meX.user.bankId;
    expect(bankXId).toBeTruthy();

    // Upload valid PNG logo & verify runtime route serves it with 200 OK + nosniff
    await page.setInputFiles("#bank-logo-file", {
      name: "bank-x.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUFFER,
    });
    const uploadRespPromise = page.waitForResponse(
      (r) => r.url().includes(`/api/banks/${bankXId}/logo`) && r.request().method() === "POST"
    );
    await page.getByRole("button", { name: /Загрузить логотип/i }).click();
    const uploadResp = await uploadRespPromise;
    expect(uploadResp.status()).toBe(201);
    const { logoUrl } = await uploadResp.json();
    expect(logoUrl).toMatch(/^\/api\/uploads\/banks\/.+\.png$/);

    const logoCheck = await page.evaluate(async (url: string) => {
      const r = await fetch(url);
      return {
        status: r.status,
        contentType: r.headers.get("content-type"),
        nosniff: r.headers.get("x-content-type-options"),
      };
    }, logoUrl);
    expect(logoCheck).toEqual({
      status: 200,
      contentType: "image/png",
      nosniff: "nosniff",
    });

    // Reject malicious SVG upload
    const svgRejectStatus = await page.evaluate(async (bid: string) => {
      const fd = new FormData();
      fd.append(
        "file",
        new Blob(["<svg onload=alert(1)></svg>"], { type: "image/svg+xml" }),
        "evil.svg"
      );
      const r = await fetch(`/api/banks/${bid}/logo`, { method: "POST", body: fd });
      return r.status;
    }, bankXId);
    expect(svgRejectStatus).toBe(400);

    // Create Team X and record teamXId
    await page.goto("/dashboard/teams");
    await page.fill("#team-name", `Team X ${suffix}`);
    await page.fill("#team-code", "TMX");
    const teamXRespPromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/teams") && r.request().method() === "POST"
    );
    await page.locator("form").first().getByRole("button", { name: /Создать/i }).click();
    const teamXData = await (await teamXRespPromise).json();
    const teamXId: string = teamXData.team.id;
    expect(teamXId).toBeTruthy();

    await signOut(page);

    // D. Bank Y manager logs in & attempts cross-bank mutations against Bank X -> ALL 403!
    await signIn(page, bankYEmail, "BankYPass2026!");
    await expect(page).toHaveURL(/\/dashboard/);

    const crossBankChecks = await page.evaluate(
      async ({ targetBankId, targetTeamId }) => {
        const editBank = await fetch(`/api/banks/${targetBankId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ city: "Hijacked" }),
        });
        const addPlayerToOtherTeam = await fetch("/api/players", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: targetTeamId,
            fullName: "Intruder Player",
            position: "FORWARD",
            jerseyNumber: 99,
          }),
        });
        const escalateAdmin = await fetch("/api/admin/seasons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Rogue Season",
            year: 2029,
            startsAt: "2029-01-01T00:00:00Z",
            endsAt: "2029-12-31T23:59:59Z",
          }),
        });
        return {
          editBank: editBank.status,
          addPlayerToOtherTeam: addPlayerToOtherTeam.status,
          escalateAdmin: escalateAdmin.status,
        };
      },
      { targetBankId: bankXId, targetTeamId: teamXId }
    );

    expect(crossBankChecks).toEqual({
      editBank: 403,
      addPlayerToOtherTeam: 403,
      escalateAdmin: 403,
    });

    // Redirect check on /admin
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("3. Complete real tournament lifecycle: register -> approve -> group -> tie & tiebreak -> score amendment -> LIVE -> penalty final -> champion -> rankings once", async ({
    page,
  }) => {
    const suffix = Date.now().toString(36);
    const trnName = `Audit Championship ${suffix}`;
    const b1Email = `life.b1.${suffix}@bsl-dev.example`;
    const b2Email = `life.b2.${suffix}@bsl-dev.example`;
    const b1Name = `Lifecycle Bank One ${suffix}`;
    const b2Name = `Lifecycle Bank Two ${suffix}`;

    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. SUPER_ADMIN provisions two independent verified banks
    await signIn(page, "admin@bsl-dev.example", "BslDemo2026!");
    const setupBanks = await page.evaluate(
      async ({ b1Name, b1Email, b2Name, b2Email }) => {
        const r1 = await fetch("/api/admin/banks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: b1Name,
            shortName: "LB1",
            city: "Tashkent",
            representative: {
              fullName: "Manager One",
              email: b1Email,
              password: "LifePass2026!",
            },
          }),
        });
        const r2 = await fetch("/api/admin/banks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: b2Name,
            shortName: "LB2",
            city: "Samarkand",
            representative: {
              fullName: "Manager Two",
              email: b2Email,
              password: "LifePass2026!",
            },
          }),
        });
        return {
          s1: r1.status,
          s2: r2.status,
          d1: await r1.json(),
          d2: await r2.json(),
        };
      },
      { b1Name, b1Email, b2Name, b2Email }
    );
    expect(setupBanks.s1).toBe(201);
    expect(setupBanks.s2).toBe(201);
    await signOut(page);

    // 2. ORGANIZER creates a new tournament on /organizer
    await signIn(page, "organizer@bsl-dev.example", "BslDemo2026!");
    await expect(page).toHaveURL(/\/organizer/);
    await page.fill("#org-trn-name", trnName);
    await page.fill("#org-min-roster", "2");
    const trnCreateResp = page.waitForResponse(
      (r) => r.url().endsWith("/api/tournaments") && r.request().method() === "POST"
    );
    await page
      .locator("form", { hasText: /Создать турнир/i })
      .getByRole("button", { name: /Создать/i })
      .click();
    const trnPayload = await (await trnCreateResp).json();
    const trnId: string = trnPayload.tournament.id;
    expect(trnId).toBeTruthy();
    await signOut(page);

    // 3. Bank One creates team + 2 players and applies to Audit Championship (+ duplicate team check)
    await signIn(page, b1Email, "LifePass2026!");
    const b1Setup = await page.evaluate(
      async ({ trnId, suffix }) => {
        const t1 = await (
          await fetch("/api/teams", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sportSlug: "football",
              name: `Lions One ${suffix}`,
              shortCode: "LN1",
            }),
          })
        ).json();
        const t1b = await (
          await fetch("/api/teams", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sportSlug: "football",
              name: `Lions Reserve ${suffix}`,
              shortCode: "LNR",
            }),
          })
        ).json();
        const p1 = await (
          await fetch("/api/players", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              teamId: t1.team.id,
              fullName: "Player One A",
              position: "FORWARD",
              jerseyNumber: 10,
            }),
          })
        ).json();
        const p2 = await (
          await fetch("/api/players", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              teamId: t1.team.id,
              fullName: "Player One B",
              position: "GOALKEEPER",
              jerseyNumber: 1,
            }),
          })
        ).json();

        const entryOk = await fetch(`/api/tournaments/${trnId}/entries`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: t1.team.id,
            playerIds: [p1.player.id, p2.player.id],
          }),
        });
        const entryDup = await fetch(`/api/tournaments/${trnId}/entries`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: t1b.team.id,
            playerIds: [p1.player.id, p2.player.id],
          }),
        });
        return {
          teamId: t1.team.id,
          entryOkStatus: entryOk.status,
          entryDupStatus: entryDup.status,
        };
      },
      { trnId, suffix }
    );
    expect(b1Setup.entryOkStatus).toBe(201);
    expect(b1Setup.entryDupStatus).toBe(409);
    await signOut(page);

    // 4. Bank Two creates team + 2 players and applies via /dashboard/applications UI
    await signIn(page, b2Email, "LifePass2026!");
    await page.goto("/dashboard/teams");
    await page.fill("#team-name", `Eagles Two ${suffix}`);
    await page.fill("#team-code", "EG2");
    await page.locator("form").first().getByRole("button", { name: /Создать/i }).click();
    await expect(page.locator("#player-team")).toContainText(`Eagles Two ${suffix}`);

    for (const [pName, pNum] of [
      ["Player Two A", "7"],
      ["Player Two B", "1"],
    ] as const) {
      await page.fill("#player-name", pName);
      await page.fill("#player-num", pNum);
      await page.locator("form").nth(1).getByRole("button", { name: /Создать/i }).click();
      await expect(page.getByText(pName)).toBeVisible();
    }

    await page.goto("/dashboard/applications");
    await page.selectOption("#app-tournament", trnId);
    await page.getByRole("button", { name: /Отправить/i }).click();
    await expect(page.locator("table").getByText(trnName)).toBeVisible();
    await signOut(page);

    // 5. ORGANIZER approves both entries, creates Group A, schedules group match & final, tests tie + tiebreak + amendment + LIVE + penalties + completion
    await signIn(page, "organizer@bsl-dev.example", "BslDemo2026!");
    await page.goto(`/organizer?tournament=${trnId}`);

    // Approve both pending entries in UI
    const approveButtons = page.locator("table").first().getByRole("button", { name: /Одобрить/i });
    await expect(approveButtons).toHaveCount(2);
    await approveButtons.first().click();
    await expect(approveButtons).toHaveCount(1);
    await approveButtons.first().click();
    await expect(approveButtons).toHaveCount(0);

    // Fetch tournament detail to orchestrate group, tie, tiebreak, amendment, LIVE, penalty final & completion cleanly
    const lifecycleResult = await page.evaluate(async (tid: string) => {
      const detail0 = await (await fetch(`/api/tournaments/${tid}`)).json();
      const [e1, e2] = detail0.entries;

      // Create Group A and assign both teams
      const grp = await (
        await fetch(`/api/tournaments/${tid}/groups`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: "A", name: "Group A", advancingCount: 2 }),
        })
      ).json();
      for (const entry of [e1, e2]) {
        await fetch(`/api/tournaments/${tid}/groups`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ groupId: grp.group.id, teamId: entry.teamId }),
        });
      }

      // Schedule Group Match 1 & Final
      const gm = await (
        await fetch(`/api/tournaments/${tid}/matches`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stage: "GROUP",
            groupId: grp.group.id,
            roundName: "Тур 1",
            matchNumber: 1,
            homeTeamId: e1.teamId,
            awayTeamId: e2.teamId,
          }),
        })
      ).json();

      const fm = await (
        await fetch(`/api/tournaments/${tid}/matches`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stage: "FINAL",
            roundName: "Финал",
            matchNumber: 2,
            homeTeamId: e1.teamId,
            awayTeamId: e2.teamId,
          }),
        })
      ).json();

      // Enter 1:1 draw -> creates unresolved tie
      await fetch(`/api/matches/${gm.match.id}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeScore: 1, awayScore: 1 }),
      });
      const detailTied = await (await fetch(`/api/tournaments/${tid}`)).json();
      const tieDetected = detailTied.groups[0].hasUnresolvedTie === true;

      // Resolve tie explicitly
      const tbRes = await fetch(`/api/tournaments/${tid}/tiebreak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: grp.group.id,
          orderedTeamIds: [e2.teamId, e1.teamId],
        }),
      });
      const detailAfterTb = await (await fetch(`/api/tournaments/${tid}`)).json();
      const tieResolved = detailAfterTb.groups[0].hasUnresolvedTie === false;

      // Amend group match result (1:1 -> 2:0) -> standings must recompute cleanly
      await fetch(`/api/matches/${gm.match.id}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeScore: 2, awayScore: 0 }),
      });
      const detailAmended = await (await fetch(`/api/tournaments/${tid}`)).json();

      // Set Final LIVE, reject draw without penalties, then confirm draw WITH penalties (3:4 -> e2 wins!)
      const liveRes = await fetch(`/api/matches/${fm.match.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "LIVE" }),
      });
      const badDraw = await fetch(`/api/matches/${fm.match.id}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeScore: 1, awayScore: 1 }),
      });
      const goodFinal = await fetch(`/api/matches/${fm.match.id}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          homeScore: 1,
          awayScore: 1,
          homePenalties: 3,
          awayPenalties: 4,
        }),
      });
      await fetch(`/api/matches/${fm.match.id}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: e2.teamId,
          eventType: "GOAL",
          minute: 42,
        }),
      });

      // Complete tournament once -> repeat completion must return 409; amending after completion must return 409
      const comp1 = await fetch(`/api/tournaments/${tid}/complete`, {
        method: "POST",
      });
      const comp2 = await fetch(`/api/tournaments/${tid}/complete`, {
        method: "POST",
      });
      const amendAfterComplete = await fetch(`/api/matches/${fm.match.id}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeScore: 5, awayScore: 0 }),
      });

      return {
        tieDetected,
        tbStatus: tbRes.status,
        tieResolved,
        amendedStandings: detailAmended.groups[0].standings,
        liveStatus: liveRes.status,
        badDrawStatus: badDraw.status,
        goodFinalStatus: goodFinal.status,
        comp1Status: comp1.status,
        comp2Status: comp2.status,
        amendAfterCompleteStatus: amendAfterComplete.status,
        finalMatchId: fm.match.id,
        winnerTeamName: e2.teamName,
        winnerBankName: e2.bankName,
        runnerUpBankName: e1.bankName,
      };
    }, trnId);

    expect(lifecycleResult.tieDetected).toBe(true);
    expect(lifecycleResult.tbStatus).toBe(200);
    expect(lifecycleResult.tieResolved).toBe(true);
    expect(lifecycleResult.amendedStandings[0].played).toBe(1);
    expect(lifecycleResult.amendedStandings[0].points).toBe(3);
    expect(lifecycleResult.amendedStandings[0].goalDifference).toBe(2);
    expect(lifecycleResult.liveStatus).toBe(200);
    expect(lifecycleResult.badDrawStatus).toBe(400);
    expect(lifecycleResult.goodFinalStatus).toBe(200);
    expect(lifecycleResult.comp1Status).toBe(200);
    expect(lifecycleResult.comp2Status).toBe(409);
    expect(lifecycleResult.amendAfterCompleteStatus).toBe(409);

    // Verify public tournament page shows Champion, match page shows penalties & event, rankings show exact points!
    await page.goto(`/tournaments/${trnId}`);
    await expect(page.getByText(lifecycleResult.winnerTeamName).first()).toBeVisible();
    await expect(page.getByText("+100")).toBeVisible();
    await expect(page.getByText("+70")).toBeVisible();

    await page.goto(`/matches/${lifecycleResult.finalMatchId}`);
    await expect(page.getByText(/3 : 4/)).toBeVisible();
    await expect(page.getByText("42'")).toBeVisible();

    await page.goto("/rankings");
    await expect(page.getByText(lifecycleResult.winnerBankName).first()).toBeVisible();
    await expect(page.getByText(lifecycleResult.runnerUpBankName).first()).toBeVisible();
  });

  test("4. Complete account onboarding: admin invite -> /invite/[token] -> password reset -> session invalidation -> replay rejection", async ({
    page,
    browser,
  }) => {
    const suffix = Date.now().toString(36);
    const invitedEmail = `invited.org.${suffix}@bsl-dev.example`;
    const mailSinkDir =
      process.env.BSL_MAIL_SINK_DIR ||
      path.join(process.cwd(), ".data", "mail-sink");

    await page.setViewportSize({ width: 1280, height: 800 });

    // A. Invalid invite link shows clean error state
    await page.goto("/invite/invalid-nonexistent-token-1234567890123456");
    await expect(page.locator('main [role="alert"]')).toContainText(
      /недействительна/i
    );

    // B. SUPER_ADMIN issues an ORGANIZER invitation via /admin UI
    await signIn(page, "admin@bsl-dev.example", "BslDemo2026!");
    await expect(page).toHaveURL(/\/admin/);

    await page.fill("#inv-name", `Invited Organizer ${suffix}`);
    await page.fill("#inv-email", invitedEmail);
    await page.selectOption("#inv-role", "ORGANIZER");
    const inviteRespPromise = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/admin/invitations") &&
        r.request().method() === "POST"
    );
    await page
      .locator("form", { hasText: /Отправить приглашение/i })
      .getByRole("button", { name: /Отправить/i })
      .click();
    const inviteResp = await inviteRespPromise;
    expect(inviteResp.status()).toBe(201);
    const invitePayload = await inviteResp.json();
    expect(invitePayload.invitePath).toMatch(/^\/invite\/.+$/);
    const invitePath: string = invitePayload.invitePath;
    await signOut(page);

    // C. Invited user visits /invite/[token], activates account, lands on /organizer
    await page.goto(invitePath);
    await expect(page.getByText(invitedEmail)).toBeVisible();
    await page.fill("#invite-password", "InvitedPass2026!");
    await page.fill("#invite-confirm-password", "InvitedPass2026!");
    await page.fill("#invite-phone", "+998 90 777 88 99");
    await page.getByRole("button", { name: /Активировать аккаунт/i }).click();
    await page.waitForURL(/\/organizer/, { timeout: 15000 });

    // Capture the active session cookie in a second browser context to verify full session invalidation on password reset
    const activeCookies = await page.context().cookies();
    const sessionCookie = activeCookies.find((c) => c.name === "bsl_session");
    expect(sessionCookie?.value).toBeTruthy();

    const otherDeviceCtx = await browser.newContext({
      baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3005",
    });
    await otherDeviceCtx.addCookies([sessionCookie!]);
    const otherPage = await otherDeviceCtx.newPage();
    await otherPage.goto("/");
    const beforeResetMe = await otherPage.evaluate(async () => {
      const r = await fetch("/api/auth/me");
      return r.json();
    });
    expect(beforeResetMe.user?.email).toBe(invitedEmail);

    // D. Revisiting already-accepted invite link shows "уже было активировано"
    await page.goto(invitePath);
    await expect(page.locator('main [role="alert"]')).toContainText(/активировано/i);

    // E. Request password reset via /forgot-password (verify anti-enumeration on unknown email too)
    await page.goto("/forgot-password");
    await page.fill("#forgot-email", "unknown.nobody@bsl-dev.example");
    await page.getByRole("button", { name: /Отправить ссылку/i }).click();
    await page.locator('main [role="status"]').waitFor({ state: "visible" });

    await page.goto("/forgot-password");
    await page.fill("#forgot-email", invitedEmail);
    const resetReqPromise = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/auth/forgot-password") &&
        r.request().method() === "POST"
    );
    await page.getByRole("button", { name: /Отправить ссылку/i }).click();
    expect((await resetReqPromise).status()).toBe(200);
    await page.locator('main [role="status"]').waitFor({ state: "visible" });

    // Read the delivered reset link from the local dev mail sink
    const mailFiles = fs
      .readdirSync(mailSinkDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) =>
        JSON.parse(fs.readFileSync(path.join(mailSinkDir, f), "utf8")) as {
          to: string;
          category: string;
          sentAt: string;
          meta?: { resetUrl?: string };
        }
      )
      .filter((m) => m.to === invitedEmail && m.category === "password_reset")
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt));

    expect(mailFiles.length).toBeGreaterThanOrEqual(1);
    const resetUrl = mailFiles[0]!.meta?.resetUrl ?? "";
    const resetPath = new URL(resetUrl).pathname;
    expect(resetPath).toMatch(/^\/reset-password\/.+$/);

    // F. Complete password reset on /reset-password/[token]
    await page.goto(resetPath);
    await page.fill("#reset-password", "ResetStrongPass2026!");
    await page.fill("#reset-confirm-password", "ResetStrongPass2026!");
    await page.getByRole("button", { name: /Сохранить новый пароль/i }).click();
    await expect(page.locator('main [role="status"]')).toContainText(/обновлён/i);

    // G. Old session cookie on the second device MUST be immediately invalidated!
    const afterResetMe = await otherPage.evaluate(async () => {
      const r = await fetch("/api/auth/me");
      return r.json();
    });
    expect(afterResetMe.user).toBeNull();
    await otherDeviceCtx.close();

    // H. Reusing the same reset link shows used error state
    await page.goto(resetPath);
    await expect(page.locator('main [role="alert"]')).toContainText(/использована/i);

    // I. Login succeeds with the new password and fails with the old password
    await page.goto("/login");
    await page.fill("#login-email", invitedEmail);
    await page.fill("#login-password", "InvitedPass2026!");
    await page.getByRole("button", { name: /Войти в кабинет/i }).click();
    await expect(page.locator('main [role="alert"]')).toBeVisible();

    await signIn(page, invitedEmail, "ResetStrongPass2026!");
    await expect(page).toHaveURL(/\/organizer/);
  });

  test("5. Bank Manager UX: edit player inline, archive via ConfirmDialog, withdraw pending application & re-apply safely", async ({
    page,
  }) => {
    const suffix = Date.now().toString(36);
    const bankEmail = `ux.mgr.${suffix}@bsl-dev.example`;
    const bankName = `UX Flow Bank ${suffix}`;
    const trnName = `UX Open Cup ${suffix}`;

    await page.setViewportSize({ width: 1280, height: 800 });

    // Setup bank & open tournament cleanly
    await signIn(page, "admin@bsl-dev.example", "BslDemo2026!");
    const setupBank = await page.evaluate(
      async ({ bankName, bankEmail }) => {
        const r = await fetch("/api/admin/banks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: bankName,
            shortName: "UXF",
            city: "Tashkent",
            representative: {
              fullName: "UX Bank Rep",
              email: bankEmail,
              password: "UxBankPass2026!",
            },
          }),
        });
        return r.status;
      },
      { bankName, bankEmail }
    );
    expect(setupBank).toBe(201);
    await signOut(page);

    await signIn(page, "organizer@bsl-dev.example", "BslDemo2026!");
    await page.fill("#org-trn-name", trnName);
    await page.fill("#org-min-roster", "1");
    const trnCreatePromise = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/tournaments") && r.request().method() === "POST"
    );
    await page
      .locator("form", { hasText: /Создать турнир/i })
      .getByRole("button", { name: /Создать/i })
      .click();
    const trnData = await (await trnCreatePromise).json();
    const trnId: string = trnData.tournament.id;
    await signOut(page);

    // Bank Manager creates team + 2 players
    await signIn(page, bankEmail, "UxBankPass2026!");
    await page.goto("/dashboard/teams");
    await page.fill("#team-name", `UX FC ${suffix}`);
    await page.fill("#team-code", "UXC");
    await page.locator("form").first().getByRole("button", { name: /Создать/i }).click();
    await expect(page.locator("#player-team")).toContainText(`UX FC ${suffix}`);

    for (const [pName, pNum] of [
      ["Keep Player", "10"],
      ["Archive Player", "19"],
    ] as const) {
      await page.fill("#player-name", pName);
      await page.fill("#player-num", pNum);
      await page.locator("form").nth(1).getByRole("button", { name: /Создать/i }).click();
      await expect(page.getByText(pName)).toBeVisible();
    }

    // 1. Inline Edit "Keep Player" -> "Edited Striker", #9, FORWARD
    const keepRow = page.locator("tr", { hasText: "Keep Player" });
    await keepRow.getByRole("button", { name: /Изменить/i }).click();
    await page.getByLabel("Player full name").fill("Edited Striker");
    await page.getByLabel("Jersey number").fill("9");
    await page.getByLabel("Player position").selectOption("FORWARD");
    await page.getByRole("button", { name: /Сохранить/i }).click();
    await expect(page.locator('main [role="status"]')).toContainText(/обновлены/i);
    await expect(page.getByText("Edited Striker")).toBeVisible();

    // 2. Soft-archive "Archive Player" via accessible ConfirmDialog
    const archiveRow = page.locator("tr", { hasText: "Archive Player" });
    await archiveRow.getByRole("button", { name: /В архив/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /В архив/i }).click();
    await expect(page.locator('main [role="status"]')).toContainText(/архив/i);
    await expect(page.getByText("Archive Player")).toHaveCount(0);

    // 3. Submit tournament application -> Withdraw via ConfirmDialog -> Verify WITHDRAWN -> Re-apply -> Test concurrent double-withdraw
    await page.goto("/dashboard/applications");
    await page.selectOption("#app-tournament", trnId);
    const applyRespPromise = page.waitForResponse(
      (r) =>
        r.url().includes(`/api/tournaments/${trnId}/entries`) &&
        r.request().method() === "POST"
    );
    await page.getByRole("button", { name: /Отправить/i }).click();
    const applyData = await (await applyRespPromise).json();
    const entryId: string = applyData.entry.id;

    const entryRow = page.locator("tr", { hasText: trnName });
    await expect(entryRow).toBeVisible();
    await entryRow.getByRole("button", { name: /Отозвать заявку/i }).click();
    const withdrawDialog = page.getByRole("dialog");
    await expect(withdrawDialog).toBeVisible();
    await withdrawDialog.getByRole("button", { name: /Отозвать заявку/i }).click();
    await expect(page.locator('main [role="status"]')).toContainText(/отозвана/i);
    await expect(entryRow.getByText(/Отозвана/i)).toBeVisible();

    // Re-apply cleanly while registration is still open
    await page.selectOption("#app-tournament", trnId);
    await page.getByRole("button", { name: /Отправить/i }).click();
    await expect(entryRow.getByText(/На рассмотрении/i)).toBeVisible();

    // Concurrent double-withdraw check: exactly one succeeds (200), the second returns 409 safely
    const doubleWithdraw = await page.evaluate(
      async ({ trnId, entryId }) => {
        const [r1, r2] = await Promise.all([
          fetch(`/api/tournaments/${trnId}/entries/${entryId}/withdraw`, {
            method: "POST",
          }),
          fetch(`/api/tournaments/${trnId}/entries/${entryId}/withdraw`, {
            method: "POST",
          }),
        ]);
        return [r1.status, r2.status].sort((a, b) => a - b);
      },
      { trnId, entryId }
    );
    expect(doubleWithdraw).toEqual([200, 409]);

    // Check 390px mobile zero horizontal overflow on onboarding & dashboard pages
    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobileRoute of [
      "/dashboard/teams",
      "/dashboard/applications",
      "/forgot-password",
      "/invite/invalid-mobile-check-token-1234567890",
      "/reset-password/invalid-mobile-check-token-1234567890",
    ]) {
      await page.goto(mobileRoute);
      const noOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth
      );
      expect(noOverflow, `Mobile overflow on ${mobileRoute}`).toBe(true);
    }
  });

  test("6. Mission 9 interactive UI & auth suite: multi-role login, failed login toast, protected routes, dropdown keyboard nav, tooltips, modal escape, and prefers-reduced-motion", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // A. Protected routes redirect unauthenticated guests to /login
    for (const protectedRoute of ["/admin", "/organizer", "/dashboard"]) {
      await page.goto(protectedRoute);
      await expect(page).toHaveURL(/\/login/);
    }

    // B. Failed login feedback: validation error + wrong password + toast dismiss
    await page.goto("/login");
    await page.fill("#login-email", "invalid-email");
    await page.fill("#login-password", "123");
    await page.getByRole("button", { name: /Войти в кабинет/i }).click();
    const alertBox = page.locator('main [role="alert"]');
    await expect(alertBox).toContainText(/парол/i);

    await page.fill("#login-email", "admin@bsl-dev.example");
    await page.fill("#login-password", "WrongPassword2026!");
    await page.getByRole("button", { name: /Войти в кабинет/i }).click();
    await expect(alertBox).toContainText(/Неверный email или пароль/i);
    await alertBox.getByRole("button", { name: /Close notification/i }).click();
    await expect(alertBox).toHaveCount(0);

    // C. Multi-role login, Account DropdownMenu keyboard operation, logout & re-login
    await signIn(page, "admin@bsl-dev.example", "BslDemo2026!");
    await expect(page).toHaveURL(/\/admin/);

    const menuTrigger = page.locator('header button[aria-haspopup="menu"]');
    await expect(menuTrigger).toBeVisible();
    await menuTrigger.click();
    await expect(menuTrigger).toHaveAttribute("aria-expanded", "true");
    const menu = page.locator('header [role="menu"]');
    await expect(menu).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await signOut(page);

    await signIn(page, "organizer@bsl-dev.example", "BslDemo2026!");
    await expect(page).toHaveURL(/\/organizer/);

    // Verify Organizer Console Mission 11 completeness: Edit tournament panel, Complete ConfirmDialog Escape, and UZ localization
    await expect(page.getByText(/Параметры и регламент турнира/i)).toBeVisible();
    const completeBtn = page.getByRole("button", {
      name: /Официально завершить турнир/i,
    });
    if (await completeBtn.isVisible()) {
      await completeBtn.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await page.getByRole("button", { name: "UZ", exact: true }).click();
    await expect(page.locator("h1")).toContainText("Turnir taşkilotçisi kabineti");
    await expect(page.locator("main")).toContainText("Turnir parametrlari va reglamenti");
    await page.getByRole("button", { name: "RU", exact: true }).click();
    await expect(page.locator("h1")).toContainText("Кабинет организатора турниров");

    await signOut(page);

    await signIn(page, "manager.tcb@bsl-dev.example", "BslDemo2026!");
    await expect(page).toHaveURL(/\/dashboard/);

    // D. Segmented DashboardNav aria-current="page" & Modal Escape dismissal
    await page.goto("/dashboard/teams");
    const teamsTab = page.locator('nav[aria-label="Bank dashboard sections"] a[href="/dashboard/teams"]');
    await expect(teamsTab).toHaveAttribute("aria-current", "page");

    const firstArchiveBtn = page.getByRole("button", { name: /В архив/i }).first();
    if (await firstArchiveBtn.isVisible()) {
      await firstArchiveBtn.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await signOut(page);

    // E. Contextual Tooltip visibility & Escape dismissal on /tournaments/[id]
    await page.goto("/tournaments");
    const firstTournamentLink = page.locator('main a[href^="/tournaments/"]').first();
    await firstTournamentLink.click();
    await expect(page).toHaveURL(/\/tournaments\/.+/);

    const statusTooltipBtn = page.locator('main button[aria-expanded]').first();
    await statusTooltipBtn.click();
    const tooltip = page.locator('main [role="tooltip"]').first();
    await expect(tooltip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tooltip).toHaveCount(0);

    // F. Clean static homepage hero (no football player/ball animation) + 230ms bidirectional button transitions
    await page.goto("/");
    await expect(page.getByTestId("hero-football-scene")).toHaveCount(0);
    await expect(page.getByTestId("hero-football-player")).toHaveCount(0);
    await expect(page.getByTestId("hero-football-ball")).toHaveCount(0);

    const motionAudit = await page.evaluate(() => {
      const cta = document.querySelector('main a[href="/register"]')!;
      return {
        ctaDurationSec: parseFloat(getComputedStyle(cta).transitionDuration),
        ctaProperty: getComputedStyle(cta).transitionProperty,
      };
    });
    expect(motionAudit.ctaDurationSec).toBeGreaterThanOrEqual(0.18);
    expect(motionAudit.ctaDurationSec).toBeLessThanOrEqual(0.3);
    expect(motionAudit.ctaProperty).not.toBe("all");

    // G. Reduced-motion media query enforcement
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const reducedAudit = await page.evaluate(() => {
      const cta = document.querySelector('main a[href="/register"]')!;
      return {
        ctaDurationSec: parseFloat(getComputedStyle(cta).transitionDuration),
      };
    });
    expect(reducedAudit.ctaDurationSec).toBeLessThanOrEqual(0.001);
  });

  test("7. Mission 14.1: password visibility toggle (RU/UZ + keyboard + autofill) & tournament/team/participant safe removal and archival", async ({
    page,
  }) => {
    // A. Password visibility toggle on /login (RU + keyboard + autofill preserved)
    await page.goto("/login");
    const loginPw = page.locator("#login-password");
    await expect(loginPw).toHaveAttribute("type", "password");
    await expect(loginPw).toHaveAttribute("autocomplete", "current-password");

    const showLoginPwBtn = page.getByRole("button", { name: "Показать пароль" });
    await expect(showLoginPwBtn).toHaveAttribute("aria-pressed", "false");
    await showLoginPwBtn.click();
    await expect(loginPw).toHaveAttribute("type", "text");
    const hideLoginPwBtn = page.getByRole("button", { name: "Скрыть пароль" });
    await expect(hideLoginPwBtn).toHaveAttribute("aria-pressed", "true");

    // Keyboard activation toggles back without submitting the form
    await hideLoginPwBtn.focus();
    await page.keyboard.press("Enter");
    await expect(loginPw).toHaveAttribute("type", "password");
    await expect(page).toHaveURL(/\/login/);

    // B. Switch to UZ (Law O'RQ-1184) and verify accessible Uzbek toggle labels on /register
    await page.getByRole("button", { name: "UZ", exact: true }).click();
    await page.waitForTimeout(300);
    await page.goto("/register");
    const regPw = page.locator("#reg-password");
    await expect(regPw).toHaveAttribute("type", "password");
    await expect(regPw).toHaveAttribute("autocomplete", "new-password");
    const uzShowBtn = page.getByRole("button", { name: "Parolni körsatiş" });
    await uzShowBtn.click();
    await expect(regPw).toHaveAttribute("type", "text");
    await expect(
      page.getByRole("button", { name: "Parolni yaşiriş" })
    ).toBeVisible();

    // Switch back to RU for Russian console assertions
    await page.getByRole("button", { name: "RU", exact: true }).click();
    await page.waitForTimeout(300);

    // C. Organizer: delete clean draft tournament via explicit ConfirmDialog
    await signIn(page, "organizer@bsl-dev.example", "BslDemo2026!");
    await page.goto("/organizer");

    // Organizer cannot deactivate users on admin endpoint (403)
    const orgDeactStatus = await page.evaluate(async () => {
      const res = await fetch("/api/admin/users/11111111-1111-4111-8111-111111111111", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleCode: "GUEST", isActive: false }),
      });
      return res.status;
    });
    expect(orgDeactStatus).toBe(403);

    const draftName = `M14.1 Draft Cup ${Date.now().toString(36)}`;
    await page.fill("#org-trn-name", draftName);
    await page.locator("form").first().getByRole("button", { name: "Создать" }).click();
    await expect(page.getByRole("heading", { name: draftName })).toBeVisible({
      timeout: 10000,
    });

    await page.getByRole("button", { name: "Удалить черновик" }).click();
    const deleteDialog = page.getByRole("dialog");
    await expect(deleteDialog).toContainText(
      "Вы действительно хотите удалить этот турнир? Это действие нельзя отменить."
    );
    await deleteDialog.getByRole("button", { name: "Удалить черновик" }).click();
    await expect(page.getByRole("heading", { name: draftName })).toHaveCount(0, {
      timeout: 10000,
    });

    // D. Organizer: create a tournament with a team entry (6 players), remove 1 player from roster, remove team, archive & restore
    const managedName = `M14.1 Managed Cup ${Date.now().toString(36)}`;
    await page.fill("#org-trn-name", managedName);
    await page.fill("#org-min-roster", "5");
    await page.locator("form").first().getByRole("button", { name: "Создать" }).click();
    await expect(page.getByRole("heading", { name: managedName })).toBeVisible({
      timeout: 10000,
    });
    const managedUrl = page.url();
    const managedId = new URL(managedUrl).searchParams.get("tournament")!;
    expect(managedId).toBeTruthy();

    // Sign in as TCB Bank Manager and submit 6 players to this tournament
    await signOut(page);
    await signIn(page, "manager.tcb@bsl-dev.example", "BslDemo2026!");
    const submitResult = await page.evaluate(async (tournamentId) => {
      const me = await (await fetch("/api/auth/me")).json();
      const teamsData = await (await fetch(`/api/teams?bankId=${me.user.bankId}`)).json();
      const teamId = teamsData.teams[0].id;
      const playersData = await (await fetch(`/api/players?teamId=${teamId}`)).json();
      const playerIds = playersData.players
        .slice(0, 6)
        .map((p: { id: string }) => p.id);
      const res = await fetch(`/api/tournaments/${tournamentId}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId, playerIds }),
      });
      return { status: res.status, count: playerIds.length };
    }, managedId);
    expect(submitResult.status).toBe(201);
    expect(submitResult.count).toBe(6);

    // Organizer approves entry, opens roster, removes 1 participant (6 -> 5), then removes team from tournament, then archives & restores
    await signOut(page);
    await signIn(page, "organizer@bsl-dev.example", "BslDemo2026!");
    await page.goto(`/organizer?tournament=${managedId}`);

    await page.getByRole("button", { name: "Одобрить" }).first().click();
    await expect(page.getByText("Команда допущена к турниру.")).toBeVisible({
      timeout: 10000,
    });

    // Draft delete button must NOT appear while tournament has entries
    await expect(page.getByRole("button", { name: "Удалить черновик" })).toHaveCount(0);

    // Open roster details and remove 1 participant (6 -> 5)
    const rosterSummary = page.locator("details summary", {
      hasText: "Состав заявки:",
    }).first();
    await rosterSummary.click();
    await page.getByRole("button", { name: "Убрать из состава" }).first().click();
    const removePlayerDialog = page.getByRole("dialog");
    await expect(removePlayerDialog).toBeVisible();
    await removePlayerDialog.getByRole("button", { name: "Убрать из состава" }).click();
    await expect(
      page.getByText("Игрок исключён из турнирного состава.")
    ).toBeVisible({ timeout: 10000 });
    await expect(rosterSummary).toContainText("(5)");

    // Remove team from tournament via ConfirmDialog
    await page.getByRole("button", { name: "Убрать из турнира" }).first().click();
    const removeTeamDialog = page.getByRole("dialog");
    await expect(removeTeamDialog).toContainText("Профиль банка");
    await removeTeamDialog.getByRole("button", { name: "Убрать из турнира" }).click();
    await expect(page.getByText("Команда снята с турнира.")).toBeVisible({
      timeout: 10000,
    });

    // Archive tournament via accurate non-destructive ConfirmDialog
    await page.getByRole("button", { name: "В архив" }).click();
    const archiveDialog = page.getByRole("dialog");
    await expect(archiveDialog).toContainText("НЕ удалён");
    await archiveDialog.getByRole("button", { name: "В архив" }).click();
    await expect(page.getByText("Турнир перенесён в архив.", { exact: false })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByRole("button", { name: "Восстановить" })).toBeVisible();

    // E. Super Admin sees tournament management section + password visibility on /admin, restores archived tournament & checks invite password toggle
    await signOut(page);
    await signIn(page, "admin@bsl-dev.example", "BslDemo2026!");
    await page.goto("/admin");

    await expect(page.getByRole("heading", { name: /Управление турнирами/i })).toBeVisible();

    // Verify adm-rep-pass password visibility toggle on /admin
    const adminRepPw = page.locator("#adm-rep-pass");
    await expect(adminRepPw).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Показать пароль" }).first().click();
    await expect(adminRepPw).toHaveAttribute("type", "text");

    // Restore the archived tournament right from /admin
    const adminTrnRow = page.locator("tr", { hasText: managedName });
    await expect(adminTrnRow).toBeVisible();
    await adminTrnRow.getByRole("button", { name: "Восстановить" }).click();
    const restoreDialog = page.getByRole("dialog");
    await restoreDialog.getByRole("button", { name: "Восстановить" }).click();
    await expect(page.getByText("Турнир восстановлен из архива.")).toBeVisible({
      timeout: 10000,
    });
  });

  test("8. Mission 14.2: Telegram support links (RU/UZ, no displayed username, mobile/desktop) & complete local password recovery flow", async ({
    page,
    browser,
  }) => {
    const mailSinkDir =
      process.env.BSL_MAIL_SINK_DIR ||
      path.join(process.cwd(), ".data", "mail-sink");
    const targetEmail = "manager.nib@bsl-dev.example";
    const originalPass = "BslDemo2026!";
    const updatedPass = "RecoveredPass2026!";

    await page.setViewportSize({ width: 1280, height: 800 });

    // A. Footer Telegram support link (RU, secure external attributes, username hidden from visible UI)
    await page.goto("/");
    const footerTg = page.locator('footer a[href="https://t.me/Xabibullayev_007"]');
    await expect(footerTg).toBeVisible();
    await expect(footerTg).toHaveAttribute("target", "_blank");
    await expect(footerTg).toHaveAttribute("rel", "noopener noreferrer");
    await expect(footerTg).toContainText("Telegram-поддержка");
    await expect(page.locator("footer")).not.toContainText("@Xabibullayev_007");

    // B. Login & Forgot Password pages: Contact Administration option in RU & UZ (Law O'RQ-1184), no visible username
    await page.goto("/login");
    const loginAdminTg = page.locator('main a[href="https://t.me/Xabibullayev_007"]');
    await expect(loginAdminTg).toBeVisible();
    await expect(loginAdminTg).toHaveAttribute("target", "_blank");
    await expect(loginAdminTg).toHaveAttribute("rel", "noopener noreferrer");
    await expect(loginAdminTg).toContainText("Связаться с администрацией");
    await expect(page.locator("main")).not.toContainText("@Xabibullayev_007");

    // Switch to UZ and verify localized support labels
    await page.getByRole("button", { name: "UZ", exact: true }).click();
    await page.waitForTimeout(300);
    await expect(loginAdminTg).toContainText("Ma'muriyat bilan boğlaniş");
    await expect(page.locator("footer")).toContainText("Telegram yordam");
    await expect(page.locator("main")).not.toContainText("@Xabibullayev_007");

    // Switch back to RU
    await page.getByRole("button", { name: "RU", exact: true }).click();
    await page.waitForTimeout(300);

    // C. Authenticated dashboards show Telegram support cleanly on desktop and 390px mobile
    for (const [email, route] of [
      ["admin@bsl-dev.example", "/admin"],
      ["organizer@bsl-dev.example", "/organizer"],
      ["manager.tcb@bsl-dev.example", "/dashboard"],
    ] as const) {
      await signIn(page, email, originalPass);
      await page.goto(route);
      const dashTg = page.locator('main a[href="https://t.me/Xabibullayev_007"]');
      await expect(dashTg).toBeVisible();
      await expect(dashTg).toHaveAttribute("target", "_blank");
      await expect(dashTg).toHaveAttribute("rel", "noopener noreferrer");
      await expect(page.locator("main")).not.toContainText("@Xabibullayev_007");

      if (route === "/dashboard") {
        await page.goto("/dashboard/teams");
        await expect(page.locator('main a[href="https://t.me/Xabibullayev_007"]')).toBeVisible();
        await page.goto("/dashboard/applications");
        await expect(page.locator('main a[href="https://t.me/Xabibullayev_007"]')).toBeVisible();
      }
      await signOut(page);
    }

    // Mobile 390px layout check on /login, /forgot-password, and footer
    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobileRoute of ["/", "/login", "/forgot-password"]) {
      await page.goto(mobileRoute);
      await expect(
        page.locator('footer a[href="https://t.me/Xabibullayev_007"]')
      ).toBeVisible();
      const noOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth
      );
      expect(noOverflow, `Mobile horizontal overflow on ${mobileRoute}`).toBe(true);
    }

    // D. Complete 9-step Password Recovery Workflow using local mail sink
    await page.setViewportSize({ width: 1280, height: 800 });

    // Establish an active pre-reset session in a separate browser context to verify session revocation
    const preResetCtx = await browser.newContext({
      baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3005",
    });
    const preResetPage = await preResetCtx.newPage();
    await signIn(preResetPage, targetEmail, originalPass);
    const beforeMe = await preResetPage.evaluate(async () => {
      const r = await fetch("/api/auth/me");
      return r.json();
    });
    expect(beforeMe.user?.email).toBe(targetEmail);

    // Count existing sink files before anti-enumeration test
    const countSinkFiles = () =>
      fs.existsSync(mailSinkDir)
        ? fs.readdirSync(mailSinkDir).filter((f) => f.endsWith(".json")).length
        : 0;

    // Anti-enumeration check: unknown external Gmail address returns identical UI without writing any mail sink file
    const beforeUnknownCount = countSinkFiles();
    await page.goto("/forgot-password");
    await expect(
      page.locator('main a[href="https://t.me/Xabibullayev_007"]')
    ).toBeVisible();
    await page.fill("#forgot-email", "nonexistent.user@gmail.com");
    await page.getByRole("button", { name: /Отправить ссылку/i }).click();
    await page.locator('main [role="status"]').waitFor({ state: "visible" });
    await expect(page.locator('[role="note"]')).toContainText(
      /Локальный почтовый шлюз/i
    );
    expect(countSinkFiles()).toBe(beforeUnknownCount);

    // Step 1-2: Request reset for active test account -> generates password_reset envelope in local mail sink
    await page.goto("/forgot-password");
    await page.fill("#forgot-email", targetEmail);
    const forgotRespPromise = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/auth/forgot-password") &&
        r.request().method() === "POST"
    );
    await page.getByRole("button", { name: /Отправить ссылку/i }).click();
    const forgotResp = await forgotRespPromise;
    expect(forgotResp.status()).toBe(200);
    expect(forgotResp.headers()["cache-control"]).toContain("no-store");
    await page.locator('main [role="status"]').waitFor({ state: "visible" });
    await expect(page.locator('[role="note"]')).toContainText(
      /Локальный почтовый шлюз/i
    );

    // Step 3: Retrieve generated reset link from local mail sink
    const resetMails = fs
      .readdirSync(mailSinkDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) =>
        JSON.parse(fs.readFileSync(path.join(mailSinkDir, f), "utf8")) as {
          to: string;
          category: string;
          sentAt: string;
          text: string;
          meta?: { resetUrl?: string };
        }
      )
      .filter((m) => m.to === targetEmail && m.category === "password_reset")
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt));

    expect(resetMails.length).toBeGreaterThanOrEqual(1);
    const resetUrl = resetMails[0]!.meta?.resetUrl ?? "";
    expect(resetMails[0]!.sentAt).toBeTruthy();
    expect(resetMails[0]!.text).toContain(resetUrl);
    const resetPath = new URL(resetUrl).pathname;
    const rawToken = resetPath.replace("/reset-password/", "");
    expect(rawToken.length).toBeGreaterThanOrEqual(32);

    // Verify reset token inspection endpoint returns valid + expiresAt + Cache-Control: no-store
    const inspectResult = await page.evaluate(async (token) => {
      const res = await fetch(`/api/auth/reset-password/${token}`);
      return {
        status: res.status,
        cacheControl: res.headers.get("cache-control"),
        body: await res.json(),
      };
    }, rawToken);
    expect(inspectResult.status).toBe(200);
    expect(inspectResult.cacheControl).toContain("no-store");
    expect(inspectResult.body.status).toBe("valid");
    expect(inspectResult.body.expiresAt).toBeTruthy();

    // Step 4-5: Open reset link, verify PasswordInput toggle + Telegram support, submit new password
    await page.goto(resetPath);
    await expect(
      page.locator('main a[href="https://t.me/Xabibullayev_007"]')
    ).toBeVisible();
    await expect(page.locator("#reset-password")).toHaveAttribute("type", "password");
    await page.fill("#reset-password", updatedPass);
    await page.fill("#reset-confirm-password", updatedPass);
    await page.getByRole("button", { name: /Сохранить новый пароль/i }).click();
    await expect(page.locator('main [role="status"]')).toContainText(/успешно обновлён/i);

    // Step 9 (session revocation): Pre-reset session in other context MUST be immediately revoked
    const afterMe = await preResetPage.evaluate(async () => {
      const r = await fetch("/api/auth/me");
      return r.json();
    });
    expect(afterMe.user).toBeNull();
    await preResetCtx.close();

    // Step 6: Old password must no longer work (401)
    const oldLoginStatus = await page.evaluate(
      async ({ email, password }) => {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        return res.status;
      },
      { email: targetEmail, password: originalPass }
    );
    expect(oldLoginStatus).toBe(401);

    // Step 7: New password works cleanly (200 -> /dashboard)
    await signIn(page, targetEmail, updatedPass);
    await expect(page).toHaveURL(/\/dashboard/);
    await signOut(page);

    // Step 8: Reset token cannot be reused (UI shows "использована" & API returns 409)
    await page.goto(resetPath);
    await expect(page.locator('main [role="alert"]')).toContainText(/использована/i);
    const replayStatus = await page.evaluate(
      async ({ token }) => {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, password: "AnotherPassword2026!" }),
        });
        return res.status;
      },
      { token: rawToken }
    );
    expect(replayStatus).toBe(409);
  });

  test("9. UX-04B: Hybrid rankings & standings tables/cards, Quick-Jump navigation, match states, zero mobile overflow (RU & UZ)", async ({
    page,
  }) => {
    const viewports = [
      { width: 1280, height: 800, mobile: false },
      { width: 1024, height: 800, mobile: false },
      { width: 768, height: 900, mobile: false },
      { width: 390, height: 844, mobile: true },
    ];

    // Check /rankings across RU & UZ and all 4 viewports
    for (const locale of ["ru", "uz"] as const) {
      await page.goto("/");
      await page.evaluate(async (loc) => {
        await fetch("/api/locale", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locale: loc }),
        });
      }, locale);

      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto("/rankings");

        const mainText = (await page.locator("main").textContent()) ?? "";
        expect(mainText).not.toMatch(/Официальный сезонный|rasmiy mavsumiy/i);
        await expect(page.getByTestId("rankings-scope-bar")).toBeVisible();

        const audit = await page.evaluate(() => {
          const docOverflow =
            document.documentElement.scrollWidth > window.innerWidth;
          const visibleTables = Array.from(
            document.querySelectorAll("main table")
          ).filter((el) => el.getBoundingClientRect().width > 0);
          const maxTableOverflow = visibleTables.reduce((acc, tbl) => {
            const wrap = tbl.parentElement || tbl;
            return Math.max(
              acc,
              Math.max(0, Math.round(wrap.scrollWidth - wrap.clientWidth))
            );
          }, 0);
          return { docOverflow, maxTableOverflow };
        });
        expect(audit.docOverflow).toBe(false);
        expect(audit.maxTableOverflow).toBe(0);

        if (vp.mobile) {
          await expect(page.getByTestId("rankings-mobile-cards")).toBeVisible();
          await expect(page.getByTestId("rankings-leader-strip")).toBeHidden();
        } else {
          await expect(page.getByTestId("rankings-mobile-cards")).toBeHidden();
        }
      }

      // Filtered empty state on /rankings shows clean reset action
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/rankings?season=nonexistent-ux04b-season");
      await expect(page.locator('main a[href="/rankings"]').first()).toBeVisible();
    }

    // Check /tournaments/[id] Quick-Jump, standings & match cards across RU & UZ
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(async () => {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: "ru" }),
      });
    });
    await page.goto("/tournaments");
    const trnHref = await page
      .locator('main a[href^="/tournaments/"]')
      .first()
      .getAttribute("href");
    expect(trnHref).toBeTruthy();

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 768, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(trnHref!);
      await expect(page.getByTestId("tournament-quick-jump")).toBeVisible();

      // Every Quick-Jump anchor must point to a real target section on the page
      const jumpCheck = await page.evaluate(() => {
        const links = Array.from(
          document.querySelectorAll('[data-testid="tournament-quick-jump"] a[href^="#"]')
        );
        const missing = links
          .map((a) => a.getAttribute("href"))
          .filter((h) => !h || !document.querySelector(h));
        const docOverflow =
          document.documentElement.scrollWidth > window.innerWidth;
        const visibleTables = Array.from(
          document.querySelectorAll("main table")
        ).filter((el) => el.getBoundingClientRect().width > 0);
        const maxTableOverflow = visibleTables.reduce((acc, tbl) => {
          const wrap = tbl.parentElement || tbl;
          return Math.max(
            acc,
            Math.max(0, Math.round(wrap.scrollWidth - wrap.clientWidth))
          );
        }, 0);
        return { count: links.length, missing, docOverflow, maxTableOverflow };
      });
      expect(jumpCheck.count).toBeGreaterThanOrEqual(3);
      expect(jumpCheck.missing).toEqual([]);
      expect(jumpCheck.docOverflow).toBe(false);
      expect(jumpCheck.maxTableOverflow).toBe(0);
    }

    // Verify /matches/[id] removes unsupported "Официальный результат" wording
    const matchLink = page.locator('main a[href^="/matches/"]').first();
    if ((await matchLink.count()) > 0) {
      await matchLink.click();
      await expect(page).toHaveURL(/\/matches\/.+/);
      const matchText = (await page.locator("main").textContent()) ?? "";
      expect(matchText).not.toMatch(/Официальный результат|Rasmiy natija/i);
    }
  });
});
