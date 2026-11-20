# Bank Sports League (BSL)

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
Development seed accounts (`.example` synthetic emails only):
- `SUPER_ADMIN`: `admin@bsl-dev.example` / `BslDemo2026!`
- `ORGANIZER`: `organizer@bsl-dev.example` / `BslDemo2026!`
- `BANK_MANAGER`: `manager.tcb@bsl-dev.example` / `BslDemo2026!`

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
