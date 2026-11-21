# Bank Sports League (BSL) — Mission 13.1: Final Dependency Security Remediation Report

- **Project:** Bank Sports League (`D:\AI\Bank Sports League`)
- **Base Commit:** `82b6f71` (`main`, post-Mission 13 security audit & launch checklist)
- **Remediation & Regression Test Commit:** `2248708` (`2248708e9380fd46e2136ad833db017777c2e30b`)
- **Environment Verified On:** Node.js `v24.19.0`, npm `11.17.0`
- **Deployment Action Taken:** None (remediation and verification only; `D:\AI\Backups` untouched)

---

## 1. Executive Summary

All remaining production and development dependency security advisories flagged during Mission 13 were investigated, cleanly remediated without `--force`, `--legacy-peer-deps`, or silent `overrides`, and fully verified across static checks, unit/integration/RLS suites, coverage, production build, and Playwright Chromium E2E testing.

- **Production Dependencies (`npm audit --omit=dev`):** **1 High → 0 vulnerabilities** (`0 critical, 0 high, 0 moderate, 0 low`).
- **All Dependencies (`npm audit`):** **8 vulnerabilities (2 Critical, 1 High, 5 Moderate) → 0 vulnerabilities** (`0 critical, 0 high, 0 moderate, 0 low`).
- **Codebase Readiness Status:** **0 unresolved production or development dependency vulnerabilities.** Public production deployment remains gated strictly on external Uzbekistan infrastructure / Law No. ZRU-547 / TLS / SMTP / live backup drill prerequisites tracked in `docs/LAUNCH_READINESS_CHECKLIST.md`.

---

## 2. Vulnerability Investigation & Exposure Assessment

### 2.1 Production Dependency Advisory — `GHSA-mrhx-c7xc-m3w5` (`zod@3.25.76`)
- **Advisory:** *Zod can exhaust memory while validating oversized constrained collections* (Severity: **High**, affected: `zod < 4.6.6`, fixed in: `zod >= 4.6.6`, installed: `zod@4.6.7`).
- **Actual Application Exposure Assessment:**
  - Inspected all 5 files referencing `zod` in the repository (`src/lib/validation/schemas.ts`, `src/lib/http.ts`, `src/app/api/admin/banks/route.ts`, `src/app/api/admin/banks/[id]/route.ts`, `src/app/api/locale/route.ts`).
  - Two authenticated schemas contained constrained array collections susceptible to pre-fix `O(N)` element validation before `.max()` enforcement:
    1. `applyTournamentSchema.playerIds` (`z.array(z.string().uuid()).min(1).max(40)`) on `POST /api/tournaments/[id]/entries`.
    2. `updateTiebreakSchema.orderedTeamIds` (`z.array(z.string().uuid()).min(2)`) on `POST /api/tournaments/[id]/tiebreak` (previously lacked an upper `.max()` bound and did not yet use `readBoundedJson`).
  - Unauthenticated public endpoints were already bounded to `64 KB` via `readBoundedJson` in Mission 13, limiting pre-auth blast radius; however, upgrading to `zod@4.6.7` eliminates the root vulnerability entirely at the parser level.
- **Peer Dependency Investigation:**
  - Verified exact manifest ranges in `node_modules`:
    - `eslint-plugin-react-hooks@7.1.1` declares `"zod": "^3.25.0 || ^4.0.0"`.
    - `zod-validation-error@4.0.2` declares `peerDependencies: { "zod": "^3.25.0 || ^4.0.0" }`.
  - Consequently, `npm install zod@^4.6.7` resolved cleanly with **zero peer dependency conflicts** and deduplicated the entire dependency tree onto a single `zod@4.6.7` instance (`npm ls zod`).

