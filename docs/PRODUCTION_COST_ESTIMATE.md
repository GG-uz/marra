# Bank Sports League (BSL) — Production Cost Estimate (Uzbekistan Pilot)

- **Baseline Release:** MVP v1.0 (`c5b46d3` + Mission 14 infra prep `25371bd`)
- **Target Profile:** Small single-server production pilot (`2 vCPU`, `4 GB RAM`, `40–60 GB SSD/NVMe`, `1 Public IPv4`, Ubuntu 24.04 LTS, Next.js standalone + PostgreSQL 16 + Caddy 2 HTTPS)
- **Reference Exchange Rate:** ~`12,014 UZS / 1 USD` (Central Bank of Uzbekistan reference band ~12,000 UZS/USD; EUR reference ~`13,000 UZS / 1 EUR`)
- **Uzbekistan Standard VAT (НДС):** `12%` (always confirm on final provider invoice whether quoted retail tariffs are VAT-inclusive or VAT-exclusive for B2B contracts)
- **Purchases Made:** **None** (estimate strictly for budgeting and user approval)

---

## 1. Uzbekistan VPS Provider Comparison (`2 vCPU / 4 GB RAM / 40–60 GB SSD / 1 IPv4`)

### Provider A: MyCloud (`mycloud.uz` / billing portal `mcvps.uz`, Tashkent)
MyCloud publishes transparent per-unit daily rates billed in UZS with free TAS-IX / UZ-IX and external internet (up to 100 Mbps), plus Uzcard, Humo (Click/Payme/Uzum), and Uzbekistan B2B bank transfer with accounting documents:

| Resource Unit | Published Unit Rate | 40 GB SSD Config (Daily) | 60 GB SSD Config (Daily) |
| :--- | :--- | ---: | ---: |
| **vCPU (2 cores)** | 1,000 UZS / core / day | 2,000 UZS | 2,000 UZS |
| **RAM (4 GB)** | 1,000 UZS / GB / day | 4,000 UZS | 4,000 UZS |
| **SSD Disk (40 vs 60 GB)** | 50 UZS / GB / day | 2,000 UZS | 3,000 UZS |
| **Public IPv4 (1 address)** | 1,000 UZS / IP / day | 1,000 UZS | 1,000 UZS |
| **Total Daily Rate** | — | **9,000 UZS / day** | **10,000 UZS / day** |
| **30-Day Monthly Total** | — | **270,000 UZS (~$22.47)** | **300,000 UZS (~$24.97)** |
| **365-Day Yearly Total** | — | **3,285,000 UZS (~$273.43)** | **3,650,000 UZS (~$303.81)** |
| **+12% VAT Contingency *(if invoice excludes VAT)*** | +12% | **302,400 UZS/mo \| 3,679,200 UZS/yr** | **336,000 UZS/mo \| 4,088,000 UZS/yr** |

*Reference preset check:* MyCloud's published preset **"Сайт"** (`2 vCPU / 2 GB RAM / 40 GB SSD / 1 IPv4`) costs `7,000 UZS/day` (`210,000 UZS/mo`); adding `+2 GB RAM` (`+2,000 UZS/day`) yields exactly `9,000 UZS/day` (`40 GB SSD`) or `10,000 UZS/day` (`60 GB SSD`).  
*Backup pricing caveat:* MyCloud's native backup/OVA snapshot storage is quoted at `300–1,000 UZS / GB / day` (`9,000–30,000 UZS / GB / month`), which is cost-inefficient for retaining 30 daily archives and remains on the same provider. Off-server encrypted backups should use a dedicated secondary storage provider (see Section 2).

### Provider B: ServerPlus (`serverplus.uz`, Tashkent — Tier III Data Center)
ServerPlus operates out of a Tier III data center in Tashkent offering hourly-billed VPS/VDS with SSD/NVMe drives, native S3-compatible object storage, managed Kubernetes, 1-click snapshots, TAS-IX/UZ-IX peering, and a **100,000 UZS welcome test credit** for new accounts.

- **Published Public Pricing:** Entry VPS/VDS starts from **5,000–5,333 UZS/day** (~150,000–160,000 UZS/mo), with example 2 vCPU / 4 GB RAM configs cited starting around **~7,000+ UZS/day** (~210,000+ UZS/mo).
- **Mandatory Quote Transparency Warning:** Exact itemized prices for `2 vCPU / 4 GB RAM / 40–60 GB NVMe + dedicated IPv4 + snapshots + 12% VAT` are generated dynamically inside ServerPlus's authenticated billing calculator (`serverplus.uz`) and are **not** fully broken down on public landing pages. Do **not** assume the `~7,000 UZS/day` starting figure includes 60 GB NVMe, dedicated IPv4, backups, and VAT.
- **Estimated Tashkent Tier III IaaS Range (for budgeting until verified in portal):** Based on published Uzbekistan sovereign cloud unit benchmarks (e.g., UzCloud VAT-inclusive IaaS rates: `85,000/vCPU + 12,000/GB RAM + 2,000–3,300/GB SSD/NVMe + 50,000/IPv4`), a `2 vCPU / 4 GB RAM / 40–60 GB SSD–NVMe / 1 IPv4` Tier III configuration typically lands between **~250,000 and ~492,000 UZS/month** (~**3,000,000 – 5,904,000 UZS/year**, ~$21–$41/mo), subject to live calculator confirmation on `serverplus.uz`.

