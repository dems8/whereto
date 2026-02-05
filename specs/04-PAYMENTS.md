# Whereto - Payments Technical Specification

> **Version:** 1.0
> **Date:** February 4, 2026
> **Status:** Implementation-Ready
> **Domain:** Payments & Stripe Connect Integration

---

## Table of Contents

1. [Overview](#1-overview)
2. [Database Schema](#2-database-schema)
3. [Stripe Connect Setup](#3-stripe-connect-setup)
4. [API Endpoints](#4-api-endpoints)
5. [Payment Flow](#5-payment-flow)
6. [Fee Structure](#6-fee-structure)
7. [Stripe Webhooks](#7-stripe-webhooks)
8. [Frontend Components](#8-frontend-components)
9. [Refund Logic](#9-refund-logic)
10. [Security](#10-security)
11. [Acceptance Criteria](#11-acceptance-criteria)

---

## 1. Overview

### Business Context

Whereto uses Stripe Connect to facilitate payments between consumers and service providers. The platform acts as the facilitator, collecting payments from consumers and distributing funds to providers after deducting applicable fees.

### Revenue Model

| Fee Type | Rate | When Applied |
|----------|------|--------------|
| Payment Processing | 2.5% | All transactions |
| New Customer Commission | 20% | First booking only (consumer new to that provider) |

### Key Principles

- **Provider-first**: Keep fees low and transparent to attract quality providers
- **Trust**: Hold funds until service completion when needed
- **Compliance**: PCI DSS handled by Stripe; we never touch raw card data
- **Reliability**: Idempotent operations with comprehensive webhook handling

---

## 2. Database Schema

### Prisma Schema

```prisma
// ============================================
// ENUMS
// ============================================

enum PaymentStatus {
  PENDING           // PaymentIntent created, awaiting confirmation
  PROCESSING        // Payment being processed by Stripe
  SUCCEEDED         // Payment successful
  FAILED            // Payment failed
  CANCELED          // Payment canceled by user or system
  REFUNDED          // Fully refunded
  PARTIALLY_REFUNDED // Partially refunded
}

enum PayoutStatus {
  PENDING           // Scheduled for payout
  IN_TRANSIT        // Funds on the way
  PAID              // Successfully paid out
  FAILED            // Payout failed
  CANCELED          // Payout canceled
}

enum StripeAccountStatus {
  ONBOARDING        // Provider started but not completed onboarding
  PENDING_VERIFICATION // Submitted, awaiting Stripe verification
  ACTIVE            // Fully verified, can receive payouts
  RESTRICTED        // Account restricted (verification issues)
  DISABLED          // Account disabled
}

enum RefundStatus {
  PENDING           // Refund initiated
  SUCCEEDED         // Refund completed
  FAILED            // Refund failed
  CANCELED          // Refund canceled
}

enum RefundReason {
  CUSTOMER_REQUEST  // Customer requested cancellation
  SERVICE_NOT_RENDERED // Provider didn't show/complete service
  QUALITY_ISSUE     // Service quality complaint
  DUPLICATE_CHARGE  // Accidental double charge
  OTHER             // Other reason (requires notes)
}

enum CommissionType {
  NEW_CUSTOMER      // 20% commission on new customer
  PROCESSING_FEE    // 2.5% payment processing fee
}

// ============================================
// MODELS
// ============================================

model StripeAccount {
  id                    String              @id @default(cuid())
  providerId            String              @unique
  provider              Provider            @relation(fields: [providerId], references: [id])

  // Stripe Account Details
  stripeAccountId       String              @unique  // acct_xxx
  status                StripeAccountStatus @default(ONBOARDING)

  // Account Capabilities
  chargesEnabled        Boolean             @default(false)
  payoutsEnabled        Boolean             @default(false)
  detailsSubmitted      Boolean             @default(false)

  // Verification
  currentlyDue          String[]            @default([])  // Required verification fields
  eventuallyDue         String[]            @default([])
  pastDue               String[]            @default([])
  disabledReason        String?

  // Payout Configuration
  payoutScheduleInterval String             @default("daily")  // daily, weekly, monthly
  payoutScheduleDelay   Int                 @default(2)        // Days delay (min 2)
  payoutScheduleAnchor  Int?                                   // Day of week/month

  // Business Details (synced from Stripe)
  businessType          String?             // individual, company
  businessName          String?
  country               String              @default("US")
  defaultCurrency       String              @default("usd")

  // Timestamps
  onboardingStartedAt   DateTime?
  onboardingCompletedAt DateTime?
  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  // Relations
  payments              Payment[]
  payouts               Payout[]

  @@index([status])
  @@index([stripeAccountId])
}

model Payment {
  id                    String          @id @default(cuid())

  // References
  bookingId             String          @unique
  booking               Booking         @relation(fields: [bookingId], references: [id])
  consumerId            String
  consumer              User            @relation("ConsumerPayments", fields: [consumerId], references: [id])
  providerId            String
  provider              Provider        @relation(fields: [providerId], references: [id])
  stripeAccountId       String
  stripeAccount         StripeAccount   @relation(fields: [stripeAccountId], references: [id])

  // Stripe References
  stripePaymentIntentId String          @unique  // pi_xxx
  stripeChargeId        String?                  // ch_xxx (after successful charge)
  stripeTransferId      String?                  // tr_xxx (after transfer to provider)

  // Amounts (all in cents)
  amount                Int                      // Total amount charged to customer
  currency              String          @default("usd")

  // Fee Breakdown
  platformFeeAmount     Int                      // Total platform fee (processing + commission)
  processingFeeAmount   Int                      // 2.5% processing fee
  commissionAmount      Int                      // 20% new customer commission (0 if repeat)
  providerAmount        Int                      // Amount provider receives

  // Stripe Fees (passed through)
  stripeFeeAmount       Int             @default(0)  // Stripe's processing fee

  // Status
  status                PaymentStatus   @default(PENDING)
  failureCode           String?
  failureMessage        String?

  // Customer Tracking
  isNewCustomer         Boolean         @default(false)  // First booking with this provider

  // Idempotency
  idempotencyKey        String          @unique

  // Metadata
  metadata              Json?

  // Timestamps
  createdAt             DateTime        @default(now())
  updatedAt             DateTime        @updatedAt
  succeededAt           DateTime?
  failedAt              DateTime?

  // Relations
  refunds               Refund[]
  commissions           Commission[]

  @@index([consumerId])
  @@index([providerId])
  @@index([status])
  @@index([stripePaymentIntentId])
  @@index([createdAt])
}

model Payout {
  id                    String          @id @default(cuid())

  // References
  stripeAccountId       String
  stripeAccount         StripeAccount   @relation(fields: [stripeAccountId], references: [id])
  providerId            String
  provider              Provider        @relation(fields: [providerId], references: [id])

  // Stripe References
  stripePayoutId        String          @unique  // po_xxx

  // Amounts
  amount                Int                      // Amount in cents
  currency              String          @default("usd")

  // Status
  status                PayoutStatus    @default(PENDING)
  failureCode           String?
  failureMessage        String?

  // Destination
  destination           String?                  // Last 4 of bank account
  bankName              String?

  // Timing
  arrivalDate           DateTime?
  initiatedAt           DateTime?

  // Metadata
  description           String?
  statementDescriptor   String?

  // Timestamps
  createdAt             DateTime        @default(now())
  updatedAt             DateTime        @updatedAt

  @@index([stripeAccountId])
  @@index([providerId])
  @@index([status])
  @@index([createdAt])
}

model Commission {
  id                    String          @id @default(cuid())

  // References
  paymentId             String
  payment               Payment         @relation(fields: [paymentId], references: [id])
  providerId            String
  provider              Provider        @relation(fields: [providerId], references: [id])

  // Commission Details
  type                  CommissionType
  rate                  Decimal         @db.Decimal(5, 4)  // 0.0250 for 2.5%, 0.2000 for 20%
  amount                Int                      // Amount in cents
  currency              String          @default("usd")

  // Base Amount
  baseAmount            Int                      // Amount the commission was calculated on

  // Refund Tracking
  refundedAmount        Int             @default(0)
  netAmount             Int                      // amount - refundedAmount

  // Description
  description           String?

  // Timestamps
  createdAt             DateTime        @default(now())
  updatedAt             DateTime        @updatedAt

  @@index([paymentId])
  @@index([providerId])
  @@index([type])
  @@index([createdAt])
}

model Refund {
  id                    String          @id @default(cuid())

  // References
  paymentId             String
  payment               Payment         @relation(fields: [paymentId], references: [id])

  // Stripe Reference
  stripeRefundId        String          @unique  // re_xxx

  // Amounts
  amount                Int                      // Refund amount in cents
  currency              String          @default("usd")

  // Platform Fee Handling
  platformFeeRefunded   Int             @default(0)  // Portion of platform fee refunded

  // Status
  status                RefundStatus    @default(PENDING)
  reason                RefundReason
  failureReason         String?

  // Notes
  notes                 String?
  internalNotes         String?                  // Admin-only notes

  // Who initiated
  initiatedBy           String?                  // User ID who initiated
  initiatedByRole       String?                  // admin, provider, consumer

  // Timestamps
  createdAt             DateTime        @default(now())
  updatedAt             DateTime        @updatedAt

  @@index([paymentId])
  @@index([status])
  @@index([createdAt])
}

// Track customer-provider relationships for "new customer" detection
model CustomerProviderRelationship {
  id                    String          @id @default(cuid())
  consumerId            String
  consumer              User            @relation(fields: [consumerId], references: [id])
  providerId            String
  provider              Provider        @relation(fields: [providerId], references: [id])

  // First successful booking
  firstBookingId        String
  firstBookingDate      DateTime

  // Count
  totalBookings         Int             @default(1)
  totalSpent            Int             @default(0)  // In cents

  // Timestamps
  createdAt             DateTime        @default(now())
  updatedAt             DateTime        @updatedAt

  @@unique([consumerId, providerId])
  @@index([consumerId])
  @@index([providerId])
}
```

---

## 3. Stripe Connect Setup

### Account Type: Express (Recommended)

| Factor | Express | Standard | Custom |
|--------|---------|----------|--------|
| **Onboarding** | Stripe-hosted | Stripe-hosted | Build your own |
| **Dashboard** | Stripe Express Dashboard | Full Stripe Dashboard | Build your own |
| **Branding** | Minimal customization | No customization | Full control |
| **Compliance** | Stripe handles | Stripe handles | You handle |
| **Development Effort** | Low | Low | Very High |
| **Recommended For** | Marketplaces | Large merchants | Banks/Fintech |

**Why Express:**
- Fastest time to market (2-3 days vs weeks)
- Stripe handles KYC/AML compliance
- Automatic updates for regulatory changes
- Clean onboarding UX for providers
- Express Dashboard for providers to manage their account

### Onboarding Flow

```typescript
// 1. Create Connected Account
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

async function createConnectedAccount(providerId: string, email: string) {
  const account = await stripe.accounts.create({
    type: 'express',
    country: 'US',
    email: email,
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    business_type: 'individual', // or 'company'
    metadata: {
      providerId: providerId,
      platform: 'whereto',
    },
  });

  // Save to database
  await prisma.stripeAccount.create({
    data: {
      providerId,
      stripeAccountId: account.id,
      status: 'ONBOARDING',
      onboardingStartedAt: new Date(),
    },
  });

  return account;
}

// 2. Generate Onboarding Link
async function createOnboardingLink(stripeAccountId: string) {
  const accountLink = await stripe.accountLinks.create({
    account: stripeAccountId,
    refresh_url: `${process.env.APP_URL}/provider/onboarding/refresh`,
    return_url: `${process.env.APP_URL}/provider/onboarding/complete`,
    type: 'account_onboarding',
  });

  return accountLink.url;
}

// 3. Check Account Status
async function checkAccountStatus(stripeAccountId: string) {
  const account = await stripe.accounts.retrieve(stripeAccountId);

  return {
    chargesEnabled: account.charges_enabled,
    payoutsEnabled: account.payouts_enabled,
    detailsSubmitted: account.details_submitted,
    requirements: {
      currentlyDue: account.requirements?.currently_due || [],
      eventuallyDue: account.requirements?.eventually_due || [],
      pastDue: account.requirements?.past_due || [],
      disabledReason: account.requirements?.disabled_reason,
    },
  };
}
```

### Required Verification Documents

Express accounts require verification based on business type:

**Individual:**
- Full legal name
- Date of birth
- Last 4 digits of SSN (US)
- Home address
- Email and phone number
- Bank account for payouts

**Company:**
- Business name and address
- EIN (US)
- Business type (LLC, Corporation, etc.)
- Beneficial owner information (25%+ ownership)
- Representative information

### Payout Schedule Configuration

```typescript
// Configure payout schedule for a connected account
async function configurePayoutSchedule(
  stripeAccountId: string,
  interval: 'daily' | 'weekly' | 'monthly' = 'daily',
  delay: number = 2, // Minimum 2 days
  anchor?: number // Day of week (0-6) or month (1-31)
) {
  await stripe.accounts.update(stripeAccountId, {
    settings: {
      payouts: {
        schedule: {
          interval,
          delay_days: delay,
          ...(anchor && interval === 'weekly' && { weekly_anchor: getDayName(anchor) }),
          ...(anchor && interval === 'monthly' && { monthly_anchor: anchor }),
        },
      },
    },
  });
}

// Default: Daily payouts with 2-day delay
// Provider receives funds 2 business days after charge
```

---

## 4. API Endpoints

### Payment Endpoints

```typescript
// POST /payments/create-intent
// Creates a PaymentIntent for a booking
interface CreatePaymentIntentRequest {
  bookingId: string;
  paymentMethodId?: string; // Optional: attach existing payment method
}

interface CreatePaymentIntentResponse {
  clientSecret: string;
  paymentIntentId: string;
  amount: number;
  currency: string;
  feeBreakdown: {
    serviceAmount: number;
    processingFee: number;
    newCustomerCommission: number;
    providerReceives: number;
  };
  isNewCustomer: boolean;
}

// POST /payments/confirm
// Confirms a payment (usually done client-side via Stripe.js)
interface ConfirmPaymentRequest {
  paymentIntentId: string;
}

interface ConfirmPaymentResponse {
  status: PaymentStatus;
  payment: Payment;
}

// GET /payments/:id
// Get payment details
interface GetPaymentResponse {
  payment: Payment;
  booking: Booking;
  refunds: Refund[];
}

// POST /payments/:id/refund
// Process a refund
interface RefundPaymentRequest {
  amount?: number; // Optional: partial refund amount (cents)
  reason: RefundReason;
  notes?: string;
}

interface RefundPaymentResponse {
  refund: Refund;
  payment: Payment; // Updated payment with new status
}
```

### Stripe Connect Endpoints

```typescript
// POST /stripe/connect/onboard
// Start provider onboarding
interface OnboardProviderRequest {
  providerId: string;
  refreshUrl?: string;
  returnUrl?: string;
}

interface OnboardProviderResponse {
  onboardingUrl: string;
  stripeAccountId: string;
}

// GET /stripe/connect/status
// Check provider's Stripe account status
interface GetConnectStatusResponse {
  status: StripeAccountStatus;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirements: {
    currentlyDue: string[];
    eventuallyDue: string[];
    pastDue: string[];
    disabledReason?: string;
  };
  payoutSchedule: {
    interval: string;
    delayDays: number;
  };
}

// POST /stripe/webhook
// Handle Stripe webhook events
// No request/response types - see Webhook section
```

### Provider Financial Endpoints

```typescript
// GET /providers/:id/payouts
// Get payout history for a provider
interface GetPayoutsQuery {
  status?: PayoutStatus;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}

interface GetPayoutsResponse {
  payouts: Payout[];
  total: number;
  summary: {
    totalPaid: number;
    pendingAmount: number;
    failedCount: number;
  };
}

// GET /providers/:id/balance
// Get current balance for a provider
interface GetBalanceResponse {
  available: {
    amount: number;
    currency: string;
  }[];
  pending: {
    amount: number;
    currency: string;
  }[];
  connectReserved: {
    amount: number;
    currency: string;
  }[];
  instantAvailable?: {
    amount: number;
    currency: string;
  }[];
}
```

### API Implementation

```typescript
// payments.controller.ts
import { Router } from 'express';
import Stripe from 'stripe';

const router = Router();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// POST /payments/create-intent
router.post('/create-intent', authenticate, async (req, res) => {
  const { bookingId } = req.body;

  // 1. Get booking details
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      service: true,
      provider: {
        include: { stripeAccount: true },
      },
    },
  });

  if (!booking) {
    return res.status(404).json({ error: 'Booking not found' });
  }

  if (!booking.provider.stripeAccount?.chargesEnabled) {
    return res.status(400).json({ error: 'Provider cannot accept payments' });
  }

  // 2. Check if new customer
  const isNewCustomer = await checkIsNewCustomer(
    req.user.id,
    booking.providerId
  );

  // 3. Calculate fees
  const amount = booking.service.priceInCents;
  const { processingFee, commission, providerAmount, platformFee } =
    calculateFees(amount, isNewCustomer);

  // 4. Generate idempotency key
  const idempotencyKey = `pi_${bookingId}_${Date.now()}`;

  // 5. Create PaymentIntent with transfer
  const paymentIntent = await stripe.paymentIntents.create({
    amount,
    currency: 'usd',
    automatic_payment_methods: { enabled: true },
    application_fee_amount: platformFee,
    transfer_data: {
      destination: booking.provider.stripeAccount.stripeAccountId,
    },
    metadata: {
      bookingId,
      consumerId: req.user.id,
      providerId: booking.providerId,
      isNewCustomer: String(isNewCustomer),
    },
  }, {
    idempotencyKey,
  });

  // 6. Save payment record
  await prisma.payment.create({
    data: {
      bookingId,
      consumerId: req.user.id,
      providerId: booking.providerId,
      stripeAccountId: booking.provider.stripeAccount.id,
      stripePaymentIntentId: paymentIntent.id,
      amount,
      platformFeeAmount: platformFee,
      processingFeeAmount: processingFee,
      commissionAmount: commission,
      providerAmount,
      isNewCustomer,
      idempotencyKey,
      status: 'PENDING',
    },
  });

  // 7. Create commission records
  await createCommissionRecords(paymentIntent.id, {
    processingFee,
    commission,
    amount,
    providerId: booking.providerId,
  });

  return res.json({
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amount,
    currency: 'usd',
    feeBreakdown: {
      serviceAmount: amount,
      processingFee,
      newCustomerCommission: commission,
      providerReceives: providerAmount,
    },
    isNewCustomer,
  });
});

// POST /payments/:id/refund
router.post('/:id/refund', authenticate, authorize('admin', 'provider'), async (req, res) => {
  const { id } = req.params;
  const { amount, reason, notes } = req.body;

  const payment = await prisma.payment.findUnique({
    where: { id },
  });

  if (!payment) {
    return res.status(404).json({ error: 'Payment not found' });
  }

  if (payment.status !== 'SUCCEEDED') {
    return res.status(400).json({ error: 'Can only refund successful payments' });
  }

  // Calculate refundable amount
  const refundedSoFar = await prisma.refund.aggregate({
    where: { paymentId: id, status: 'SUCCEEDED' },
    _sum: { amount: true },
  });

  const maxRefundable = payment.amount - (refundedSoFar._sum.amount || 0);
  const refundAmount = amount || maxRefundable;

  if (refundAmount > maxRefundable) {
    return res.status(400).json({
      error: 'Refund amount exceeds refundable balance',
      maxRefundable,
    });
  }

  // Process refund via Stripe
  const stripeRefund = await stripe.refunds.create({
    payment_intent: payment.stripePaymentIntentId,
    amount: refundAmount,
    reason: mapRefundReason(reason),
    refund_application_fee: true, // Refund platform fee proportionally
    reverse_transfer: true, // Reverse transfer to connected account
  });

  // Calculate platform fee refund
  const refundRatio = refundAmount / payment.amount;
  const platformFeeRefunded = Math.round(payment.platformFeeAmount * refundRatio);

  // Create refund record
  const refund = await prisma.refund.create({
    data: {
      paymentId: id,
      stripeRefundId: stripeRefund.id,
      amount: refundAmount,
      platformFeeRefunded,
      status: stripeRefund.status === 'succeeded' ? 'SUCCEEDED' : 'PENDING',
      reason,
      notes,
      initiatedBy: req.user.id,
      initiatedByRole: req.user.role,
    },
  });

  // Update payment status
  const newStatus = refundAmount === payment.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  await prisma.payment.update({
    where: { id },
    data: { status: newStatus },
  });

  // Update commission records
  await updateCommissionRefunds(id, refundRatio);

  return res.json({
    refund,
    payment: await prisma.payment.findUnique({ where: { id } }),
  });
});
```

---

## 5. Payment Flow

### Step-by-Step Process

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         PAYMENT FLOW DIAGRAM                            │
└─────────────────────────────────────────────────────────────────────────┘

1. BOOKING CONFIRMATION
   ┌──────────┐      ┌──────────┐      ┌──────────┐
   │ Consumer │──────│  Whereto │──────│  Stripe  │
   │  clicks  │      │  Backend │      │   API    │
   │  "Book"  │      │          │      │          │
   └──────────┘      └──────────┘      └──────────┘
        │                 │                 │
        │ POST /payments/ │                 │
        │ create-intent   │                 │
        │────────────────>│                 │
        │                 │                 │
        │                 │ Check new      │
        │                 │ customer       │
        │                 │                 │
        │                 │ Calculate fees │
        │                 │                 │
        │                 │ Create         │
        │                 │ PaymentIntent  │
        │                 │────────────────>│
        │                 │                 │
        │                 │<────────────────│
        │                 │ client_secret   │
        │<────────────────│                 │
        │ client_secret   │                 │
        │ + fee breakdown │                 │

2. COLLECT PAYMENT (Frontend)
   ┌──────────┐      ┌──────────┐      ┌──────────┐
   │ Stripe   │      │ Consumer │      │  Stripe  │
   │ Elements │      │ Browser  │      │   API    │
   └──────────┘      └──────────┘      └──────────┘
        │                 │                 │
        │ Card Input      │                 │
        │<────────────────│                 │
        │                 │                 │
        │ confirmPayment  │                 │
        │ (client_secret) │                 │
        │────────────────────────────────────>
        │                 │                 │
        │<────────────────────────────────────
        │ PaymentIntent   │                 │
        │ status          │                 │

3. CONFIRM & SPLIT PAYMENT
   ┌──────────┐      ┌──────────┐      ┌──────────┐
   │  Stripe  │      │  Whereto │      │ Provider │
   │ Webhook  │      │  Backend │      │ Stripe   │
   └──────────┘      └──────────┘      │ Account  │
        │                 │            └──────────┘
        │ payment_intent. │                 │
        │ succeeded       │                 │
        │────────────────>│                 │
        │                 │                 │
        │                 │ Update payment  │
        │                 │ status          │
        │                 │                 │
        │                 │ Automatic       │
        │                 │ transfer        │
        │                 │ (Stripe handles)│
        │                 │────────────────>│
        │                 │                 │
        │                 │ Update booking  │
        │                 │ status = PAID   │
        │                 │                 │

4. PAYOUT TO PROVIDER (Automatic, per schedule)
   ┌──────────┐      ┌──────────┐
   │  Stripe  │      │ Provider │
   │ Connect  │      │  Bank    │
   └──────────┘      └──────────┘
        │                 │
        │ Daily payout    │
        │ (T+2 days)      │
        │────────────────>│
        │                 │
```

### Code Implementation

```typescript
// Step 1: Create PaymentIntent
async function createPaymentForBooking(bookingId: string, consumerId: string) {
  const booking = await getBookingWithProvider(bookingId);
  const isNewCustomer = await checkIsNewCustomer(consumerId, booking.providerId);
  const fees = calculateFees(booking.service.priceInCents, isNewCustomer);

  const paymentIntent = await stripe.paymentIntents.create({
    amount: booking.service.priceInCents,
    currency: 'usd',
    automatic_payment_methods: { enabled: true },

    // This is the key for marketplace payments:
    // - application_fee_amount goes to platform
    // - Rest automatically transfers to connected account
    application_fee_amount: fees.platformFee,
    transfer_data: {
      destination: booking.provider.stripeAccount.stripeAccountId,
    },

    // On-behalf-of charges appear on provider's Stripe dashboard
    on_behalf_of: booking.provider.stripeAccount.stripeAccountId,

    metadata: {
      bookingId,
      consumerId,
      providerId: booking.providerId,
      isNewCustomer: String(isNewCustomer),
    },
  });

  return {
    clientSecret: paymentIntent.client_secret,
    ...fees,
  };
}

// Step 2: Frontend confirms payment with Stripe.js
// See Frontend Components section

// Step 3: Handle webhook for confirmation
// See Webhooks section

// Step 4: Automatic - Stripe handles payouts per schedule
```

---

## 6. Fee Structure

### Fee Calculation

```typescript
interface FeeBreakdown {
  serviceAmount: number;      // Original service price
  processingFee: number;      // 2.5% of service amount
  commission: number;         // 20% of service amount (new customers only)
  platformFee: number;        // processingFee + commission
  providerAmount: number;     // serviceAmount - platformFee
  stripeFee: number;          // Estimated Stripe fee (2.9% + $0.30)
  netPlatformRevenue: number; // platformFee - stripeFee
}

const PROCESSING_FEE_RATE = 0.025;  // 2.5%
const NEW_CUSTOMER_COMMISSION_RATE = 0.20;  // 20%
const STRIPE_PERCENTAGE = 0.029;  // 2.9%
const STRIPE_FIXED = 30;  // $0.30 in cents

function calculateFees(
  serviceAmountCents: number,
  isNewCustomer: boolean
): FeeBreakdown {
  const serviceAmount = serviceAmountCents;

  // Platform fees
  const processingFee = Math.round(serviceAmount * PROCESSING_FEE_RATE);
  const commission = isNewCustomer
    ? Math.round(serviceAmount * NEW_CUSTOMER_COMMISSION_RATE)
    : 0;
  const platformFee = processingFee + commission;

  // Provider receives
  const providerAmount = serviceAmount - platformFee;

  // Stripe's fee (deducted from platform fee)
  const stripeFee = Math.round(serviceAmount * STRIPE_PERCENTAGE) + STRIPE_FIXED;
  const netPlatformRevenue = platformFee - stripeFee;

  return {
    serviceAmount,
    processingFee,
    commission,
    platformFee,
    providerAmount,
    stripeFee,
    netPlatformRevenue,
  };
}

// Example calculations:
// $100 service, NEW customer:
// - Processing fee: $2.50
// - Commission: $20.00
// - Platform fee: $22.50
// - Provider receives: $77.50
// - Stripe fee: ~$3.20
// - Net platform revenue: ~$19.30

// $100 service, REPEAT customer:
// - Processing fee: $2.50
// - Commission: $0.00
// - Platform fee: $2.50
// - Provider receives: $97.50
// - Stripe fee: ~$3.20
// - Net platform revenue: -$0.70 (loss, subsidized by new customer commissions)
```

### New Customer Detection

```typescript
async function checkIsNewCustomer(
  consumerId: string,
  providerId: string
): Promise<boolean> {
  const relationship = await prisma.customerProviderRelationship.findUnique({
    where: {
      consumerId_providerId: {
        consumerId,
        providerId,
      },
    },
  });

  // No relationship exists = new customer
  return !relationship;
}

async function recordNewCustomerRelationship(
  consumerId: string,
  providerId: string,
  bookingId: string,
  amountSpent: number
): Promise<void> {
  await prisma.customerProviderRelationship.upsert({
    where: {
      consumerId_providerId: {
        consumerId,
        providerId,
      },
    },
    create: {
      consumerId,
      providerId,
      firstBookingId: bookingId,
      firstBookingDate: new Date(),
      totalBookings: 1,
      totalSpent: amountSpent,
    },
    update: {
      totalBookings: { increment: 1 },
      totalSpent: { increment: amountSpent },
    },
  });
}
```

### Fee Display

```typescript
// Display fees to consumer before payment
function formatFeeBreakdown(fees: FeeBreakdown): string {
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  });

  return `
Service: ${formatter.format(fees.serviceAmount / 100)}
${fees.commission > 0 ? '(Includes booking fee for new customer)' : ''}
------------------------------------------
Total: ${formatter.format(fees.serviceAmount / 100)}
  `;
}

// Provider dashboard view
function formatProviderEarnings(fees: FeeBreakdown): string {
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  });

  return `
Service Price: ${formatter.format(fees.serviceAmount / 100)}
Platform Fee:  -${formatter.format(fees.platformFee / 100)}
  - Processing (2.5%): ${formatter.format(fees.processingFee / 100)}
  ${fees.commission > 0 ? `- New Customer (20%): ${formatter.format(fees.commission / 100)}` : ''}
------------------------------------------
You Receive: ${formatter.format(fees.providerAmount / 100)}
  `;
}
```

---

## 7. Stripe Webhooks

### Webhook Configuration

```typescript
// webhook.controller.ts
import Stripe from 'stripe';
import { Router } from 'express';
import { buffer } from 'micro';

const router = Router();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Raw body parser for webhook signature verification
router.post(
  '/stripe/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const sig = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    // Handle the event
    try {
      await handleStripeEvent(event);
      res.json({ received: true });
    } catch (err) {
      console.error('Webhook handler error:', err);
      res.status(500).json({ error: 'Webhook handler failed' });
    }
  }
);
```

### Event Handlers

```typescript
async function handleStripeEvent(event: Stripe.Event) {
  switch (event.type) {
    // ===========================================
    // PAYMENT EVENTS
    // ===========================================

    case 'payment_intent.succeeded':
      await handlePaymentSucceeded(event.data.object as Stripe.PaymentIntent);
      break;

    case 'payment_intent.payment_failed':
      await handlePaymentFailed(event.data.object as Stripe.PaymentIntent);
      break;

    // ===========================================
    // REFUND EVENTS
    // ===========================================

    case 'charge.refunded':
      await handleChargeRefunded(event.data.object as Stripe.Charge);
      break;

    case 'charge.refund.updated':
      await handleRefundUpdated(event.data.object as Stripe.Refund);
      break;

    // ===========================================
    // CONNECTED ACCOUNT EVENTS
    // ===========================================

    case 'account.updated':
      await handleAccountUpdated(event.data.object as Stripe.Account);
      break;

    // ===========================================
    // PAYOUT EVENTS
    // ===========================================

    case 'payout.paid':
      await handlePayoutPaid(event.data.object as Stripe.Payout);
      break;

    case 'payout.failed':
      await handlePayoutFailed(event.data.object as Stripe.Payout);
      break;

    default:
      console.log(`Unhandled event type: ${event.type}`);
  }
}

// Payment succeeded handler
async function handlePaymentSucceeded(paymentIntent: Stripe.PaymentIntent) {
  const { bookingId, consumerId, providerId, isNewCustomer } = paymentIntent.metadata;

  // Update payment record
  await prisma.payment.update({
    where: { stripePaymentIntentId: paymentIntent.id },
    data: {
      status: 'SUCCEEDED',
      stripeChargeId: paymentIntent.latest_charge as string,
      succeededAt: new Date(),
    },
  });

  // Update booking status
  await prisma.booking.update({
    where: { id: bookingId },
    data: {
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    },
  });

  // Record customer relationship if new
  if (isNewCustomer === 'true') {
    await recordNewCustomerRelationship(
      consumerId,
      providerId,
      bookingId,
      paymentIntent.amount
    );
  }

  // Send confirmation notifications
  await notifyPaymentSuccess(bookingId);
}

// Payment failed handler
async function handlePaymentFailed(paymentIntent: Stripe.PaymentIntent) {
  const lastError = paymentIntent.last_payment_error;

  await prisma.payment.update({
    where: { stripePaymentIntentId: paymentIntent.id },
    data: {
      status: 'FAILED',
      failureCode: lastError?.code,
      failureMessage: lastError?.message,
      failedAt: new Date(),
    },
  });

  // Notify consumer of failure
  await notifyPaymentFailed(
    paymentIntent.metadata.bookingId,
    lastError?.message || 'Payment failed'
  );
}

// Charge refunded handler
async function handleChargeRefunded(charge: Stripe.Charge) {
  const paymentIntentId = charge.payment_intent as string;

  const payment = await prisma.payment.findUnique({
    where: { stripePaymentIntentId: paymentIntentId },
  });

  if (!payment) return;

  // Check if fully or partially refunded
  const isFullRefund = charge.amount_refunded === charge.amount;

  await prisma.payment.update({
    where: { id: payment.id },
    data: {
      status: isFullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
    },
  });
}

// Account updated handler (provider verification status)
async function handleAccountUpdated(account: Stripe.Account) {
  const stripeAccount = await prisma.stripeAccount.findUnique({
    where: { stripeAccountId: account.id },
  });

  if (!stripeAccount) return;

  // Determine new status
  let status: StripeAccountStatus = 'ONBOARDING';
  if (account.details_submitted) {
    if (account.charges_enabled && account.payouts_enabled) {
      status = 'ACTIVE';
    } else if (account.requirements?.disabled_reason) {
      status = 'DISABLED';
    } else if (account.requirements?.currently_due?.length > 0) {
      status = 'RESTRICTED';
    } else {
      status = 'PENDING_VERIFICATION';
    }
  }

  await prisma.stripeAccount.update({
    where: { id: stripeAccount.id },
    data: {
      status,
      chargesEnabled: account.charges_enabled,
      payoutsEnabled: account.payouts_enabled,
      detailsSubmitted: account.details_submitted,
      currentlyDue: account.requirements?.currently_due || [],
      eventuallyDue: account.requirements?.eventually_due || [],
      pastDue: account.requirements?.past_due || [],
      disabledReason: account.requirements?.disabled_reason,
      onboardingCompletedAt: status === 'ACTIVE' ? new Date() : null,
    },
  });

  // Notify provider of status change
  if (status === 'ACTIVE' && stripeAccount.status !== 'ACTIVE') {
    await notifyProviderAccountActive(stripeAccount.providerId);
  } else if (status === 'RESTRICTED' || status === 'DISABLED') {
    await notifyProviderAccountIssue(
      stripeAccount.providerId,
      account.requirements?.currently_due || []
    );
  }
}

// Payout paid handler
async function handlePayoutPaid(payout: Stripe.Payout) {
  // Note: For connected accounts, need to use Connect webhook
  await prisma.payout.updateMany({
    where: { stripePayoutId: payout.id },
    data: {
      status: 'PAID',
      arrivalDate: payout.arrival_date
        ? new Date(payout.arrival_date * 1000)
        : null,
    },
  });
}

// Payout failed handler
async function handlePayoutFailed(payout: Stripe.Payout) {
  await prisma.payout.updateMany({
    where: { stripePayoutId: payout.id },
    data: {
      status: 'FAILED',
      failureCode: payout.failure_code,
      failureMessage: payout.failure_message,
    },
  });

  // Notify provider
  const payoutRecord = await prisma.payout.findFirst({
    where: { stripePayoutId: payout.id },
  });

  if (payoutRecord) {
    await notifyProviderPayoutFailed(
      payoutRecord.providerId,
      payout.failure_message || 'Payout failed'
    );
  }
}
```

### Webhook Registration

Register these webhooks in the Stripe Dashboard:

| Event | Description |
|-------|-------------|
| `payment_intent.succeeded` | Payment completed successfully |
| `payment_intent.payment_failed` | Payment attempt failed |
| `charge.refunded` | Charge was refunded |
| `charge.refund.updated` | Refund status changed |
| `account.updated` | Connected account status changed |
| `payout.paid` | Payout to connected account succeeded |
| `payout.failed` | Payout to connected account failed |

---

## 8. Frontend Components

### PaymentForm (Stripe Elements)

```tsx
// components/PaymentForm.tsx
import { useState } from 'react';
import {
  PaymentElement,
  useStripe,
  useElements,
  Elements,
} from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);

interface PaymentFormProps {
  clientSecret: string;
  bookingId: string;
  feeBreakdown: {
    serviceAmount: number;
    processingFee: number;
    newCustomerCommission: number;
    providerReceives: number;
  };
  isNewCustomer: boolean;
  onSuccess: () => void;
  onError: (error: string) => void;
}

function PaymentFormInner({
  clientSecret,
  bookingId,
  feeBreakdown,
  isNewCustomer,
  onSuccess,
  onError,
}: PaymentFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) {
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/booking/${bookingId}/confirmation`,
      },
      redirect: 'if_required',
    });

    if (error) {
      setErrorMessage(error.message || 'Payment failed');
      onError(error.message || 'Payment failed');
      setIsProcessing(false);
    } else if (paymentIntent?.status === 'succeeded') {
      onSuccess();
    }
  };

  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(cents / 100);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Order Summary */}
      <div className="bg-gray-50 p-4 rounded-lg">
        <h3 className="font-semibold mb-3">Order Summary</h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span>Service</span>
            <span>{formatCurrency(feeBreakdown.serviceAmount)}</span>
          </div>
          {isNewCustomer && (
            <div className="text-xs text-gray-500">
              First time booking with this provider
            </div>
          )}
          <div className="border-t pt-2 mt-2 font-semibold flex justify-between">
            <span>Total</span>
            <span>{formatCurrency(feeBreakdown.serviceAmount)}</span>
          </div>
        </div>
      </div>

      {/* Stripe Payment Element */}
      <div className="p-4 border rounded-lg">
        <PaymentElement
          options={{
            layout: 'tabs',
            paymentMethodOrder: ['card', 'apple_pay', 'google_pay'],
          }}
        />
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {errorMessage}
        </div>
      )}

      {/* Submit Button */}
      <button
        type="submit"
        disabled={!stripe || isProcessing}
        className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg font-semibold
                   hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed
                   transition-colors"
      >
        {isProcessing ? (
          <span className="flex items-center justify-center gap-2">
            <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
                fill="none"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
              />
            </svg>
            Processing...
          </span>
        ) : (
          `Pay ${formatCurrency(feeBreakdown.serviceAmount)}`
        )}
      </button>

      {/* Security Badge */}
      <div className="flex items-center justify-center gap-2 text-xs text-gray-500">
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
          <path
            fillRule="evenodd"
            d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
            clipRule="evenodd"
          />
        </svg>
        Secured by Stripe
      </div>
    </form>
  );
}

// Wrapper with Stripe Elements provider
export function PaymentForm(props: Omit<PaymentFormProps, 'stripe' | 'elements'>) {
  const options = {
    clientSecret: props.clientSecret,
    appearance: {
      theme: 'stripe' as const,
      variables: {
        colorPrimary: '#2563eb',
        colorBackground: '#ffffff',
        colorText: '#1f2937',
        colorDanger: '#dc2626',
        fontFamily: 'system-ui, sans-serif',
        borderRadius: '8px',
      },
    },
  };

  return (
    <Elements stripe={stripePromise} options={options}>
      <PaymentFormInner {...props} />
    </Elements>
  );
}
```

### StripeOnboarding (for Providers)

```tsx
// components/StripeOnboarding.tsx
import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';

interface OnboardingStatus {
  status: 'ONBOARDING' | 'PENDING_VERIFICATION' | 'ACTIVE' | 'RESTRICTED' | 'DISABLED';
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirements: {
    currentlyDue: string[];
    eventuallyDue: string[];
    pastDue: string[];
    disabledReason?: string;
  };
}

export function StripeOnboarding() {
  const router = useRouter();
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnboarding, setIsOnboarding] = useState(false);

  useEffect(() => {
    fetchStatus();
  }, []);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/stripe/connect/status');
      if (res.ok) {
        setStatus(await res.json());
      }
    } catch (err) {
      console.error('Failed to fetch status:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const startOnboarding = async () => {
    setIsOnboarding(true);
    try {
      const res = await fetch('/api/stripe/connect/onboard', {
        method: 'POST',
      });
      const data = await res.json();

      if (data.onboardingUrl) {
        window.location.href = data.onboardingUrl;
      }
    } catch (err) {
      console.error('Failed to start onboarding:', err);
      setIsOnboarding(false);
    }
  };

  if (isLoading) {
    return (
      <div className="animate-pulse bg-gray-100 rounded-lg p-6 h-48" />
    );
  }

  // Not started
  if (!status) {
    return (
      <div className="bg-white border rounded-lg p-6 shadow-sm">
        <h2 className="text-xl font-semibold mb-2">Set Up Payments</h2>
        <p className="text-gray-600 mb-4">
          Connect your bank account to receive payments from customers.
          Powered by Stripe for secure, fast payouts.
        </p>
        <button
          onClick={startOnboarding}
          disabled={isOnboarding}
          className="px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold
                     hover:bg-blue-700 disabled:bg-gray-300 transition-colors"
        >
          {isOnboarding ? 'Starting...' : 'Connect Bank Account'}
        </button>
        <div className="mt-4 flex items-center gap-2 text-sm text-gray-500">
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
              clipRule="evenodd"
            />
          </svg>
          Secure setup takes 5-10 minutes
        </div>
      </div>
    );
  }

  // Active
  if (status.status === 'ACTIVE') {
    return (
      <div className="bg-green-50 border border-green-200 rounded-lg p-6">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-green-800">Payments Active</h2>
            <p className="text-green-600 text-sm">
              You can accept payments and receive payouts
            </p>
          </div>
        </div>
        <a
          href="https://connect.stripe.com/express_login"
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:text-blue-800 text-sm font-medium"
        >
          View Stripe Dashboard
        </a>
      </div>
    );
  }

  // Needs attention
  if (status.status === 'RESTRICTED' || status.requirements.currentlyDue.length > 0) {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 bg-yellow-500 rounded-full flex items-center justify-center">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-yellow-800">Action Required</h2>
            <p className="text-yellow-700 text-sm">
              Additional information needed to receive payments
            </p>
          </div>
        </div>
        <ul className="list-disc list-inside text-sm text-yellow-700 mb-4">
          {status.requirements.currentlyDue.map((req) => (
            <li key={req}>{formatRequirement(req)}</li>
          ))}
        </ul>
        <button
          onClick={startOnboarding}
          disabled={isOnboarding}
          className="px-4 py-2 bg-yellow-600 text-white rounded-lg font-medium
                     hover:bg-yellow-700 transition-colors"
        >
          Complete Setup
        </button>
      </div>
    );
  }

  // Pending verification
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center">
          <svg className="w-6 h-6 text-white animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        </div>
        <div>
          <h2 className="text-lg font-semibold text-blue-800">Verification in Progress</h2>
          <p className="text-blue-600 text-sm">
            Stripe is reviewing your information. This usually takes 1-2 business days.
          </p>
        </div>
      </div>
    </div>
  );
}

function formatRequirement(requirement: string): string {
  const map: Record<string, string> = {
    'individual.verification.document': 'Government-issued ID',
    'business_profile.url': 'Business website URL',
    'external_account': 'Bank account information',
    'tos_acceptance.date': 'Terms of Service acceptance',
  };
  return map[requirement] || requirement.replace(/_/g, ' ');
}
```

### PaymentHistory

```tsx
// components/PaymentHistory.tsx
import { useState, useEffect } from 'react';

interface Payment {
  id: string;
  amount: number;
  status: string;
  createdAt: string;
  booking: {
    service: { name: string };
    scheduledAt: string;
  };
}

export function PaymentHistory() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchPayments();
  }, []);

  const fetchPayments = async () => {
    try {
      const res = await fetch('/api/payments?limit=20');
      if (res.ok) {
        const data = await res.json();
        setPayments(data.payments);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const formatCurrency = (cents: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
      .format(cents / 100);

  const formatDate = (date: string) =>
    new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  const statusColors: Record<string, string> = {
    SUCCEEDED: 'bg-green-100 text-green-800',
    PENDING: 'bg-yellow-100 text-yellow-800',
    FAILED: 'bg-red-100 text-red-800',
    REFUNDED: 'bg-gray-100 text-gray-800',
  };

  if (isLoading) {
    return <div className="animate-pulse space-y-4">
      {[1, 2, 3].map(i => (
        <div key={i} className="h-20 bg-gray-100 rounded-lg" />
      ))}
    </div>;
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">Payment History</h2>

      {payments.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          No payments yet
        </div>
      ) : (
        <div className="space-y-3">
          {payments.map((payment) => (
            <div
              key={payment.id}
              className="bg-white border rounded-lg p-4 flex justify-between items-center"
            >
              <div>
                <div className="font-medium">{payment.booking.service.name}</div>
                <div className="text-sm text-gray-500">
                  {formatDate(payment.booking.scheduledAt)}
                </div>
              </div>
              <div className="text-right">
                <div className="font-semibold">{formatCurrency(payment.amount)}</div>
                <span className={`text-xs px-2 py-1 rounded-full ${statusColors[payment.status]}`}>
                  {payment.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

### EarningsDashboard (Provider)

```tsx
// components/EarningsDashboard.tsx
import { useState, useEffect } from 'react';

interface EarningsSummary {
  balance: {
    available: number;
    pending: number;
  };
  period: {
    earnings: number;
    fees: number;
    net: number;
    bookings: number;
  };
  recentPayments: Array<{
    id: string;
    amount: number;
    providerAmount: number;
    platformFee: number;
    isNewCustomer: boolean;
    createdAt: string;
    consumer: { name: string };
    service: { name: string };
  }>;
}

export function EarningsDashboard() {
  const [summary, setSummary] = useState<EarningsSummary | null>(null);
  const [period, setPeriod] = useState<'week' | 'month' | 'year'>('month');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchEarnings();
  }, [period]);

  const fetchEarnings = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/provider/earnings?period=${period}`);
      if (res.ok) {
        setSummary(await res.json());
      }
    } finally {
      setIsLoading(false);
    }
  };

  const formatCurrency = (cents: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
      .format(cents / 100);

  if (isLoading) {
    return <div className="animate-pulse space-y-6">
      <div className="grid grid-cols-2 gap-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="h-24 bg-gray-100 rounded-lg" />
        ))}
      </div>
    </div>;
  }

  if (!summary) return null;

  return (
    <div className="space-y-6">
      {/* Balance Cards */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-green-50 border border-green-200 rounded-lg p-4">
          <div className="text-sm text-green-700">Available Balance</div>
          <div className="text-2xl font-bold text-green-800">
            {formatCurrency(summary.balance.available)}
          </div>
          <div className="text-xs text-green-600 mt-1">Ready for payout</div>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <div className="text-sm text-blue-700">Pending</div>
          <div className="text-2xl font-bold text-blue-800">
            {formatCurrency(summary.balance.pending)}
          </div>
          <div className="text-xs text-blue-600 mt-1">Processing (1-2 days)</div>
        </div>
      </div>

      {/* Period Selector */}
      <div className="flex gap-2">
        {(['week', 'month', 'year'] as const).map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors
              ${period === p
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
          >
            This {p.charAt(0).toUpperCase() + p.slice(1)}
          </button>
        ))}
      </div>

      {/* Period Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white border rounded-lg p-4">
          <div className="text-sm text-gray-500">Gross Earnings</div>
          <div className="text-xl font-bold">{formatCurrency(summary.period.earnings)}</div>
        </div>
        <div className="bg-white border rounded-lg p-4">
          <div className="text-sm text-gray-500">Platform Fees</div>
          <div className="text-xl font-bold text-red-600">
            -{formatCurrency(summary.period.fees)}
          </div>
        </div>
        <div className="bg-white border rounded-lg p-4">
          <div className="text-sm text-gray-500">Net Earnings</div>
          <div className="text-xl font-bold text-green-600">
            {formatCurrency(summary.period.net)}
          </div>
        </div>
      </div>

      {/* Recent Payments */}
      <div>
        <h3 className="font-semibold mb-3">Recent Payments</h3>
        <div className="space-y-3">
          {summary.recentPayments.map((payment) => (
            <div
              key={payment.id}
              className="bg-white border rounded-lg p-4"
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-medium">{payment.service.name}</div>
                  <div className="text-sm text-gray-500">{payment.consumer.name}</div>
                  {payment.isNewCustomer && (
                    <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded mt-1 inline-block">
                      New Customer
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-semibold text-green-600">
                    +{formatCurrency(payment.providerAmount)}
                  </div>
                  <div className="text-xs text-gray-400">
                    Fee: {formatCurrency(payment.platformFee)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

---

## 9. Refund Logic

### Refund Types

| Type | Description | Platform Fee | Provider Impact |
|------|-------------|--------------|-----------------|
| **Full Refund** | 100% of original amount | Fully refunded to consumer | Full reversal from provider |
| **Partial Refund** | Portion of original amount | Pro-rata refund | Pro-rata reversal |
| **Platform-Only** | Keep provider payment | Platform absorbs | No impact |

### Refund Processing

```typescript
async function processRefund(
  paymentId: string,
  amount: number | null, // null = full refund
  reason: RefundReason,
  initiatedBy: string,
  options: {
    refundPlatformFee?: boolean; // Default: true
    reverseTransfer?: boolean;   // Default: true
  } = {}
) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { refunds: true },
  });

  if (!payment || payment.status !== 'SUCCEEDED') {
    throw new Error('Payment cannot be refunded');
  }

  // Calculate refundable amount
  const totalRefunded = payment.refunds
    .filter(r => r.status === 'SUCCEEDED')
    .reduce((sum, r) => sum + r.amount, 0);

  const maxRefundable = payment.amount - totalRefunded;
  const refundAmount = amount ?? maxRefundable;

  if (refundAmount > maxRefundable) {
    throw new Error(`Maximum refundable amount is ${maxRefundable}`);
  }

  // Stripe refund with connected account handling
  const stripeRefund = await stripe.refunds.create({
    payment_intent: payment.stripePaymentIntentId,
    amount: refundAmount,
    reason: mapToStripeReason(reason),
    refund_application_fee: options.refundPlatformFee ?? true,
    reverse_transfer: options.reverseTransfer ?? true,
  });

  // Calculate platform fee refund
  const refundRatio = refundAmount / payment.amount;
  const platformFeeRefunded = (options.refundPlatformFee ?? true)
    ? Math.round(payment.platformFeeAmount * refundRatio)
    : 0;

  // Create refund record
  const refund = await prisma.refund.create({
    data: {
      paymentId,
      stripeRefundId: stripeRefund.id,
      amount: refundAmount,
      platformFeeRefunded,
      status: stripeRefund.status === 'succeeded' ? 'SUCCEEDED' : 'PENDING',
      reason,
      initiatedBy,
      initiatedByRole: await getUserRole(initiatedBy),
    },
  });

  // Update payment status
  const newStatus = refundAmount === payment.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  await prisma.payment.update({
    where: { id: paymentId },
    data: { status: newStatus },
  });

  // Update commission records
  await updateCommissionRefunds(paymentId, refundRatio);

  return refund;
}

function mapToStripeReason(reason: RefundReason): Stripe.RefundCreateParams['reason'] {
  switch (reason) {
    case 'DUPLICATE_CHARGE':
      return 'duplicate';
    case 'CUSTOMER_REQUEST':
      return 'requested_by_customer';
    default:
      return undefined;
  }
}

async function updateCommissionRefunds(paymentId: string, refundRatio: number) {
  const commissions = await prisma.commission.findMany({
    where: { paymentId },
  });

  for (const commission of commissions) {
    const refundedAmount = Math.round(commission.amount * refundRatio);
    await prisma.commission.update({
      where: { id: commission.id },
      data: {
        refundedAmount: { increment: refundedAmount },
        netAmount: commission.amount - commission.refundedAmount - refundedAmount,
      },
    });
  }
}
```

### Commission Handling on Refunds

```typescript
// Scenario 1: Full refund on new customer
// Original: $100 service, 2.5% processing ($2.50) + 20% commission ($20) = $22.50 platform fee
// Refund: Full $100 to customer
// Result: Platform refunds $22.50 fee, provider reversal of $77.50

// Scenario 2: Partial refund (50%) on new customer
// Original: $100 service, $22.50 platform fee, provider got $77.50
// Refund: $50 to customer
// Result: Platform refunds $11.25 fee, provider reversal of $38.75

// Scenario 3: Provider-at-fault refund (service not rendered)
// Original: $100 service
// Refund: Full $100 to customer, platform keeps fee
// Result: Customer gets $100, provider reversal of full amount

async function processProviderFaultRefund(paymentId: string) {
  // Full refund but platform keeps the fee (provider absorbs)
  return processRefund(paymentId, null, 'SERVICE_NOT_RENDERED', 'system', {
    refundPlatformFee: false,  // Platform keeps fee
    reverseTransfer: true,     // Provider loses their portion + owes the fee
  });
}
```

---

## 10. Security

### PCI Compliance

Whereto achieves PCI compliance through Stripe:

| Requirement | How We Comply |
|-------------|---------------|
| **Card Data Storage** | Never store - Stripe tokenizes |
| **Transmission** | Stripe.js sends directly to Stripe |
| **Access Control** | No card data on our servers |
| **Audit Logging** | Stripe Dashboard + our payment logs |
| **SAQ Type** | SAQ-A (simplest, for redirects/iframes) |

### Webhook Signature Verification

```typescript
// CRITICAL: Always verify webhook signatures
function verifyWebhookSignature(
  payload: string | Buffer,
  signature: string,
  secret: string
): Stripe.Event {
  try {
    return stripe.webhooks.constructEvent(payload, signature, secret);
  } catch (err) {
    console.error('Invalid webhook signature:', err.message);
    throw new Error('Invalid webhook signature');
  }
}

// In webhook handler
router.post('/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const sig = req.headers['stripe-signature'];

  if (!sig) {
    return res.status(400).send('Missing signature');
  }

  try {
    const event = verifyWebhookSignature(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );

    // Process event...
    handleStripeEvent(event);

    res.json({ received: true });
  } catch (err) {
    res.status(400).send(`Webhook Error: ${err.message}`);
  }
});
```

### Idempotency Keys

```typescript
// Generate unique, deterministic idempotency keys
function generateIdempotencyKey(operation: string, ...parts: string[]): string {
  const data = [operation, ...parts, Date.now()].join('_');
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Usage in payment creation
const idempotencyKey = generateIdempotencyKey('create_payment', bookingId, consumerId);

const paymentIntent = await stripe.paymentIntents.create({
  amount,
  currency: 'usd',
  // ... other params
}, {
  idempotencyKey, // Prevents duplicate charges
});

// Store key for retry logic
await prisma.payment.create({
  data: {
    // ... other fields
    idempotencyKey,
  },
});
```

### Additional Security Measures

```typescript
// Rate limiting for payment endpoints
const paymentRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 payment attempts per window
  message: 'Too many payment attempts, please try again later',
});

