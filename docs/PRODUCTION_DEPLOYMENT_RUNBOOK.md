# Bank Sports League (BSL) — Production Deployment Runbook (Uzbekistan Single-Server Pilot)

- **Target Environment:** Single Ubuntu 24.04 LTS VPS in Tashkent (`2 vCPU`, `4 GB RAM`, `60 GB SSD`, `1 Public IPv4`)
- **Stack:** Docker Compose (`deploy/docker-compose.prod.yml`), PostgreSQL 16 (`postgres:16-alpine`), Next.js 16 Standalone (`Dockerfile` non-root UID `1001`), Caddy 2 (`caddy:2-alpine` automatic Let's Encrypt HTTPS)
- **Pinned Baseline Commit:** `25371bd` (MVP v1.0 `c5b46d3` + Mission 14 deployment stack)

> **CRITICAL RULE:** Never run `scripts/seed-dev.ts` or `scripts/seed-demo.ts` on production. Never commit `deploy/.env.prod` or real passwords to Git.

---

## Step 1 — Provision & Harden the Ubuntu 24.04 LTS VPS

Log in via SSH as initial root/admin user, create a dedicated non-root `deploy` operator, and harden the host before installing application code:

```bash
# 1. System updates & essential operational packages
apt-get update && apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg ufw fail2ban unattended-upgrades \
  postgresql-client-16 rclone git

# 2. Create non-root ops user with SSH key
adduser --disabled-password --gecos "BSL Deploy" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys

# 3. Hardened SSH daemon (/etc/ssh/sshd_config.d/99-bsl-hardening.conf)
cat <<'EOF' >/etc/ssh/sshd_config.d/99-bsl-hardening.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
EOF
sshd -t && systemctl reload ssh

# 4. Firewall (strictly allow SSH, HTTP for ACME redirect, HTTPS/HTTP3)
ufw default deny incoming
ufw default allow outgoing
ufw limit 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
ufw status verbose

# 5. Enable automatic security updates & SSH brute-force protection
dpkg-reconfigure -f noninteractive unattended-upgrades
systemctl enable --now fail2ban

# 6. Set host timezone to Asia/Tashkent
timedatectl set-timezone Asia/Tashkent
```

---

## Step 2 — Install Docker Engine & Prepare Persistent Directories

```bash
# Install official Docker Engine + Compose v2 plugin
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy

# Create persistent host storage directories
# UID/GID 1001 matches non-root `nextjs:nodejs` user inside Dockerfile runner stage
mkdir -p /opt/bsl /var/lib/bsl/uploads/banks /var/backups/bsl
chown -R deploy:deploy /opt/bsl
chown -R 1001:1001 /var/lib/bsl/uploads
chmod 750 /var/lib/bsl/uploads /var/lib/bsl/uploads/banks
chmod 700 /var/backups/bsl
```

---

## Step 3 — Checkout Frozen Release & Configure Secrets (`deploy/.env.prod`)

Switch to the `deploy` user:

```bash
su - deploy
git clone <YOUR_PRIVATE_REPO_URL> /opt/bsl
cd /opt/bsl
git checkout <VERIFIED_RELEASE_TAG_OR_SHA>

cp deploy/.env.prod.example deploy/.env.prod
chmod 600 deploy/.env.prod
```

Generate independent 32-byte random secrets for every credential (`openssl rand -hex 32`) and populate `deploy/.env.prod`:
- `BSL_IMAGE_TAG=mvp-v1.0.0`
- `BSL_DOMAIN=banksportsleague.uz` *(or your confirmed domain)*
- `ACME_EMAIL=<ops-alert-email>`
- `APP_URL=https://banksportsleague.uz`
- `POSTGRES_PASSWORD=<unique-32-byte-secret>`
- `DATABASE_URL=postgresql://bsl_app:<unique-app-secret>@postgres:5432/bsl_production`
- `MIGRATION_DATABASE_URL=postgresql://bsl_migrator:<unique-migrator-secret>@postgres:5432/bsl_production`
- `BACKUP_DATABASE_URL=postgresql://bsl_backup_reader:<unique-backup-secret>@127.0.0.1:5432/bsl_production`
- `BSL_AUTO_MIGRATE=false`
- `SESSION_SECRET=<unique-32-byte-secret>`
- `MAIL_TRANSPORT=smtp` + verified `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `GPG_RECIPIENT=<imported-ops-public-gpg-key-id>`
- `OFFSITE_RCLONE_REMOTE=<configured-rclone-remote>`

Verify syntax without leaking secrets:
```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod --profile ops config --quiet
```

---

## Step 4 — Start PostgreSQL 16 & Provision Least-Privilege Roles (ONE-TIME)

```bash
cd /opt/bsl

# 1. Build tagged production web & ops images locally on VPS
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod --profile ops build

# 2. Start PostgreSQL only and wait until healthy
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod up -d postgres
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod ps postgres

# 3. Provision least-privilege roles (pass exact passwords matching deploy/.env.prod)
#    Use read -s so passwords never appear in bash history!
read -s -p "bsl_migrator password: " MIG_PW; echo
read -s -p "bsl_app password: " APP_PW; echo
read -s -p "bsl_backup_reader password: " BKP_PW; echo

docker exec -i bsl-postgres psql -U postgres -d bsl_production -v ON_ERROR_STOP=1 \
  -v bsl_migrator_password="'${MIG_PW}'" \
  -v bsl_app_password="'${APP_PW}'" \
  -v bsl_backup_password="'${BKP_PW}'" \
  -f /opt/bsl/init-roles.sql

unset MIG_PW APP_PW BKP_PW
```

**Mandatory verification output:** Confirm `bsl_app` and `bsl_app_runtime` show `rolsuper = f`, `rolbypassrls = f`, `rolcreatedb = f`, `rolcreaterole = f`.

---

## Step 5 — Run Migrations (`0001`–`0005`) & Bootstrap Initial Super Admin

```bash
cd /opt/bsl

# 1. Apply SQL migrations via dedicated `ops` container using MIGRATION_DATABASE_URL (`bsl_migrator`)
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod \
  --profile ops run --rm ops npm run db:migrate

# 2. Bootstrap the ONE initial SUPER_ADMIN account (never use demo credentials!)
read -p "Initial SUPER_ADMIN email: " INIT_ADMIN_EMAIL
read -p "Initial SUPER_ADMIN full name: " INIT_ADMIN_NAME
read -s -p "Initial SUPER_ADMIN password (12+ chars): " INIT_ADMIN_PASS; echo

docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod \
  --profile ops run --rm \
  -e ADMIN_EMAIL="${INIT_ADMIN_EMAIL}" \
  -e ADMIN_NAME="${INIT_ADMIN_NAME}" \
  -e ADMIN_PASSWORD="${INIT_ADMIN_PASS}" \
  ops npm run db:bootstrap-admin

unset INIT_ADMIN_EMAIL INIT_ADMIN_NAME INIT_ADMIN_PASS
```

---

## Step 6 — Start `web` + `caddy` & Verify Public HTTPS Cutover

Ensure DNS `A` records (`@` and `www`) point to the VPS public IPv4 before starting Caddy so Let's Encrypt ACME HTTP-01 succeeds on the first try:

```bash
cd /opt/bsl
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod up -d web caddy
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod ps
```

Verify live endpoints from an external machine:
```bash
# 1. Liveness + DB probe
curl -fsS https://banksportsleague.uz/api/health
# Expected: {"status":"ok","db":"ok","timestamp":"..."}

# 2. Security headers & HSTS
curl -fsSI https://banksportsleague.uz/ | grep -iE 'strict-transport-security|content-security-policy|x-frame-options|x-content-type-options|referrer-policy'

# 3. Verify www -> apex 308 redirect
curl -fsSI https://www.banksportsleague.uz/ | grep -iE '^HTTP|^location:'

# 4. Verify PostgreSQL is NOT exposed externally (must time out / refuse)
nc -zv -w 3 <VPS_PUBLIC_IP> 5432
```

Browser smoke checks:
1. Open `https://banksportsleague.uz/`, `/tournaments`, `/rankings`, `/banks` — switch `RU` ↔ `UZ` (`Ö, Ğ, Ş, Ç` render cleanly, 0 console/CSP errors).
2. Log in at `/login` as bootstrapped `SUPER_ADMIN` — inspect DevTools cookie flags (`HttpOnly`, `Secure`, `SameSite=Lax`).
3. Issue a real invitation from `/admin` to a controlled corporate inbox — verify SPF/DKIM/DMARC pass and link begins with `https://banksportsleague.uz/invite/...`.
4. Test `/forgot-password` delivery, upload a test PNG bank logo (then clean up test records).

---

## Step 7 — Configure Automated Encrypted Backups & Mandatory Live Restore Verification

1. Import the operations team's **public** GPG key onto the VPS (keep the private decryption key strictly offline in the organization's password manager / HSM — **never** on the VPS!):
   ```bash
   gpg --import /tmp/bsl-ops-public.asc && rm -f /tmp/bsl-ops-public.asc
   gpg --list-keys
   ```
