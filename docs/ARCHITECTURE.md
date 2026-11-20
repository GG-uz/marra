# Bank Sports League (BSL) — System Architecture

## 1. High-Level Architecture
Bank Sports League is built as a single-repository full-stack **Next.js 16 (App Router)** TypeScript application optimized for low initial operating cost ($100–200 MVP budget), strong server-side security boundaries, fast mobile rendering, and portability between Supabase Cloud and Uzbekistan-hosted PostgreSQL servers.

```text
Browser / Mobile Client (RU / UZ-Latn)
   │
   ├── RSC Pages (Public & Role-Gated Dashboards)
   │     ├── / , /banks , /banks/[slug] , /tournaments , /tournaments/[id]
   │     ├── /matches/[id] , /rankings , /login , /register
   │     └── /dashboard , /dashboard/teams , /dashboard/applications , /organizer , /admin
   │
   └── Route Handlers (/api/v1/*)
         ├── Input Validation (Zod)
         ├── Rate Limiter (Auth & Mutation Endpoints)
         ├── CSRF Origin Check + HTTP-Only Session Auth (scrypt + DB sessions)
         ├── Server-Side RBAC & Bank Tenant Isolation Guard
         ├── Domain Engines (Pure TypeScript, Unit-Tested)
         │     ├── Tournament Engine (Group Standings, Tie-Breakers, Knockout Progression)
         │     └── Bank Ranking Engine (Season Points, Policy Snapshot, Idempotent Awards)
         └── Persistence Layer (PostgreSQL Adapter)
               ├── Production: pg.Pool (DATABASE_URL -> PostgreSQL / Supabase / UZ VPS)
               └── Local Dev / Test: @electric-sql/pglite (.data/bsl-pg)
```

## 2. Directory Structure

```text
D:\AI\Bank Sports League\
├── docs/                           # Required project specifications, plans, and audits
├── supabase/
│   └── migrations/
│       ├── 0001_initial_schema.sql # Normalized 19-entity PostgreSQL DDL + indexes
│       └── 0002_rls_policies.sql   # Row-Level Security policies for multi-tenant isolation
├── src/
│   ├── app/                        # Next.js App Router pages & REST API route handlers
│   │   ├── api/                    # Versioned server-only JSON APIs
│   │   ├── banks/                  # Public bank directory & /banks/[slug]
│   │   ├── tournaments/            # Public tournaments & /tournaments/[id]
│   │   ├── matches/[id]/           # Public match center & events
│   │   ├── rankings/               # Season bank rankings & methodology
│   │   ├── login/ & register/      # Authentication & bank representative onboarding
│   │   ├── dashboard/              # BANK_MANAGER portal (/teams, /applications)
│   │   ├── organizer/              # ORGANIZER tournament operations workspace
│   │   └── admin/                  # SUPER_ADMIN governance, verification & audit logs
│   ├── components/
│   │   ├── ui/                     # shadcn/ui-aligned primitives (Button, Badge, Input, Table, etc.)
│   │   ├── layout/                 # Navigation, Locale switcher, Footer, Dashboard shells
│   │   └── league/                 # Standings table, Knockout bracket, Match card, Scoreboard
│   ├── i18n/                       # Russian (ru) & Uzbek Latin (uz) dictionaries + locale helpers
│   ├── lib/
│   │   ├── db/                     # PostgreSQL adapter (pg + PGlite), migration runner, queries
│   │   ├── auth/                   # scrypt password hashing, session cookies, RBAC guards
│   │   ├── security/               # Rate limiter, CSRF checks, file upload validation, audit logger
│   │   ├── domain/                 # Pure Tournament Engine & Bank Ranking Engine
│   │   ├── validation/             # Zod schemas shared across APIs
│   │   └── format.ts               # Asia/Tashkent datetime formatting & tabular number helpers
│   └── types/                      # Strict TypeScript domain models
├── scripts/
│   ├── migrate.ts                  # Idempotent SQL migration runner
│   └── seed-dev.ts                 # STRICTLY ISOLATED development-only demo seed
└── tests/
    ├── unit/                       # Vitest unit tests (Tournament Engine, Ranking Engine, Validation)
    ├── integration/                # Vitest PostgreSQL integration & security RBAC tests
    └── e2e/                        # Playwright end-to-end & responsive mobile/desktop tests
```

## 3. Key Architectural Decisions
1. **PostgreSQL Parity (`pg` + `PGlite`):** Both production and local development execute the exact same PostgreSQL SQL migrations (`0001_initial_schema.sql`), parameterized `$1, $2` queries, UUID keys, `CHECK` constraints, unique indexes, and explicit SQL transactions (`BEGIN ... COMMIT`). Switching from local dev to Supabase or an Uzbekistan-hosted PostgreSQL instance requires only setting `DATABASE_URL`.
2. **Pure Domain Engines:** Football standings computation, tie-breaker detection (flagging ambiguous ties for explicit organizer resolution rather than guessing), knockout bracket advancement, and bank ranking award allocation are implemented as deterministic, pure TypeScript functions tested exhaustively with Vitest, then persisted inside database transactions.
3. **Server-Side Authorization & Auditability:** Every mutating API route checks session authentication, validates role permissions (`SUPER_ADMIN`, `ORGANIZER`, `BANK_MANAGER`), enforces bank-level ownership (`bank_id === session.user.bankId`), validates input via Zod, executes changes atomically, and writes a structured entry into `audit_logs`.
4. **Performance (Vercel React Best Practices):**
   - Server Components fetch independent queries in parallel (`Promise.all`).
   - Zero unnecessary client bundle bloat: interactive panels are isolated leaf `"use client"` components.
   - All foreign keys and filter predicates are indexed in PostgreSQL.
5. **Uzbekistan Compliance Readiness:** Zero PII beyond operational representative contact details (`full_name`, work `email`, work `phone`) and player jersey/sport metadata (`full_name`, `position`, `jersey_number`). No passport numbers, PINFL, or banking credentials are stored. Self-hosted PostgreSQL compatibility ensures Uzbekistan data localization compliance before onboarding real bank employees.
