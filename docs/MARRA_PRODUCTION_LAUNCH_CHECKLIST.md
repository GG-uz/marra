# MARRA — Production Launch Checklist
## Prioritized Pre-Launch, Go-Live & 2-Person Operations Runbook

**Project:** `D:\AI\Bank Sports League` (Brand: **MARRA**)  
**Companion Reports:** `docs/MARRA_MISSION_16_LAUNCH_READINESS.md`, `docs/MARRA_FIRST_BANK_PILOT_PLAN.md`  
**Rule:** Do **NOT** invite real banks or public users until every **P0** item below is checked and verified with real evidence.

---

## P0 — Launch Blockers (Mandatory Before Public Launch)

### 1. Domain & DNS
- [ ] **Domain decision finalized:** Either register an available `.uz` domain (e.g. `marrasport.uz`, `marraleague.uz`, `marraliga.uz`, `playmarra.uz` — confirmed unregistered on `whois.cctld.uz` at audit time) OR complete verified registrar transfer of `marra.uz` (currently registered by a third party until `24-Jul-2027`).
- [ ] Domain registered under the founders' / operating legal entity's own registrar account with **2FA enabled** and **transfer lock active**.
- [ ] DNS records configured:
  - [ ] `A` `@` → `<VPS_IPV4>`
  - [ ] `A` `www` → `<VPS_IPV4>`
  - [ ] `CAA` `@` → `0 issue "letsencrypt.org"`
  - [ ] `TXT` `@` (SPF), `CNAME`/`TXT` (DKIM), `TXT` `_dmarc` (`p=quarantine`, upgrade to `p=reject` after 14 days)

### 2. Required Pre-Deploy Code & Container Fixes (Requires Owner Approval)
- [ ] **Fix `Dockerfile`:** Add `COPY public ./public` to `builder` and `COPY --from=builder --chown=nextjs:nodejs /app/public ./public` to `runner` so `/brand/marra-*.png` logos, favicons, and OG image serve `200 OK` instead of `404`.
- [ ] Build the production Docker image (`docker compose -f deploy/docker-compose.prod.yml --profile ops build`) and verify `GET /brand/marra-logo-dark.png`, `GET /brand/marra-favicon-64.png`, and `GET /api/health` all return `200 OK` from the real container.
- [ ] Re-run full automated suite after any code patch (`typecheck`, `lint`, `vitest`, Playwright E2E, `npm audit`, `next build`).

### 3. Tashkent VPS, PostgreSQL 16 & HTTPS Provisioning
- [ ] Tashkent Ubuntu 24.04 LTS VPS provisioned (`2 vCPU / 4 GB RAM / 60–80 GB SSD / 1 IPv4` at MyCloud or ServerPlus).
- [ ] Host hardened: non-root `deploy` user, SSH key-only login (`PermitRootLogin no`, `PasswordAuthentication no`), UFW allowing strictly `22/limit`, `80`, `443/tcp+udp`, `fail2ban`, `unattended-upgrades`, timezone `Asia/Tashkent`.
- [ ] `deploy/.env.prod` created **only on VPS** (`chmod 600`), populated with **unique 32-byte random secrets** (`openssl rand -hex 32`) — never committed to Git, never reused from dev/demo.
- [ ] PostgreSQL 16 started cleanly (`127.0.0.1:5432` loopback only); `deploy/postgres/init-roles.sql` executed and verified (`bsl_app` has `rolsuper = f`, `rolbypassrls = f`).
- [ ] Migrations `0001`–`0006` applied via `--profile ops run --rm ops npm run db:migrate` (`schema_migrations` count = `6`).
- [ ] **Zero demo seeds run** (`seed-dev.ts` and `seed-demo.ts` MUST NOT exist or run in production).
- [ ] Single initial `SUPER_ADMIN` provisioned via `--profile ops` `npm run db:bootstrap-admin` with explicit `ADMIN_NAME`, founder email, and 14+ char unique password (entered via `read -s`).
- [ ] `web` + `caddy` started; Let's Encrypt HTTPS certificate active; `www.` redirects `308` to apex; HSTS and CSP headers confirmed.

### 4. Live Transactional SMTP Verification
- [ ] EU-hosted transactional SMTP provisioned (Amazon SES `eu-central-1` Frankfurt or Brevo EU) with verified sender domain (`noreply@<domain>`).
- [ ] Outbound port `587` (STARTTLS) or `465` (TLS) confirmed open from VPS.
- [ ] Live **Invitation email** (`/admin` → `/invite/[token]`) delivered to Gmail AND corporate/Outlook test inbox — verified `SPF=PASS`, `DKIM=PASS`, `DMARC=PASS`, HTTPS link works.
- [ ] Live **Password Reset email** (`/forgot-password` → `/reset-password/[token]`) delivered, password changed, old password rejected (`401`), pre-reset session revoked, replay blocked (`409`).

### 5. Legal & Privacy Minimum Baseline
- [ ] Legal operator identity (LLC / NGO / individual entrepreneur) confirmed with local Uzbekistan specialist.
- [ ] Bilingual RU + UZ (`O‘RQ-1184`) **Privacy Notice** published and linked in footer / onboarding.
- [ ] Pilot Bank Participation Agreement includes bank confirmation of employee consent for listing players' full names and birth years on public tournament pages.
- [ ] Brand/trademark screening checklist (`im.adliya.uz` + WIPO Madrid, Classes 41 & 42, Latin `MARRA` + Cyrillic `МАРРА`) initiated.

---

## P1 — Strongly Recommended Before First Real Bank Pilot