### Provider Comparison Matrix

| Criterion | MyCloud (`mycloud.uz`) | ServerPlus (`serverplus.uz`) |
| :--- | :--- | :--- |
| **Location & Network** | Tashkent DC, free TAS-IX / UZ-IX | Tashkent Tier III DC, free TAS-IX / UZ-IX |
| **Pricing Transparency** | **High** — exact public unit pricing (`mcvps.uz`) | **Moderate** — dynamic calculator requires account login |
| **Estimated 2 vCPU / 4 GB / 60 GB / IPv4** | **300,000 UZS/mo** (`3,650,000 UZS/yr`) *(+12% if excl. VAT)* | **~250,000–492,000 UZS/mo** *(must verify exact calculator quote)* |
| **Storage Type** | SSD | SSD / High-IOPS NVMe |
| **Billing Granularity** | Daily (midnight charge) | Hourly + 100,000 UZS test credit |
| **Native S3 Object Storage** | No (uses MCDrive / per-day backup fees) | **Yes** (S3-compatible object storage in Tashkent) |
| **Local Payment & B2B Docs** | Uzcard, Humo, Click, Payme, Uzum, B2B wire | Uzbekistan local billing & B2B invoicing |
| **Recommendation Role** | **Recommended Primary Pilot VPS** (clear budget) | **Strong Runner-Up VPS OR Secondary Uzbekistan S3 Backup Target** |

---

## 2. Non-VPS Production Cost Components

### 2.1 `.uz` Domain Registration & Renewal (`banksportsleague.uz` — availability unverified)
- Accredited `cctld.uz` registrars (e.g., Uztelecom, aHost, Billur Com, PS Cloud, Arsenal-D): **27,000 – 32,000 UZS / year** (~$2.25 – $2.66 / year).
- DNS hosting: **0 UZS** (included by registrar or Cloudflare Free DNS — DNS-only `grey cloud` or proxied).

### 2.2 HTTPS / TLS Certificates
- Let's Encrypt automated via Caddy 2: **0 UZS / year**.

### 2.3 Off-Server Encrypted Backups (30-Day Retention, ~10–50 GB initial pilot footprint)
Under Uzbekistan Law ZRU-547 as amended by Law ZRU-1125 (March 26, 2026) and Cabinet Resolution No. 415 (July 29, 2026), BSL does not store biometric, genetic, or telecom-operator subscriber data, so GPG-encrypted off-server backups may be stored either in a **second Uzbekistan provider** or an **approved Resolution No. 415 jurisdiction** (e.g., Germany):