2. Configure `rclone config` (as `root`) to point `bsl-offsite:` at the secondary Uzbekistan S3 bucket (or Resolution-415-approved Storage Box).
3. Install a daily backup job at `03:15 Asia/Tashkent` (`/etc/cron.d/bsl-backup`):
   ```cron
   SHELL=/bin/bash
   PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
   15 3 * * * root set -a; source /opt/bsl/deploy/.env.prod; set +a; /opt/bsl/deploy/scripts/backup-postgres.sh && /opt/bsl/deploy/scripts/offsite-sync.sh >> /var/log/bsl-backup.log 2>&1
   ```
4. **Mandatory First Restore Drill (before opening user traffic):**
   Run one manual unencrypted verification dump (or decrypt a `.gpg` archive on an authorized staging/ops check) and execute `restore-verify.sh`:
   ```bash
   set -a; source /opt/bsl/deploy/.env.prod; set +a
   ADMIN_DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:5432/postgres" \
     /opt/bsl/deploy/scripts/restore-verify.sh /var/backups/bsl/<dump-file>.dump
   ```
   Confirm exit code `0` and non-zero `migrations_applied` (`5`), `roles_count`, and `audit_logs_count`.

---

## Step 8 — Zero-Guesswork Upgrades & Rollback Procedure