- [ ] **Align backup script default paths:** Standardize `BACKUP_DIR=/var/backups/bsl` in both `backup-postgres.sh` and `offsite-sync.sh` (and source `deploy/.env.prod` in cron).
- [ ] **Complete live PostgreSQL 16 backup & restore drill:**
  - [ ] Import ops **public** GPG key on VPS (keep private decryption key strictly offline in founder password manager).
  - [ ] Configure `rclone` secondary storage (independent Tashkent S3 or EU Storage Box / B2).
  - [ ] Run nightly cron (`03:15 Asia/Tashkent`) manually once, confirm `*.gpg` lands off-server, then run `deploy/scripts/restore-verify.sh` on a real dump and confirm `migrations_applied = 6`, exit code `0`.
- [ ] **Review & approve public-facing wording refinements** (`"Официальные"` / `"Верифицированные"` / `"Официальный рейтинг"` per `MARRA_MISSION_16_LAUNCH_READINESS.md` §9.3) so banks do not misread MARRA as claiming Central Bank or federation authority.
- [ ] **Update `scripts/bootstrap-admin.ts`** default `ADMIN_NAME` (`"MARRA Super Administrator"`) and update `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md` to reference confirmed MARRA domain and `6` migrations.
- [ ] **Configure external uptime monitoring** (UptimeRobot Free or Better Stack Free) polling `https://<domain>/api/health` every 5 minutes, alerting both founders on Telegram/email for downtime or TLS expiry < 14 days.
- [ ] **Confirm pilot onboarding mode:** Use `/admin` **Invitation** (`/invite/[token]`) for the first 2–3 pilot bank representatives (proves mailbox ownership immediately!) until automated `/register` email-verification & approval emails are added.

---

## P2 — Post-Pilot Improvements (Defer Until After First Successful Tournament)

- [ ] Add automated email-verification token on `/register` plus email notifications on bank application approval/rejection and new-application admin alert.
- [ ] Add PostgreSQL RLS policies to `users` and `user_sessions` (additional defense-in-depth).
- [ ] Add monthly maintenance cron purging expired `user_sessions`, `password_reset_tokens`, and `invitations` older than 90 days.
- [ ] Switch rate limiter to Redis (`BSL_RATE_LIMIT_BACKEND=redis`) only if scaling past 1 web container.
- [ ] Commission a hand-crafted Bézier vector master (`.svg`/`.ai`) of the MARRA logo prior to trademark filing or print banners.
- [ ] Expand platform taxonomy beyond banks (insurance companies, corporate leagues, universities) only after completing the first bank pilot tournament cleanly.

---

## Go-Live Cutover Verification Commands (Run After Starting Production Stack)

```bash
# 1. Health & database connectivity (expect HTTP 200 {"status":"ok","db":"ok",...})
curl -fsS https://<DOMAIN>/api/health

# 2. MARRA brand assets served cleanly from Docker runner (expect HTTP 200, NOT 404)
curl -fsSI https://<DOMAIN>/brand/marra-logo-dark.png | head -n 5
curl -fsSI https://<DOMAIN>/brand/marra-favicon-64.png | head -n 5
curl -fsSI https://<DOMAIN>/brand/marra-og.png | head -n 5

# 3. Security headers & HSTS
curl -fsSI https://<DOMAIN>/ | grep -iE 'strict-transport-security|content-security-policy|x-frame-options|x-content-type-options|referrer-policy'

# 4. www -> apex 308 redirect
curl -fsSI https://www.<DOMAIN>/ | grep -iE '^HTTP|^location:'

# 5. PostgreSQL port MUST NOT be reachable externally (expect refused/timeout)
nc -zv -w 3 <VPS_PUBLIC_IP> 5432
```

---

## 2-Person Operations, Monitoring & Incident Response Playbook

### Weekly 10-Minute Routine (Every Monday Morning)
1. Check external uptime monitor dashboard (target: 99.5%+ uptime, TLS cert valid > 30 days).
2. SSH to VPS and check resources & backup freshness:
   ```bash
   df -h / /var/lib/bsl /var/backups/bsl
   docker ps --format "table {{.Names}}\t{{.Status}}"
   docker stats --no-stream
   tail -n 20 /var/log/bsl-backup.log
   ```
   - **Alert thresholds:** Disk > 75%, container RAM > 80% of limit, or latest off-server `.gpg` backup older than 26 hours.
3. Monthly (1st of month): Run `restore-verify.sh` on a decrypted backup and check `npm audit --omit=dev` on latest release branch.

### Incident Response (2-Person Team)

| Severity | Example | Target Response | Immediate Playbook |
|---|---|---|---|
| **SEV-1 (Site Down / DB Error)** | `/api/health` returns `503` or timeout | < 15 min (during matchdays) / < 1 hr | 1. SSH to VPS, run `docker ps` & `docker logs --tail 100 bsl-web bsl-postgres bsl-caddy`.<br>2. If bad release: `./deploy/scripts/rollback.sh <prev-tag>`.<br>3. If disk full: inspect `/var/backups/bsl` / `docker system df`.<br>4. Notify active bank coordinators via Telegram `@Xabibullayev_007`. |
| **SEV-2 (Email / Auth / Match Issue)** | Password reset email not arriving; organizer locked out | < 1 hour | 1. Check SMTP provider bounce/suppression logs & `docker logs bsl-web | grep -i Mail`.<br>2. For urgent bank manager lockout: Super Admin can issue a new invite or coordinate reset once SMTP is verified; never share passwords over Telegram! |
| **SEV-1 Security / Data Breach** | Suspected unauthorized account access or DB compromise | Immediate (< 30 min) | 1. Deactivate compromised account in `/admin` (revokes all sessions immediately) or rotate `bsl_app` DB password.<br>2. Preserve `audit_logs` and container logs for forensics.<br>3. If personal data exposed, trigger Uzbekistan Resolution No. 415 **24-hour initial / 72-hour detailed breach notification** checklist with local legal counsel. |
