# Whereto - Executive Summary
## Multi-Service Booking Platform Market Research

**Date:** February 2026
**Research Scope:** Comprehensive market analysis for a unified local services booking platform

---

## The Opportunity

There is a significant gap in the Western market for a **true "super app"** that consolidates local services (haircuts, car repair, car wash, home services) into one platform. While Asia has WeChat, Alipay, Grab, and Gojek, Western consumers must juggle multiple apps for different service categories.

### Market Size Summary

| Segment | 2024 Value | 2030 Projection | CAGR |
|---------|-----------|-----------------|------|
| Global On-Demand Services | $200B | $320B | 5.4% |
| Beauty/Salon Services | $263B | $396B | 7.0% |
| Auto Repair/Maintenance | $915B | $1.09T | 3.0% |
| US Home Services | $780B | $1.42T | 10.5% |
| Super App Market | $95B | $838-918B | 27% |

**Total Addressable Market:** $2+ Trillion across all service categories

---

## Key Research Findings

### 1. Competitive Landscape

**Top Performers:**
- Fresha (4.8/5 rating) - Free platform, commission on new clients only
- Booksy (88% satisfaction) - $29.99/month subscription
- Square Appointments (8.7/10) - Free tier with integrated payments

**Struggling Platforms:**
- Thumbtack (1.8/5) - Pay-per-lead model frustrates providers
- TaskRabbit (1.5/5) - 22.5% commission too high

**Key Insight:** Lead-based and high-commission models create provider churn. Freemium or flat subscription with transparent pricing wins loyalty.

### 2. Consumer Pain Points

| Pain Point | Impact |
|------------|--------|
| Hidden fees | 85% have experienced, 16% abandon |
| Poor UX | 52% abandon bookings |
| No real-time availability | 78% want instant confirmation |
| Trust issues | 78% don't trust service providers (esp. mechanics) |
| Review dependency | 99%+ read reviews before choosing |

### 3. Business Pain Points

| Pain Point | Evidence |
|------------|----------|
| High commissions | 10-35% industry average |
| Garbage leads | Consistent complaint on HomeAdvisor/Angi |
| No-shows | 23-33% rates, $150B annual cost |
| Rising CAC | 222% increase over 8 years |

### 4. What Users Want Most

**Consumers:**
1. Real-time availability (78%)
2. Instant confirmation (80%)
3. Mobile booking (82%)
4. SMS reminders (53% preference)
5. Upfront transparent pricing

**Businesses:**
1. Low/no commissions
2. Online booking capability
3. Automated reminders
4. Payment integration
5. Calendar syncing

---

## Recommended Strategy

### Business Model: Hybrid Freemium

**Phase 1 - Market Entry:**
- Free subscription for businesses
- Revenue from payment processing (2.5%)
- Focus on user acquisition

**Phase 2 - Growth:**
- Tiered subscriptions ($19-99/month)
- 20-25% commission on NEW clients only (not repeat customers)
- Promoted listings

**Phase 3 - Scale:**
- Embedded finance (merchant cash advances)
- Premium analytics
- Insurance products

### Starting Vertical: Beauty/Wellness

**Why Beauty/Wellness First:**
- High booking frequency (weekly-monthly)
- Moderate ticket size ($20-150)
- Digital-native suppliers
- Proven models (Fresha 30x growth during pandemic)
- Fastest-growing wellness economy segment

### Go-to-Market: Suburban-First Strategy

1. **Focus on supply first** - Onboard service providers before consumers
2. **Target underserved suburban markets** (DoorDash playbook)
3. **Offer standalone value** - Business tools before marketplace (Trojan Horse)
4. **Referral programs** - Lowest CAC ($40 B2C), highest ROI (12x)
5. **Launch timing:** March-April or September

---

## Technology Recommendations

### Recommended Stack
```
Frontend: React 18 + TypeScript + Tailwind CSS + PWA
Backend: Node.js/NestJS + PostgreSQL + Redis
Payments: Stripe (primary) + Square (POS)
Search: Algolia or Elasticsearch
Real-time: WebSockets/Socket.io
```

### Implementation Phases

| Phase | Timeline | Focus |
|-------|----------|-------|
| MVP | Months 1-3 | Core booking, payments, basic search |
| Growth | Months 4-6 | Notifications, calendar sync, reviews |
| Scale | Months 7-12 | AI features, loyalty, multi-vendor |

### PWA vs Native: Start with PWA
- 20-250% higher engagement than mobile web
- Lower development cost
- Faster iteration
- Add native apps once product-market fit confirmed

---

## Key Metrics to Track

| Metric | Target |
|--------|--------|
| LTV:CAC Ratio | 3:1 or higher |
| CAC Payback | Under 12 months |
| Monthly Churn | Under 2% |
| Net Revenue Retention | 110-125% |
| No-Show Rate | Under 10% (with reminders) |

---

## Legal Considerations

**Priority Compliance:**
1. **PCI DSS** - Partner with Stripe/PayPal
2. **CCPA/GDPR** - Privacy-first data handling
3. **Labor Classification** - ABC test compliance, let providers set rates
4. **ADA/WCAG 2.2** - Accessibility from day one
5. **Industry Licenses** - Verify provider credentials

**Key Risk:** Section 230 reform (potential sunset by 2026) - establish clear platform liability terms.

---

## Competitive Advantages to Build

1. **No commission on repeat customers** - Differentiates from Booksy, Thumbtack
2. **True multi-category** - Haircuts + car repair + home services in one app
3. **Trust-first UX** - Background checks, verified reviews, upfront pricing
4. **SMS-native communication** - 80% read within 5 minutes
5. **Loyalty program** - 84% say it impacts their return decision

---

## Financial Projections Context

**Comparable Valuations:**
- Mindbody: Acquired at $1.9B (10x revenue)
- Fresha: $640M+ valuation
- Typical SaaS booking platforms: 5-10x revenue multiple

**Funding Landscape (2024):**
- Beauty tech total: $598.5M
- Peak (2021): $3.3B across 388 deals
- Trend: Consolidation via PE acquisitions

---

## Next Steps

1. **Validate demand** in 1-2 suburban test markets
2. **Onboard 50-100 beauty/wellness providers** (supply-first)
3. **Build MVP** with core booking + Stripe payments
4. **Launch referral program** from day one
5. **Measure unit economics** before scaling

---

## Document Index

| # | Document | Description |
|---|----------|-------------|
| 02 | [Competitor Analysis](./02-COMPETITOR-ANALYSIS.md) | Detailed analysis of 10+ competitors |
| 03 | [Market Size & Trends](./03-MARKET-SIZE-TRENDS.md) | Industry data and projections |
| 04 | [User Pain Points](./04-USER-PAIN-POINTS.md) | Consumer and business frustrations |
| 05 | [Technology & Features](./05-TECHNOLOGY-FEATURES.md) | Tech stack and feature requirements |
| 06 | [Business Models](./06-BUSINESS-MODELS.md) | Monetization strategies and unit economics |
| 07 | [Go-to-Market](./07-GO-TO-MARKET.md) | Launch strategy and growth tactics |
| 08 | [Legal & Regulatory](./08-LEGAL-REGULATORY.md) | Compliance requirements |
| 09 | [Strategic Recommendations](./09-RECOMMENDATIONS.md) | Action plan and priorities |

---

*Research compiled February 2026 | Sources: Grand View Research, McKinsey, Deloitte, Statista, IBISWorld, industry publications*