### Standard Release Upgrade (Zero Data Loss)
1. **Take a pre-release snapshot FIRST:**
   ```bash
   sudo bash -c 'set -a; source /opt/bsl/deploy/.env.prod; set +a; /opt/bsl/deploy/scripts/backup-postgres.sh && /opt/bsl/deploy/scripts/offsite-sync.sh'
   ```
2. Pull new verified Git release tag (`e.g. mvp-v1.0.1`) and build with a **new `BSL_IMAGE_TAG`** (never overwrite the working prior tag!):
   ```bash
   cd /opt/bsl
   git fetch --tags && git checkout mvp-v1.0.1
   BSL_IMAGE_TAG=mvp-v1.0.1 docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod --profile ops build
   ```
3. Run new SQL migrations (if any):
   ```bash
   BSL_IMAGE_TAG=mvp-v1.0.1 docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod --profile ops run --rm ops npm run db:migrate
   ```
4. Update `BSL_IMAGE_TAG=mvp-v1.0.1` in `deploy/.env.prod` and recreate `web`:
   ```bash
   docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod up -d --no-build web
   curl -fsS https://banksportsleague.uz/api/health
   ```

### Emergency Application Rollback (< 30 seconds)
If a new release misbehaves (and no destructive schema migration occurred):
```bash
cd /opt/bsl
./deploy/scripts/rollback.sh mvp-v1.0.0
```
If an incompatible database migration occurred:
1. Stop `web`: `docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod stop web`
2. Decrypt and restore the pre-release `.dump.gpg` snapshot into `bsl_production` (and uploads archive if needed).
3. Run `./deploy/scripts/rollback.sh mvp-v1.0.0` and verify `GET /api/health` + smoke test.

---

## Step 9 — Logging & Monitoring Operations

- **Container Logs:** Docker `json-file` driver capped at `10 MB × 5 files` per container (`postgres`, `web`, `caddy`), preventing disk exhaustion. Inspect live errors via:
  ```bash
  docker logs --tail 100 bsl-web
  docker logs --tail 100 bsl-caddy
  docker logs --tail 100 bsl-postgres
  ```
- **External Uptime Monitor:** Poll `https://banksportsleague.uz/api/health` every 5 minutes with Telegram/email alerts on non-200 or TLS expiry < 14 days.
- **Disk & Memory Alerts:** Schedule weekly check (`df -h / /var/lib/bsl /var/backups/bsl` and `docker stats --no-stream`) — alert when disk usage exceeds 75% or `bsl-postgres` / `bsl-web` memory exceeds 80% of container limit.
