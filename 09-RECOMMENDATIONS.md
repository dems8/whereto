# Whereto - Strategic Recommendations & Action Plan

## Overview

Based on comprehensive market research, this document outlines the recommended strategy for building "Whereto" - a unified local services booking platform.

---

## Strategic Vision

**Mission:** Become the single app consumers use to book any local service - from haircuts to car repairs to home cleaning.

**Positioning:** "The everything-local app that treats service providers fairly"

**Differentiation:**
1. Multi-category (not siloed like competitors)
2. No commission on repeat customers
3. Provider-friendly economics
4. Trust-first UX

---

## Phase 1: MVP Launch (Months 1-3)

### Target Market
- **Geography:** 1-2 suburban markets (avoid competing with incumbents in major cities)
- **Vertical:** Beauty/Wellness ONLY (nail salons, hair salons, barbershops, spas)
- **Why:** High frequency, digital-native providers, proven economics

### Feature Set (MVP)
| Feature | Priority | Notes |
|---------|----------|-------|
| Service provider profiles | P0 | Name, photos, services, pricing |
| Real-time availability | P0 | Calendar with bookable slots |
| Online booking | P0 | Instant confirmation |
| Stripe payments | P0 | 2.5% processing fee |
| SMS reminders | P0 | Reduces no-shows by 38% |
| Basic search | P0 | Location + service type |
| Customer reviews | P1 | Verified bookings only |
| Provider mobile app | P1 | Manage bookings on-the-go |

### Business Model (Phase 1)
```
Revenue Sources:
- Payment processing: 2.5% per transaction

Pricing to Providers:
- Platform fee: $0/month (FREE)
- No commission on any bookings

Strategy: Maximize provider acquisition
```

### Go-to-Market Actions
1. **Week 1-2:** Identify target market (suburban area with 50K-200K population)
2. **Week 3-4:** Cold outreach to 200+ beauty/wellness businesses
3. **Week 5-8:** Onboard first 50 providers with white-glove support
4. **Week 9-12:** Soft launch consumer app, invite-only
5. **Week 12+:** Public launch with referral incentives

### Provider Acquisition Script
> "We're launching a free booking platform. No monthly fees, no commission on your customers. You keep 100% of your revenue. We only make money on payment processing (2.5%). Would you like early access?"

### Success Metrics (Phase 1)
| Metric | Target |
|--------|--------|
| Providers onboarded | 100 |
| Monthly bookings | 500 |
| Provider retention (30-day) | 80% |
| Customer NPS | 40+ |
| Payment processing revenue | $500/month |

---

## Phase 2: Growth (Months 4-6)

### Expansion
- **Geography:** Expand to 3-5 additional suburban markets
- **Vertical:** Add wellness (massage, fitness) to beauty

### New Features
| Feature | Priority | Notes |
|---------|----------|-------|
| Subscription tiers | P0 | Free, Pro ($29), Business ($69) |
| Commission on new clients | P0 | 20% on first booking only |
| Calendar sync | P0 | Google, Apple, Outlook |
| Promoted listings | P1 | $1-5 CPC for visibility |
| Loyalty program | P1 | Points for repeat bookings |
| Push notifications | P1 | Appointment reminders, deals |
| Advanced search | P2 | Filters, ratings, price range |

### Business Model (Phase 2)
```
Revenue Sources:
1. Payment processing: 2.5%
2. Subscriptions: $29-69/month
3. New customer commission: 20% (first booking only)
4. Promoted listings: $1-5 CPC

Subscription Tiers:
- Free: Basic booking, 2.5% payment fee
- Pro ($29): Calendar sync, no-show protection, analytics
- Business ($69): Team scheduling, client CRM, priority support
```

### Marketing Channels
| Channel | Budget Allocation | Expected CAC |
|---------|-------------------|--------------|
| Referral program | 40% | $40 |
| Local SEO | 25% | $80 |
| Social media (Instagram) | 20% | $100 |
| Partnerships (local events) | 15% | $60 |

### Success Metrics (Phase 2)
| Metric | Target |
|--------|--------|
| Providers onboarded | 500 |
| Monthly bookings | 5,000 |
| Paid subscriptions | 100 |
| MRR | $5,000 |
| LTV:CAC | 2:1 |

---

## Phase 3: Scale (Months 7-12)

### Expansion
- **Geography:** 10-20 markets
- **Verticals:** Add auto services (car wash, oil change, detailing) and home services (cleaning, handyman)

### New Features
| Feature | Priority | Notes |
|---------|----------|-------|
| AI scheduling assistant | P0 | Natural language booking |
| Multi-vendor marketplace | P0 | Compare services/prices |
| Native mobile apps | P1 | iOS and Android |
| Dynamic pricing | P1 | Surge pricing for high demand |
| Embedded finance | P2 | Merchant cash advances |
| Insurance products | P2 | Service guarantees |
| API/integrations | P2 | POS systems, CRM tools |

### Business Model (Phase 3)
```
Revenue Sources:
1. Payment processing: 2.5%
2. Subscriptions: $29-99/month
3. New customer commission: 20-25%
4. Promoted listings: $2-10 CPC
5. Embedded finance: 5-10% on advances
6. Insurance: 10-20% on premiums
7. Data/analytics premium: $50-100/month add-on

Target Revenue Mix:
- Subscriptions: 40%
- Commissions: 30%
- Payment processing: 15%
- Advertising: 10%
- Other: 5%
```

### Success Metrics (Phase 3)
| Metric | Target |
|--------|--------|
| Providers onboarded | 5,000 |
| Monthly bookings | 50,000 |
| Paid subscriptions | 1,000 |
| ARR | $500,000 |
| LTV:CAC | 3:1+ |

---

## Technology Roadmap

