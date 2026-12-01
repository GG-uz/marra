# MARRA

**ONE LEAGUE. MANY BANKS. ONE CHAMPION.**

Centralized full-stack sports tournament platform for Uzbekistan's banking industry (Pilot sport: Football).

## Quick Start (Local Development)

```bash
npm install
npm run db:migrate
```

### Clean Production Start
Production databases start empty of fictional banks, teams, or tournaments:
```bash
DATABASE_URL="postgresql://..." npm run db:migrate
DATABASE_URL="postgresql://..." ADMIN_EMAIL="admin@bsl.uz" ADMIN_PASSWORD="..." npm run db:bootstrap-admin
npm run build && npm run start
```

### Isolated Development Seed (Local Dev / QA Only)
```bash
npm run db:seed
npm run dev
```
Development seed accounts (`.example` synthetic emails only): see `scripts/seed-dev.ts`
(`admin@marra-dev.example`, `manager.team@marra-dev.example`, ...).

### Isolated Demo + E2E
```bash
npm run demo:reset
DEMO_PORT=3005 npm run demo:start   # in another terminal
npm run test:e2e
```
Demo accounts (password `BslDemo2026!`): `admin@marra-demo.example`,
`organizer@marra-demo.example`, `manager.team@marra-demo.example` (university),
`manager.vostok@marra-demo.example` (demo bank).

## Verification Commands

```bash
npm run typecheck
npm run lint
npm run test
npm run test:coverage
npm run build
npm run test:e2e
```

## Documentation
- [Product Specification](docs/PRODUCT_SPEC.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Skill Execution Plan](docs/SKILL_EXECUTION_PLAN.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [Security Review & Threat Model](docs/SECURITY_REVIEW.md)
- [Test Results](docs/TEST_RESULTS.md)
- [Deployment & Operations Guide](docs/DEPLOYMENT.md)
