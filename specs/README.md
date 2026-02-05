# Whereto - Technical Specifications

Implementation-ready specs for the Whereto multi-service booking platform.

## Spec Index

| # | Spec | Description | Size | Key Contents |
|---|------|-------------|------|--------------|
| 00 | [Project Setup](./00-PROJECT-SETUP.md) | Foundation | 99 KB | Turborepo monorepo, tech stack, CI/CD, testing |
| 01 | [Auth](./01-AUTH.md) | Authentication | 80 KB | JWT, refresh tokens, consumer/provider registration |
| 02 | [Provider](./02-PROVIDER.md) | Provider Domain | 74 KB | Business profiles, services, staff, availability |
| 03 | [Booking](./03-BOOKING.md) | Booking Domain | 59 KB | Booking flow, state machine, double-booking prevention |
| 04 | [Payments](./04-PAYMENTS.md) | Payment Domain | 76 KB | Stripe Connect, fees, commissions, refunds |
| 05 | [Search](./05-SEARCH.md) | Search Domain | 75 KB | PostGIS, geospatial, ranking algorithm, filters |
| 06 | [Notifications](./06-NOTIFICATIONS.md) | Notifications | 97 KB | Twilio SMS, Resend email, Web Push, BullMQ |
| 07 | [Reviews](./07-REVIEWS.md) | Reviews Domain | 58 KB | Ratings, moderation, Bayesian average |

**Total: ~618 KB of implementation-ready specifications**

---

## What Each Spec Contains

Every spec follows a consistent structure:

1. **Database Schema** - Prisma models with indexes and relations
2. **API Endpoints** - REST endpoints with request/response types, validation, auth
3. **Frontend Components** - React component hierarchy and props
4. **Business Logic** - Algorithms, state machines, calculation formulas
5. **Acceptance Criteria** - Testable requirements (Gherkin format where applicable)
6. **Code Snippets** - Ready-to-use TypeScript implementations

---

## Suggested Implementation Order

### Phase 1: Foundation (Week 1-2)
1. `00-PROJECT-SETUP.md` - Set up monorepo, database, CI/CD
2. `01-AUTH.md` - User registration and login

### Phase 2: Core MVP (Week 3-5)
3. `02-PROVIDER.md` - Provider onboarding and profiles
4. `03-BOOKING.md` - Booking flow and availability
5. `04-PAYMENTS.md` - Stripe Connect integration

### Phase 3: Discovery & Trust (Week 6-7)
6. `05-SEARCH.md` - Search with location and filters
7. `07-REVIEWS.md` - Rating and review system

### Phase 4: Engagement (Week 8)
8. `06-NOTIFICATIONS.md` - SMS reminders, email, push

---

## Tech Stack Summary

| Layer | Technology |
|-------|------------|
| Frontend | React 18, TypeScript 5.4, Vite 5.1, Tailwind CSS 3.4, TanStack Query 5 |
| Backend | NestJS 10.3, Prisma 5.10, PostgreSQL + PostGIS, Redis |
| Payments | Stripe Connect (Express accounts) |
| Notifications | Twilio (SMS), Resend (Email), Web Push API |
| Search | PostGIS for geo, Algolia optional |
| Hosting | Vercel (frontend), Railway/Render (backend) |

---

## Dependencies Between Specs

```
00-PROJECT-SETUP (foundation for all)
       │
       ├── 01-AUTH (required by all others)
       │      │
       │      ├── 02-PROVIDER ─────┐
       │      │                    │
       │      │                    ▼
       │      │              03-BOOKING ◄── 04-PAYMENTS
       │      │                    │
       │      │                    ▼
       │      └────────────► 07-REVIEWS
       │
       ├── 05-SEARCH (depends on 02-PROVIDER)
       │
       └── 06-NOTIFICATIONS (depends on 03-BOOKING)
```

---

## Quick Start

1. Read `00-PROJECT-SETUP.md` and set up the monorepo
2. Implement auth from `01-AUTH.md`
3. Pick a domain spec and implement it
4. Each spec is self-contained - you can work on multiple domains in parallel

---

## Working with These Specs

### For Solo Developers
- Follow the implementation order above
- Each spec has ~1-2 weeks of work
- MVP (specs 00-04) achievable in ~5 weeks

### For Teams
- Assign domains to different developers
- After 00-PROJECT-SETUP and 01-AUTH are done, specs 02-07 can be parallelized
- Use the dependency diagram to avoid blockers

### For AI-Assisted Development
- Each spec is designed to be fed to an AI coding assistant
- Acceptance criteria can be used as test cases
- Code snippets are ready to use or adapt

---

*Generated: February 2026*
