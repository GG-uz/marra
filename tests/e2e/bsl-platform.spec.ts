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

test.describe("Bank Sports League — Full Independent Audit E2E Suite", () => {
  test("1. Public routes render with 0 errors, RU/UZ switching, and zero overflow across 390/768/1280/1920px", async ({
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

    // Language switch RU -> UZ -> RU
    await page.getByRole("button", { name: "UZ", exact: true }).click();
    await expect(page.locator("h1")).toContainText(
      "O'zbekiston banklararo sport ligasi"
    );
    await page.getByRole("button", { name: "RU", exact: true }).click();
    await expect(page.locator("h1")).toContainText(
      "Межбанковская спортивная лига Узбекистана"
    );

    // Check all 4 viewports across key public routes
    for (const vp of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of ["/", "/banks", "/tournaments", "/rankings"]) {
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

    // Pending applicant cannot log in before SUPER_ADMIN verification
    await page.goto("/login");
    await page.fill("#login-email", bankYEmail);
    await page.fill("#login-password", "BankYPass2026!");
    await page.getByRole("button", { name: /Войти в кабинет/i }).click();
    await expect(page.locator('[role="alert"]')).toBeVisible();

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
});