### 2.2 Development-Only Advisories (`vitest@3.2.7` Toolchain)
All 7 remaining advisories existed strictly in `devDependencies` (confirmed absent from `npm audit --omit=dev`):
- `tinypool <= 2.1.1` (**Critical**): `GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr` (prototype pollution gadgets in worker options).
- `vitest 0.0.95 - 4.1.10` & `@vitest/mocker <= 4.1.11` (**Critical / Moderate**): `GHSA-82fw-gwwq-j7x9` (path traversal via redirect mock), `GHSA-qxg6-89mg-rqv8` (manual mock registration code injection).
- `glob 9.0.0 - 14.0.1` (**Moderate**): `GHSA-3g3m-2fjr-6pw4` (AbortSignal cancellation bypass).
- `minimatch 7.0.0 - 11.0.0` (**Moderate**): `GHSA-g3hv-75wg-m249` (globparts DoS amplification).
- `test-exclude >= 7.0.0` & `@vitest/coverage-v8 <= 4.1.10` (**Moderate**): transitive pull-in of vulnerable `glob`/`minimatch`/`vitest`.

**Resolution:** Upgraded `vitest` and `@vitest/coverage-v8` from `^3.1.4` (`3.2.7`) to `^5.1.1` via clean `npm install -D vitest@^5.1.1 @vitest/coverage-v8@^5.1.1`. Engine requirement (`node: "^22.12.0 || ^24.0.0 || >=26.0.0"`) matches our runtime (`v24.19.0`) and `@types/node: "^22"`. Removed 69 obsolete transitive packages cleanly without `--force`, `--legacy-peer-deps`, or overrides.

---

## 3. Schema Review & Compatibility Hardening (Zod 3 → Zod 4.6.7)

Every schema across all 5 Zod-using files was audited for Zod v4 compatibility and API contract preservation:
1. **`ZodError` API Contract (`src/lib/http.ts`):**
   - Verified `handleApiError` already reads `error.issues` (compatible with Zod v4) and returns `{ error: "Validation failed", details: [{ path, message }] }` with HTTP `400`.
   - Hardened path formatting to `issue.path.map(String).join(".")` so `PropertyKey[]` (including potential symbol keys in Zod v4) can never throw during serialization.
2. **Constrained Collection & Request-Body Defense-in-Depth:**
   - Added `.max(64)` to `updateTiebreakSchema.orderedTeamIds` in `src/lib/validation/schemas.ts`.
   - Wired `readBoundedJson(request)` (`64 KB` cap -> `413`, invalid JSON -> `400`) onto `POST /api/tournaments/[id]/entries`, `POST /api/tournaments/[id]/tiebreak`, and public `POST /api/locale`.
3. **Preserved Behaviors Verified:**
   - Leading/trailing whitespace trimming before `.email()` validation (`loginSchema`, `createInvitationSchema`, `forgotPasswordSchema`, `bankApplicationSchema`).
   - Nullable/optional numeric coercion (`z.coerce.number().int()...nullable().optional()`) keeping `null` as `null` and coercing numeric strings cleanly (`createPlayerSchema`, `updatePlayerSchema`, `createMatchEventSchema`, `createVenueSchema`).
   - RFC 4122 v4 UUID compatibility across PostgreSQL `gen_random_uuid()` IDs and test fixtures.
   - ISO-8601 `.datetime()` parsing, default values, `.optional().or(z.literal(""))`, tournament roster/date `.refine()` custom paths (`minRosterSize`, `endsAt`) and exact error messages, and RU/UZ localization dictionaries (`O‘RQ-1184`).

---

## 4. Before vs. After `npm audit` Results

| Audit Command | Before Mission 13.1 | After Mission 13.1 |
| :--- | :--- | :--- |
| `npm audit --omit=dev` *(Production only)* | **1 High** (`zod@3.25.76`), 0 Critical, 0 Moderate, 0 Low | **0 vulnerabilities** (`0 critical, 0 high, 0 moderate, 0 low`) |
| `npm audit` *(All dependencies incl. dev)* | **8 total** (2 Critical, 1 High, 5 Moderate, 0 Low) | **0 vulnerabilities** (`0 critical, 0 high, 0 moderate, 0 low`) |

Exact post-remediation JSON metadata:
- `npm audit --omit=dev --json`: `{"vulnerabilities":{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0},"dependencies":{"prod":42,"dev":464,"optional":137,"peer":26,"peerOptional":0,"total":544}}`
- `npm audit --json`: `{"vulnerabilities":{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0},"dependencies":{"prod":42,"dev":464,"optional":137,"peer":26,"peerOptional":0,"total":544}}`

---

## 5. Complete Verification Suite Results