### Phase 1 Stack (MVP)
```
Frontend:
- React 18 + TypeScript
- Tailwind CSS
- PWA (installable, offline-capable)

Backend:
- Node.js + NestJS
- PostgreSQL
- Redis (caching)

Payments:
- Stripe Connect

Hosting:
- Vercel (frontend)
- Railway or Render (backend)
- Supabase or PlanetScale (database)

Estimated Monthly Cost: $50-200
```

### Phase 2 Stack (Growth)
```
Add:
- Algolia (search)
- Twilio (SMS)
- OneSignal (push notifications)
- PostHog (analytics)

Estimated Monthly Cost: $500-1,000
```

### Phase 3 Stack (Scale)
```
Add:
- AWS/GCP migration
- Kubernetes
- Elasticsearch (advanced search)
- Datadog (monitoring)
- Native mobile (React Native or Flutter)

Estimated Monthly Cost: $5,000-20,000
```

---

## Competitive Moat Strategy

### Short-term (6 months)
1. **Provider loyalty** - Be the fairest platform (no commission on repeat customers)
2. **Local density** - Own specific suburban markets completely
3. **UX excellence** - Fastest, simplest booking experience

### Medium-term (1-2 years)
1. **Data advantage** - Matching algorithms, demand prediction
2. **Multi-category lock-in** - One app for all services
3. **Network effects** - More providers = more consumers = more providers

### Long-term (3+ years)
1. **Brand trust** - "Whereto" becomes verb for booking local services
2. **Embedded finance** - Financial services revenue
3. **Platform ecosystem** - Third-party integrations, API marketplace

---

## Risk Mitigation

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| Low provider adoption | Medium | High | Freemium model, white-glove onboarding |
| Incumbent response | Medium | Medium | Focus on underserved markets |
| Consumer acquisition cost | High | Medium | Referral-first, organic SEO |
| No-shows | High | Low | SMS reminders, credit card holds |
| Regulatory changes | Low | High | Compliance-first architecture |
| Cash runway | Medium | High | Lean team, milestone-based spending |

---

## Team Requirements

### Phase 1 (MVP)
| Role | Count | Notes |
|------|-------|-------|
| Founder/CEO | 1 | Product + BD |
| Full-stack developer | 1-2 | Build MVP |
| Designer (contract) | 0.5 | UI/UX |

### Phase 2 (Growth)
| Role | Count | Notes |
|------|-------|-------|
| Founder/CEO | 1 | Strategy |
| CTO/Lead Engineer | 1 | Architecture |
| Full-stack developers | 2-3 | Feature development |
| BD/Sales | 1-2 | Provider acquisition |
| Customer Success | 1 | Provider support |

### Phase 3 (Scale)
| Role | Count | Notes |
|------|-------|-------|
| Executive team | 3-4 | CEO, CTO, COO, CMO |
| Engineering | 8-12 | Platform, mobile, data |
| Sales/BD | 4-6 | Market expansion |
| Operations | 3-5 | Support, trust & safety |
| Marketing | 2-3 | Growth, content |

---

## Funding Strategy

### Bootstrapped Phase (Months 1-6)
- **Target:** $50-100K (personal savings, friends & family)
- **Milestone:** Product-market fit in 2 markets

### Pre-Seed (Month 6-9)
- **Target:** $500K-1M
- **Use:** Team expansion, market expansion to 10 cities
- **Milestone:** 500 providers, $5K MRR

### Seed (Month 12-18)
- **Target:** $3-5M
- **Use:** National expansion, mobile apps, marketing
- **Milestone:** 5,000 providers, $50K MRR, positive unit economics

### Series A (Month 24-30)
- **Target:** $15-25M
- **Use:** Multi-vertical expansion, international
- **Milestone:** $500K MRR, market leadership in 2+ verticals

---

## 90-Day Action Plan

### Month 1
- [ ] Finalize brand name and register domains
- [ ] Set up legal entity (LLC or C-Corp)
- [ ] Design MVP wireframes
- [ ] Begin development sprint 1 (auth, profiles)
- [ ] Identify 3 target suburban markets
- [ ] Start provider outreach list (200+ contacts)

### Month 2
- [ ] Development sprint 2-3 (booking, payments, calendar)
- [ ] Create provider onboarding materials
- [ ] Begin cold outreach to providers
- [ ] Soft launch in alpha with 10 providers
- [ ] Collect feedback, iterate

### Month 3
- [ ] Development sprint 4 (SMS, reviews, polish)
- [ ] Onboard 50 providers
- [ ] Consumer beta launch (invite-only)
- [ ] Set up referral program
- [ ] First 100 bookings through platform
- [ ] Measure key metrics, adjust strategy

---

## Key Success Factors

1. **Provider density matters more than breadth** - Better to have 50 providers in one neighborhood than 500 spread across a city
2. **Trust is everything** - Background checks, verified reviews, insurance
3. **Mobile-first, mobile-only** - 82% of bookings will be mobile
4. **SMS > Email > Push** - For time-sensitive communications
5. **Fair economics attract best providers** - Which attracts best customers

---

## Exit Scenarios

### Acquisition Targets
- **Strategic:** Yelp, Square, Intuit, Amazon
- **PE Roll-up:** Vista Equity, Silver Lake (consolidating booking platforms)
- **Vertical Player:** Mindbody, Booksy (geographic expansion)

### Valuation Benchmarks
- **SaaS booking platforms:** 5-10x ARR
- **Marketplace with network effects:** 10-15x ARR
- **Comparable exits:** Mindbody ($1.9B at 10x), Treatwell (Recruit Holdings)

### Timeline
- **Realistic exit window:** 5-7 years
- **Target outcome:** $100M+ acquisition or IPO path

---

*Document Version: 1.0 | Last Updated: February 2026*