app.use('/payments', paymentRateLimiter);

// IP-based fraud detection
async function checkFraudSignals(req: Request, paymentData: any) {
  const signals = {
    ip: req.ip,
    userAgent: req.headers['user-agent'],
    consumerId: req.user.id,
    amount: paymentData.amount,
  };

  // Log for analysis
  await prisma.fraudLog.create({
    data: signals,
  });

  // Basic velocity check
  const recentPayments = await prisma.payment.count({
    where: {
      consumerId: req.user.id,
      createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) }, // Last hour
    },
  });

  if (recentPayments > 5) {
    throw new Error('Payment velocity limit exceeded');
  }
}

// Stripe Radar (built-in fraud protection)
// Enable via Stripe Dashboard - no code needed
// Automatically blocks suspicious transactions
```

---

## 11. Acceptance Criteria

### AC-01: Payment Intent Creation

**Given** a consumer with a confirmed booking
**When** they proceed to payment
**Then**:
- [ ] PaymentIntent is created with correct amount
- [ ] Platform fee is calculated (2.5% processing + 20% if new customer)
- [ ] Client secret is returned for Stripe Elements
- [ ] Payment record is created with PENDING status
- [ ] Idempotency key prevents duplicate charges on retry

### AC-02: Payment Confirmation

**Given** a PaymentIntent with client secret
**When** consumer submits payment via Stripe Elements
**Then**:
- [ ] Payment is processed through Stripe
- [ ] Webhook receives `payment_intent.succeeded`
- [ ] Payment status updates to SUCCEEDED
- [ ] Booking status updates to CONFIRMED
- [ ] Transfer to provider's connected account is initiated
- [ ] Customer-provider relationship is recorded (if new)

### AC-03: New Customer Detection

**Given** a consumer and a provider
**When** checking if customer is new
**Then**:
- [ ] Returns TRUE if no prior successful bookings exist
- [ ] Returns FALSE if any prior successful booking exists
- [ ] 20% commission is only charged on new customers
- [ ] Relationship is recorded after first successful payment

### AC-04: Provider Onboarding

**Given** a provider without a Stripe account
**When** they start onboarding
**Then**:
- [ ] Express account is created in Stripe
- [ ] Onboarding URL redirects to Stripe-hosted form
- [ ] Return URL brings provider back to platform
- [ ] Account status is tracked (ONBOARDING -> ACTIVE)
- [ ] Webhook updates account status on changes

### AC-05: Refund Processing

**Given** a successful payment
**When** a refund is requested
**Then**:
- [ ] Full or partial refund is processed via Stripe
- [ ] Platform fee is refunded proportionally
- [ ] Transfer to provider is reversed proportionally
- [ ] Payment status updates to REFUNDED or PARTIALLY_REFUNDED
- [ ] Commission records are updated

### AC-06: Payout Tracking

**Given** a provider with connected account
**When** viewing payout history
**Then**:
- [ ] Available balance is shown correctly
- [ ] Pending balance is shown correctly
- [ ] Payout history includes all payouts with status
- [ ] Failed payouts show error reason

### AC-07: Webhook Reliability

**Given** Stripe sends a webhook
**When** processing the event
**Then**:
- [ ] Signature is verified before processing
- [ ] Duplicate events are handled idempotently
- [ ] Failed processing returns 500 for retry
- [ ] Successful processing returns 200

### AC-08: Fee Transparency

**Given** a consumer viewing payment details
**When** displayed before and after payment
**Then**:
- [ ] Total charge amount is clearly shown
- [ ] Service amount equals provider's listed price
- [ ] No hidden fees are added to consumer

**Given** a provider viewing their earnings
**When** displayed on dashboard
**Then**:
- [ ] Gross earnings are shown
- [ ] Platform fee breakdown is clear (processing + commission)
- [ ] Net earnings after fees are shown
- [ ] New vs repeat customer payments are labeled

### AC-09: Error Handling

**Given** a payment fails
**When** Stripe returns an error
**Then**:
- [ ] Consumer sees clear error message
- [ ] Payment status updates to FAILED
- [ ] Failure reason is logged
- [ ] Consumer can retry payment
- [ ] Booking is not confirmed

### AC-10: Security Compliance

**Given** the payment system
**When** audited for security
**Then**:
- [ ] No raw card data is stored on Whereto servers
- [ ] All Stripe API calls use HTTPS
- [ ] Webhook signatures are verified
- [ ] Idempotency keys prevent duplicate charges
- [ ] Rate limiting prevents abuse
- [ ] All payment actions are audit logged

---

## Appendix A: Environment Variables

```bash
# Stripe Keys
STRIPE_SECRET_KEY=sk_live_xxx          # Or sk_test_xxx for testing
STRIPE_PUBLISHABLE_KEY=pk_live_xxx     # Or pk_test_xxx for testing
STRIPE_WEBHOOK_SECRET=whsec_xxx        # From Stripe Dashboard

# Platform Configuration
PLATFORM_FEE_RATE=0.025                # 2.5% processing fee
NEW_CUSTOMER_COMMISSION_RATE=0.20      # 20% new customer commission

# URLs
APP_URL=https://whereto.app            # For return URLs
```

## Appendix B: Testing

```typescript
// Use Stripe test mode for development
// Test card numbers: https://stripe.com/docs/testing

// Successful payment
const TEST_CARD_SUCCESS = '4242424242424242';

// Payment requires authentication
const TEST_CARD_3DS = '4000002500003155';

// Payment declined
const TEST_CARD_DECLINED = '4000000000000002';

// Test webhook events via Stripe CLI
// stripe listen --forward-to localhost:3000/stripe/webhook
```

---

*Document Version: 1.0*
*Last Updated: February 4, 2026*
*Author: Whereto Engineering Team*