All verification checks were executed after the final Mission 13.1 upgrades and edits:

| Gate | Command | Exact Result |
| :--- | :--- | :--- |
| **Prod Dependency Audit** | `npm.cmd audit --omit=dev` | **PASS — `found 0 vulnerabilities`** |
| **Full Dependency Audit** | `npm.cmd audit` | **PASS — `found 0 vulnerabilities`** |
| **TypeScript Check** | `npm.cmd run typecheck` (`tsc --noEmit`) | **PASS — 0 errors** |
| **ESLint Check** | `npm.cmd run lint` (`eslint`) | **PASS — 0 errors, 0 warnings** |
| **Vitest Unit & Integration Suite** | `npm.cmd run test` (`vitest v5.1.1`) | **PASS — 8/8 test files, 48/48 tests passed** (20.08s) |
| — Restricted-Role RLS Suite | `tests/integration/rls-restricted-role.test.ts` | **8/8 passed** |
| — Migration/Concurrency/Backup Drill | `tests/integration/security-audit-and-recovery.test.ts` | **3/3 passed** |
| — Security, RU/UZ & Zod 4 Regression Suite | `tests/unit/security-and-validation.test.ts` | **15/15 passed** (58ms — includes 100,000-element `GHSA-mrhx-c7xc-m3w5` fast-rejection test, Zod v4 coercion/trimming/refinement tests, and `handleApiError(ZodError)` HTTP 400 contract test) |
| **V8 Coverage Suite** | `npm.cmd run test:coverage` (`@vitest/coverage-v8@5.1.1`) | **PASS — 8/8 files, 48/48 tests** (`src/lib/validation/schemas.ts`: 97.14% lines, 100% branches, 100% functions) |
| **Production Build** | `npm.cmd run build` (`next build --webpack`) | **PASS** (Compiled in 7.0s, TypeScript 7.1s, 20/20 static pages, 55 app/API routes) |
| **Playwright Chromium E2E Suite** | `npm.cmd run test:e2e` vs rebuilt `next start` (`127.0.0.1:3006`) | **PASS — 6/6 suites passed** (37.5s; 0 console/CSP/page errors, RU/UZ switching, RBAC/isolation, full tournament lifecycle + tiebreak, onboarding/reset, Bank Manager UX, multi-role UI) |

*Note:* Vitest 5.1.1 (Vite 8) emits a non-blocking informational notice about `vitest.config.ts` using ESM syntax in a CommonJS package without `"type": "module"`. Changing `"type": "module"` in `package.json` was intentionally avoided to preserve Next.js / script compatibility; the notice does not affect test execution or production builds.

---

## 6. Modified & Created Files

### Modified Files (9)
1. `package.json` (`zod` → `^4.6.7`, `vitest` → `^5.1.1`, `@vitest/coverage-v8` → `^5.1.1`)
2. `package-lock.json` (clean npm 11 resolution, zero overrides)
3. `src/lib/validation/schemas.ts` (`updateTiebreakSchema.orderedTeamIds` `.max(64)`)
4. `src/lib/http.ts` (`issue.path.map(String).join(".")` safe Zod v4 `PropertyKey[]` serialization)
5. `src/app/api/tournaments/[id]/entries/route.ts` (`readBoundedJson`)
6. `src/app/api/tournaments/[id]/tiebreak/route.ts` (`readBoundedJson`)
7. `src/app/api/locale/route.ts` (`readBoundedJson`)
8. `tests/unit/security-and-validation.test.ts` (3 new Mission 13.1 Zod 4.6.7 & `GHSA-mrhx-c7xc-m3w5` regression tests)
9. `docs/LAUNCH_READINESS_CHECKLIST.md` (marked dependency remediation P0 complete)

### Created Files (1)
1. `docs/MISSION_13_1_REPORT.md` *(this report)*

---

## 7. Git Commit References

- **Dependency Remediation, Hardening & Tests Commit:** `2248708` (`2248708e9380fd46e2136ad833db017777c2e30b`) — `security(mission-13.1): upgrade zod to 4.6.7 and vitest/coverage-v8 to 5.1.1 with zero audit vulnerabilities`
- **Mission 13.1 Report & Checklist Update Commit:** Immediately follows `2248708` on `main`.