| Backup Option | Location | Published Rate | Pilot Cost (Monthly) | Pilot Cost (Yearly) |
| :--- | :--- | :--- | ---: | ---: |
| **Option A: Uzbekistan S3 Cold/Standard** *(e.g. UzCloud / ServerPlus S3 — separate provider from VPS)* | Tashkent, UZ | 350–450 UZS/GB/mo (VAT incl.; free TAS-IX) | **~22,500 UZS** *(50 GB)* | **~270,000 UZS (~$22.50)** |
| **Option B: Hetzner Storage Box BX11** *(SFTP/rsync/rclone, 1 TB, unlimited traffic)* | Germany *(Resolution 415 #15)* | €3.20 / mo (excl. EU VAT; 0% export VAT for UZ entity) | **~41,600 UZS (~$3.50)** | **~500,000 UZS (~$42.00)** |
| **Option C: Backblaze B2 S3** *(EU Central region)* | Netherlands *(Resolution 415 #33)* | First 10 GB free; $0.00695/GB/mo beyond | **~0 – 4,000 UZS (<$0.35)** | **~0 – 48,000 UZS (<$4.00)** |

*Recommended for corporate bank optics:* **Option A (secondary Uzbekistan S3 bucket)** keeps 100% of primary + backup data inside Uzbekistan for ~22,500 UZS/mo (~$1.90/mo) and simplifies bank vendor security questionnaires.

### 2.4 Transactional Email Delivery (SMTP — Invitations & Password Resets)
Pilot volume for an Uzbekistan interbank league (10–30 banks, <500 invitations/resets/month) is very low, but high inbox deliverability to corporate `.uz` bank mail servers (strict SPF/DKIM/DMARC filtering) is critical:

| SMTP Provider | Data Region / Resolution 415 Status | Published Pricing | Estimated Monthly Cost | Estimated Yearly Cost |
| :--- | :--- | :--- | ---: | ---: |
| **Amazon SES (`eu-central-1` Frankfurt)** | Germany *(Resolution 415 #15)* | $0.10–$0.16 / 1,000 emails (pay-as-you-go) | **<$0.50 (~6,000 UZS)** | **<$6 (~72,000 UZS)** |
| **Brevo (Free → Starter)** | France / EU *(Resolution 415 #14)* | Free: 300/day (includes Brevo footer); Starter: $9/mo (5,000/mo, no daily cap) | **$0 – $9 (~0–108,000 UZS)** | **$0 – $108 (~0–1,297,500 UZS)** |
| **Postmark Basic** | USA *(requires verifying EU-U.S. DPF cert)* | Free: 100/mo; Basic: $15/mo (10,000 emails/mo, top transactional deliverability) | **$15 (~180,200 UZS)** | **$180 (~2,162,500 UZS)** |
| **Resend** | USA/EU *(verify DPF/EU region)* | Free: 3,000/mo (100/day); Pro: $20/mo | **$0 – $20** | **$0 – $240** |

*Recommended for BSL pilot:* **Amazon SES (`eu-central-1` Frankfurt)** for lowest cost (<$1/mo) and clean EU (Germany) Resolution 415 alignment — OR **Brevo Starter ($9/mo, France/EU)** if you prefer turnkey web bounce/deliverability dashboards without AWS SES production-access setup.

### 2.5 Uptime Monitoring & Alerting
- External HTTP health check polling `https://banksportsleague.uz/api/health` every 5 minutes (UptimeRobot Free or Better Stack Free): **0 UZS / year**.

---

## 3. Total Budget Scenarios (Monthly & 12-Month Projection)

All totals include a **12% VAT contingency line** on Uzbekistan VPS fees so budgeting is conservative until the final invoice confirms VAT inclusion.

| Budget Component | Scenario 1: Lean Pilot *(MyCloud 40 GB + UZ S3 + AWS SES EU)* | Scenario 2: Recommended Standard Pilot *(MyCloud 60 GB + UZ S3 + Brevo Starter EU)* | Scenario 3: Tier III Growth Reserve *(ServerPlus Quote Ceiling + UZ S3 + Postmark Basic)* |
| :--- | ---: | ---: | ---: |
| **VPS Compute (2 vCPU / 4 GB / IPv4)** | 270,000 UZS/mo *(40 GB SSD)* | 300,000 UZS/mo *(60 GB SSD)* | ~450,000 UZS/mo *(est. NVMe ceiling)* |
| **Off-Server Encrypted Backups (50 GB UZ S3)** | 22,500 UZS/mo | 22,500 UZS/mo | 22,500 UZS/mo |
| **Transactional SMTP** | 6,000 UZS/mo *(~$0.50 SES EU)* | 108,100 UZS/mo *($9 Brevo EU)* | 180,200 UZS/mo *($15 Postmark)* |
| **Domain `.uz` (amortized monthly)** | 2,700 UZS/mo *(32k/yr)* | 2,700 UZS/mo *(32k/yr)* | 2,700 UZS/mo *(32k/yr)* |
| **TLS Certs & Uptime Monitor** | 0 UZS | 0 UZS | 0 UZS |
| **Monthly Subtotal (Base)** | **301,200 UZS (~$25.07/mo)** | **433,300 UZS (~$36.07/mo)** | **~655,400 UZS (~$54.55/mo)** |
| **+12% VAT Buffer on VPS *(if excl. VAT)*** | +32,400 UZS/mo | +36,000 UZS/mo | +54,000 UZS/mo |
| **Conservative Monthly Total** | **333,600 UZS (~$27.77/mo)** | **469,300 UZS (~$39.06/mo)** | **~709,400 UZS (~$59.05/mo)** |
| **12-Month Annual Total (Base — 365 days)** | **3,661,400 UZS (~$304.76/yr)** | **5,249,200 UZS (~$436.92/yr)** | **~7,930,800 UZS (~$660.13/yr)** |
| **12-Month Annual Total (Conservative +VAT)** | **4,055,600 UZS (~$337.57/yr)** | **5,687,200 UZS (~$473.38/yr)** | **~8,578,800 UZS (~$714.07/yr)** |

> **Cost Takeaway:** Running Bank Sports League securely on dedicated Uzbekistan infrastructure with off-server encrypted backups, HTTPS, and verified transactional email costs **~$28–$39/month (~$338–$473/year)** conservatively — well within a lean early-stage corporate sports pilot budget.
