# Booking Domain - Technical Specification

> Implementation-ready specification for the booking system in Whereto, a multi-service local booking platform.

**Version:** 1.0
**Date:** February 4, 2026
**Status:** Draft

---

## Table of Contents

1. [Overview](#1-overview)
2. [Database Schema](#2-database-schema)
3. [API Endpoints](#3-api-endpoints)
4. [Frontend Components](#4-frontend-components)
5. [Availability Algorithm](#5-availability-algorithm)
6. [Booking State Machine](#6-booking-state-machine)
7. [Double-Booking Prevention](#7-double-booking-prevention)
8. [Cancellation Policy](#8-cancellation-policy)
9. [Acceptance Criteria](#9-acceptance-criteria)

---

## 1. Overview

### Purpose

The Booking domain handles all appointment scheduling between Consumers and Providers. It manages the complete lifecycle from slot discovery through completion, including rescheduling and cancellations.

### Key Actors

- **Consumer**: Books appointments for services
- **Provider**: Business offering services (salon, mechanic, etc.)
- **Staff**: Individual service provider within a Provider business
- **System**: Automated processes (reminders, no-show marking)

### Dependencies

- **User Domain**: Authentication, user profiles
- **Provider Domain**: Provider/Staff details, business hours
- **Service Domain**: Service definitions, durations, pricing
- **Payment Domain**: Payment processing, refunds

---

## 2. Database Schema

### 2.1 Enums

```prisma
enum BookingStatus {
  PENDING      // Awaiting provider confirmation (if required)
  CONFIRMED    // Confirmed, awaiting appointment time
  IN_PROGRESS  // Service currently being performed
  COMPLETED    // Service finished successfully
  CANCELLED    // Cancelled by consumer or provider
  NO_SHOW      // Consumer did not show up
  EXPIRED      // Pending booking not confirmed in time
}

enum CancellationInitiator {
  CONSUMER
  PROVIDER
  SYSTEM
}

enum PaymentStatus {
  PENDING
  AUTHORIZED
  CAPTURED
  PARTIALLY_REFUNDED
  REFUNDED
  FAILED
}
```

### 2.2 Booking Table

```prisma
model Booking {
  id                String         @id @default(cuid())

  // Relationships
  consumerId        String
  consumer          User           @relation("ConsumerBookings", fields: [consumerId], references: [id])

  providerId        String
  provider          Provider       @relation(fields: [providerId], references: [id])

  staffId           String?        // Optional - specific staff member
  staff             Staff?         @relation(fields: [staffId], references: [id])

  // Booking Details
  status            BookingStatus  @default(PENDING)
  bookingNumber     String         @unique // Human-readable: WTO-2026-ABC123

  // Time
  scheduledAt       DateTime       // Appointment start time
  endTime           DateTime       // Calculated: scheduledAt + total duration
  timezone          String         @default("UTC")

  // Pricing
  subtotal          Decimal        @db.Decimal(10, 2)
  taxAmount         Decimal        @db.Decimal(10, 2)
  discountAmount    Decimal        @db.Decimal(10, 2) @default(0)
  totalAmount       Decimal        @db.Decimal(10, 2)
  currency          String         @default("USD")

  // Payment
  paymentStatus     PaymentStatus  @default(PENDING)
  paymentIntentId   String?        // Stripe PaymentIntent ID
  depositAmount     Decimal?       @db.Decimal(10, 2)
  depositPaidAt     DateTime?

  // Consumer Details (snapshot at booking time)
  consumerName      String
  consumerEmail     String
  consumerPhone     String?

  // Notes
  consumerNotes     String?        @db.Text // Special requests
  providerNotes     String?        @db.Text // Internal notes

  // Metadata
  source            String         @default("web") // web, ios, android, api
  ipAddress         String?
  userAgent         String?

  // Confirmation
  requiresConfirmation Boolean     @default(false)
  confirmedAt       DateTime?
  confirmedBy       String?        // Staff user ID who confirmed

  // Reminders
  reminder24hSent   Boolean        @default(false)
  reminder2hSent    Boolean        @default(false)

  // Timestamps
  createdAt         DateTime       @default(now())
  updatedAt         DateTime       @updatedAt

  // Relations
  services          BookingService[]
  history           BookingHistory[]
  cancellation      BookingCancellation?

  // Indexes
  @@index([consumerId])
  @@index([providerId])
  @@index([staffId])
  @@index([status])
  @@index([scheduledAt])
  @@index([createdAt])
  @@index([providerId, scheduledAt])
  @@index([staffId, scheduledAt])
}
```

### 2.3 BookingService Table

```prisma
model BookingService {
  id              String    @id @default(cuid())

  bookingId       String
  booking         Booking   @relation(fields: [bookingId], references: [id], onDelete: Cascade)

  serviceId       String
  service         Service   @relation(fields: [serviceId], references: [id])

  // Snapshot at booking time (prices may change)
  serviceName     String
  duration        Int       // Minutes
  price           Decimal   @db.Decimal(10, 2)

  // Optional: specific staff for this service
  staffId         String?
  staff           Staff?    @relation(fields: [staffId], references: [id])

  // Order in the booking
  sequence        Int       @default(0)

  createdAt       DateTime  @default(now())

  @@index([bookingId])
  @@index([serviceId])
}
```

### 2.4 BookingHistory Table (Audit Log)

```prisma
model BookingHistory {
  id              String        @id @default(cuid())

  bookingId       String
  booking         Booking       @relation(fields: [bookingId], references: [id], onDelete: Cascade)

  // Change Details
  fromStatus      BookingStatus?
  toStatus        BookingStatus?

  action          String        // created, confirmed, rescheduled, cancelled, etc.
  description     String?       @db.Text

  // Changed Fields (JSON for flexibility)
  changes         Json?         // { field: { from: x, to: y } }

  // Actor
  actorType       String        // consumer, provider, staff, system
  actorId         String?       // User ID if applicable
  actorName       String?

  // Context
  ipAddress       String?
  userAgent       String?

  createdAt       DateTime      @default(now())

  @@index([bookingId])
  @@index([createdAt])
}
```

### 2.5 BookingCancellation Table

```prisma
model BookingCancellation {
  id                  String                @id @default(cuid())

  bookingId           String                @unique
  booking             Booking               @relation(fields: [bookingId], references: [id], onDelete: Cascade)

  // Cancellation Details
  initiator           CancellationInitiator
  initiatorId         String?               // User ID

  reasonId            String?
  reason              CancellationReason?   @relation(fields: [reasonId], references: [id])

  customReason        String?               @db.Text

  // Refund Details
  refundAmount        Decimal?              @db.Decimal(10, 2)
  refundPercentage    Int?                  // 0-100
  refundStatus        String?               // pending, processed, declined
  refundProcessedAt   DateTime?
  refundId            String?               // Stripe Refund ID

  // Policy Applied
  withinFreeWindow    Boolean               @default(false)
  cancellationFee     Decimal?              @db.Decimal(10, 2)

  cancelledAt         DateTime              @default(now())

  @@index([initiator])
  @@index([cancelledAt])
}
```

### 2.6 CancellationReason Table

```prisma
model CancellationReason {
  id              String    @id @default(cuid())

  // Reason Details
  code            String    @unique // e.g., "SCHEDULE_CONFLICT", "FOUND_ALTERNATIVE"
  label           String    // Display text
  description     String?

  // Categorization
  initiatorType   CancellationInitiator // Who can use this reason
  isActive        Boolean   @default(true)
  sortOrder       Int       @default(0)

  // Settings
  requiresNote    Boolean   @default(false)

  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  cancellations   BookingCancellation[]

  @@index([initiatorType, isActive])
}
```

### 2.7 SlotLock Table (Temporary Holds)

```prisma
model SlotLock {
  id              String    @id @default(cuid())

  providerId      String
  staffId         String?

  startTime       DateTime
  endTime         DateTime

  // Lock Owner
  sessionId       String    // Browser session or user ID
  userId          String?

  // Expiry
  expiresAt       DateTime

  createdAt       DateTime  @default(now())

  @@unique([providerId, staffId, startTime, endTime])
  @@index([expiresAt])
  @@index([providerId, startTime, endTime])
}
```

---

## 3. API Endpoints

### 3.1 Consumer Endpoints

#### GET /bookings

Get consumer's bookings with filtering and pagination.

**Authorization:** Consumer (own bookings only)

**Query Parameters:**
```typescript
interface GetBookingsQuery {
  status?: BookingStatus | BookingStatus[];  // Filter by status
  from?: string;      // ISO date - bookings from this date
  to?: string;        // ISO date - bookings until this date
  page?: number;      // Default: 1
  limit?: number;     // Default: 20, Max: 100
  sort?: 'scheduledAt' | 'createdAt';  // Default: scheduledAt
  order?: 'asc' | 'desc';  // Default: desc
}
```

**Response: 200 OK**
```typescript
interface BookingsResponse {
  data: BookingSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface BookingSummary {
  id: string;
  bookingNumber: string;
  status: BookingStatus;
  scheduledAt: string;  // ISO datetime
  endTime: string;
  provider: {
    id: string;
    name: string;
    address: string;
    imageUrl?: string;
  };
  services: {
    name: string;
    duration: number;
    price: number;
  }[];
  totalAmount: number;
  currency: string;
}
```

**Error Codes:**
- `401 Unauthorized` - Not authenticated
- `400 Bad Request` - Invalid query parameters

---

#### GET /bookings/:id

Get single booking details.

**Authorization:** Consumer (own booking) or Provider (their booking)

**Response: 200 OK**
```typescript
interface BookingDetail {
  id: string;
  bookingNumber: string;
  status: BookingStatus;

  scheduledAt: string;
  endTime: string;
  timezone: string;

  provider: {
    id: string;
    name: string;
    address: string;
    phone: string;
    imageUrl?: string;
    coordinates?: { lat: number; lng: number };
  };

  staff?: {
    id: string;
    name: string;
    imageUrl?: string;
  };

  services: {
    id: string;
    name: string;
    duration: number;
    price: number;
  }[];

  pricing: {
    subtotal: number;
    tax: number;
    discount: number;
    total: number;
    currency: string;
    depositPaid?: number;
    balanceDue?: number;
  };

  paymentStatus: PaymentStatus;

  consumerNotes?: string;

  // Only for provider view
  providerNotes?: string;

  // Cancellation policy info
  cancellationPolicy: {
    freeUntil: string;      // ISO datetime
    feeAfter: number;       // Percentage or fixed amount
    feeType: 'percentage' | 'fixed';
  };

  // Status history (last 5)
  recentHistory: {
    action: string;
    timestamp: string;
    actor: string;
  }[];

  createdAt: string;
  updatedAt: string;
}
```

**Error Codes:**
- `401 Unauthorized` - Not authenticated
- `403 Forbidden` - Not your booking
- `404 Not Found` - Booking doesn't exist

---

#### POST /bookings

Create a new booking.

**Authorization:** Consumer (authenticated)

**Request Body:**
```typescript
interface CreateBookingRequest {
  providerId: string;
  staffId?: string;           // Optional specific staff

  services: {
    serviceId: string;
    staffId?: string;         // Per-service staff override
  }[];

  scheduledAt: string;        // ISO datetime
  timezone?: string;          // Default: provider's timezone

  consumerNotes?: string;

  // Payment
  paymentMethodId?: string;   // Stripe payment method
  savePaymentMethod?: boolean;

  // Slot lock (prevents race conditions)
  slotLockId?: string;
}
```

**Validation Rules:**
- `providerId` must exist and be active
- `staffId` must belong to provider (if specified)
- All `serviceId` values must exist and be active for provider
- `scheduledAt` must be in the future (minimum 1 hour ahead)
- `scheduledAt` must be within provider's booking window (e.g., max 60 days)
- Slot must be available (no conflicts)
- Total duration must fit within business hours

**Response: 201 Created**
```typescript
interface CreateBookingResponse {
  booking: BookingDetail;
  payment?: {
    clientSecret: string;     // For Stripe confirmation
    requiresAction: boolean;
  };
}
```

**Error Codes:**
- `400 Bad Request` - Validation errors
- `401 Unauthorized` - Not authenticated
- `404 Not Found` - Provider/service not found
- `409 Conflict` - Slot no longer available
- `422 Unprocessable Entity` - Payment failed

**Error Response Example:**
```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "The requested time slot is no longer available",
    "details": {
      "suggestedSlots": [
        "2026-02-05T10:00:00Z",
        "2026-02-05T11:00:00Z"
      ]
    }
  }
}
```

---

#### PUT /bookings/:id

Reschedule a booking (consumer).

**Authorization:** Consumer (own booking)

**Request Body:**
```typescript
interface RescheduleBookingRequest {
  scheduledAt: string;        // New ISO datetime
  staffId?: string;           // Optional staff change
  slotLockId?: string;        // Slot lock token
}
```

**Validation Rules:**
- Booking must be in `PENDING` or `CONFIRMED` status
- New time must be in the future
- Must be within rescheduling window (configurable per provider)
- New slot must be available

**Response: 200 OK**
```typescript
interface RescheduleResponse {
  booking: BookingDetail;
  previousTime: string;
  rescheduleFee?: number;     // If applicable
}
```

**Error Codes:**
- `400 Bad Request` - Invalid new time
- `403 Forbidden` - Outside reschedule window
- `404 Not Found` - Booking not found
- `409 Conflict` - New slot unavailable

---

#### DELETE /bookings/:id

Cancel a booking (consumer).

**Authorization:** Consumer (own booking)

**Query Parameters:**
```typescript
interface CancelBookingQuery {
  reasonId?: string;
  customReason?: string;
}
```

**Validation Rules:**
- Booking must be in `PENDING` or `CONFIRMED` status
- Cannot cancel completed or already cancelled bookings

**Response: 200 OK**
```typescript
interface CancelResponse {
  booking: {
    id: string;
    bookingNumber: string;
    status: 'CANCELLED';
  };
  refund?: {
    amount: number;
    currency: string;
    status: 'pending' | 'processed';
    estimatedDate?: string;
  };
  cancellationFee?: number;
}
```

**Error Codes:**
- `400 Bad Request` - Cannot cancel this booking
- `404 Not Found` - Booking not found

---

### 3.2 Provider Endpoints

#### GET /providers/:id/bookings

Get provider's bookings (for dashboard/calendar).

**Authorization:** Provider staff with booking access

**Query Parameters:**
```typescript
interface ProviderBookingsQuery {
  date?: string;          // Single date (YYYY-MM-DD)
  from?: string;          // Range start
  to?: string;            // Range end
  staffId?: string;       // Filter by staff
  status?: BookingStatus[];
  page?: number;
  limit?: number;
}
```

**Response: 200 OK**
```typescript
interface ProviderBookingsResponse {
  data: ProviderBookingItem[];
  pagination: { /* ... */ };
  summary: {
    total: number;
    byStatus: Record<BookingStatus, number>;
    revenue: {
      expected: number;
      collected: number;
    };
  };
}

interface ProviderBookingItem {
  id: string;
  bookingNumber: string;
  status: BookingStatus;
  scheduledAt: string;
  endTime: string;

  consumer: {
    id: string;
    name: string;
    phone?: string;
    email: string;
    isNewCustomer: boolean;
    previousBookings: number;
  };

  staff?: {
    id: string;
    name: string;
  };

  services: {
    name: string;
    duration: number;
  }[];

  totalAmount: number;
  paymentStatus: PaymentStatus;

  consumerNotes?: string;
  providerNotes?: string;
}
```

---

#### PUT /bookings/:id/status

Update booking status (provider action).

**Authorization:** Provider staff with booking management

**Request Body:**
```typescript
interface UpdateStatusRequest {
  status: 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
  notes?: string;

  // For cancellation
  cancellationReasonId?: string;
  customCancellationReason?: string;

  // For completion
  actualEndTime?: string;     // If different from scheduled
  tipAmount?: number;
}
```

**Valid Transitions:**
- `PENDING` -> `CONFIRMED` | `CANCELLED`
- `CONFIRMED` -> `IN_PROGRESS` | `CANCELLED` | `NO_SHOW`
- `IN_PROGRESS` -> `COMPLETED`

**Response: 200 OK**
```typescript
interface UpdateStatusResponse {
  booking: ProviderBookingItem;
  previousStatus: BookingStatus;
  sideEffects: {
    notificationSent: boolean;
    paymentCaptured?: boolean;
    refundInitiated?: boolean;
  };
}
```

**Error Codes:**
- `400 Bad Request` - Invalid status transition
- `403 Forbidden` - Not authorized
- `404 Not Found` - Booking not found

---

### 3.3 Availability Endpoints

#### GET /availability/:providerId

Get available slots for a provider.

**Authorization:** Public (no auth required)

**Query Parameters:**
```typescript
interface AvailabilityQuery {
  date: string;             // YYYY-MM-DD (required)
  serviceIds: string[];     // Services to book (required)
  staffId?: string;         // Specific staff (optional)
  timezone?: string;        // Consumer's timezone
}
```

**Response: 200 OK**
```typescript
interface AvailabilityResponse {
  date: string;
  timezone: string;
  totalDuration: number;    // Combined service duration in minutes

  slots: TimeSlot[];

  nextAvailableDate?: string;  // If no slots today

  staff?: {
    id: string;
    name: string;
    imageUrl?: string;
  }[];  // Available staff for any-staff booking
}

interface TimeSlot {
  startTime: string;        // ISO datetime
  endTime: string;
  available: boolean;
  staffId?: string;         // If staff-specific
  staffName?: string;

  // Pricing may vary by time
  price?: number;
  isPeakTime?: boolean;
}
```

**Error Codes:**
- `400 Bad Request` - Missing required params
- `404 Not Found` - Provider not found

---

#### GET /availability/:providerId/:staffId

Get available slots for specific staff member.

**Authorization:** Public

**Query Parameters:** Same as above (minus staffId)

**Response:** Same structure as above, filtered to specific staff

---

#### POST /availability/lock

Temporarily lock a slot during booking flow.

**Authorization:** Consumer (authenticated)

**Request Body:**
```typescript
interface LockSlotRequest {
  providerId: string;
  staffId?: string;
  startTime: string;
  endTime: string;
  serviceIds: string[];
}
```

**Response: 200 OK**
```typescript
interface LockSlotResponse {
  lockId: string;
  expiresAt: string;        // Usually 10 minutes
  slot: TimeSlot;
}
```

**Error Codes:**
- `409 Conflict` - Slot already locked or booked

---

## 4. Frontend Components

### 4.1 BookingFlow (Multi-Step)

```typescript
// components/booking/BookingFlow.tsx

interface BookingFlowProps {
  providerId: string;
  initialServiceId?: string;  // Pre-selected service
  onComplete: (booking: Booking) => void;
  onCancel: () => void;
}

interface BookingFlowState {
  step: 'services' | 'date' | 'time' | 'confirm';
  selectedServices: Service[];
  selectedDate: Date | null;
  selectedSlot: TimeSlot | null;
  selectedStaff: Staff | null;
  slotLock: SlotLock | null;
  consumerNotes: string;
  isLoading: boolean;
  error: string | null;
}
```

**Step 1: ServiceSelection**
```typescript
// components/booking/steps/ServiceSelection.tsx

interface ServiceSelectionProps {
  providerId: string;
  selectedServices: Service[];
  onServicesChange: (services: Service[]) => void;
  onNext: () => void;
}

// Features:
// - Service list with prices and durations
// - Multi-select with running total
// - Category grouping
// - Search/filter
// - "Popular" or "Recommended" badges
```

**Step 2: DateSelection**
```typescript
// components/booking/steps/DateSelection.tsx

interface DateSelectionProps {
  providerId: string;
  services: Service[];
  selectedDate: Date | null;
  onDateChange: (date: Date) => void;
  onBack: () => void;
  onNext: () => void;
}

// Features:
// - Calendar view (current month + next)
// - Disabled dates (no availability, past, too far future)
// - Highlight dates with good availability
// - Mobile-friendly date picker
```

**Step 3: TimeSelection**
```typescript
// components/booking/steps/TimeSelection.tsx

interface TimeSelectionProps {
  providerId: string;
  services: Service[];
  date: Date;
  selectedSlot: TimeSlot | null;
  selectedStaff: Staff | null;
  onSlotChange: (slot: TimeSlot, staff?: Staff) => void;
  onBack: () => void;
  onNext: () => void;
}

// Features:
// - Time slot grid (morning, afternoon, evening sections)
// - Staff selection (if multiple available)
// - "Any available" option
// - Real-time availability updates
// - Slot locking on selection
// - Loading states during lock
```

**Step 4: BookingConfirmation**
```typescript
// components/booking/steps/BookingConfirmation.tsx

interface BookingConfirmationProps {
  provider: Provider;
  services: Service[];
  slot: TimeSlot;
  staff?: Staff;
  consumerNotes: string;
  onNotesChange: (notes: string) => void;
  onBack: () => void;
  onConfirm: () => void;
  isProcessing: boolean;
}

// Features:
// - Summary of all selections
// - Price breakdown (subtotal, tax, total)
// - Cancellation policy display
// - Consumer notes input
// - Payment method selection
// - Terms acceptance checkbox
// - Confirm button with loading state
```

### 4.2 BookingConfirmationPage

```typescript
// components/booking/BookingConfirmationPage.tsx

interface BookingConfirmationPageProps {
  bookingId: string;
}

// Shown after successful booking
// Features:
// - Success animation/icon
// - Booking number prominently displayed
// - Appointment details summary
// - Add to calendar buttons (Google, Apple, Outlook)
// - Directions button (opens maps)
// - "View My Bookings" link
// - Share booking option
```

### 4.3 BookingDetails

```typescript
// components/booking/BookingDetails.tsx

interface BookingDetailsProps {
  bookingId: string;
  onReschedule?: () => void;
  onCancel?: () => void;
}

// Features:
// - Full booking information
// - Status badge with color coding
// - Provider card with contact info
// - Service list with prices
// - Map with provider location
// - Action buttons (reschedule, cancel, contact)
// - Status timeline/history
// - Receipt download
```

### 4.4 BookingList (Consumer View)

```typescript
// components/booking/BookingList.tsx

interface BookingListProps {
  filter: 'upcoming' | 'past' | 'cancelled';
}

// Features:
// - Tab navigation (Upcoming | Past | Cancelled)
// - Booking cards with key info
// - Quick actions (view, reschedule, cancel, rebook)
// - Empty states for each tab
// - Pull-to-refresh (mobile)
// - Infinite scroll pagination
// - Search by provider or service
```

### 4.5 BookingCalendar (Provider View)

```typescript
// components/provider/BookingCalendar.tsx

interface BookingCalendarProps {
  providerId: string;
  staffFilter?: string[];
  onBookingClick: (booking: Booking) => void;
  onSlotClick: (slot: TimeSlot) => void;  // For manual booking
}

// Features:
// - Day/Week/Month view toggle
// - Staff filter (show all or specific)
// - Color coding by status
// - Drag to reschedule (week/day view)
// - Click to view details
// - Quick status update
// - Export to CSV
// - Print view
```

### 4.6 RescheduleModal

```typescript
// components/booking/RescheduleModal.tsx

interface RescheduleModalProps {
  booking: Booking;
  isOpen: boolean;
  onClose: () => void;
  onReschedule: (newTime: Date) => Promise<void>;
}

// Features:
// - Current booking summary
// - Date picker (restricted to allowed range)
// - Time slot selection
// - Fee warning if applicable
// - Confirmation step
// - Loading/error states
```

### 4.7 CancelModal

```typescript
// components/booking/CancelModal.tsx

interface CancelModalProps {
  booking: Booking;
  isOpen: boolean;
  onClose: () => void;
  onCancel: (reason: CancellationReason, notes?: string) => Promise<void>;
}

// Features:
// - Booking summary
// - Reason selection (dropdown/radio)
// - Optional notes field
// - Refund info display
// - Fee warning if outside free window
// - Two-step confirmation
// - Processing state
```

---

## 5. Availability Algorithm

### 5.1 Overview

The availability algorithm calculates bookable time slots considering:
- Provider business hours
- Staff schedules and time off
- Existing bookings
- Buffer time between appointments
- Service durations
- Booking lead time requirements
- Maximum advance booking window

### 5.2 Data Structures

```typescript
interface AvailabilityContext {
  providerId: string;
  staffId?: string;           // null = any available staff
  date: Date;
  services: Service[];
  totalDuration: number;      // Sum of service durations
  bufferBefore: number;       // Minutes before (default: 0)
  bufferAfter: number;        // Minutes after (default: 15)
}

interface BusinessHours {
  dayOfWeek: number;          // 0=Sunday, 6=Saturday
  openTime: string;           // "09:00"
  closeTime: string;          // "18:00"
  breakStart?: string;        // "12:00"
  breakEnd?: string;          // "13:00"
}

interface ExistingBooking {
  id: string;
  staffId: string;
  startTime: Date;
  endTime: Date;
  bufferAfter: number;
}

interface StaffSchedule {
  staffId: string;
  date: Date;
  available: boolean;
  customHours?: {
    start: string;
    end: string;
  };
  breaks: {
    start: string;
    end: string;
  }[];
}

interface SlotLock {
  id: string;
  staffId?: string;
  startTime: Date;
  endTime: Date;
  expiresAt: Date;
}
```

### 5.3 Algorithm Pseudocode

```typescript
async function getAvailableSlots(ctx: AvailabilityContext): Promise<TimeSlot[]> {
  // Step 1: Validate inputs
  validateContext(ctx);

  // Step 2: Get business hours for the date
  const businessHours = await getBusinessHours(ctx.providerId, ctx.date);
  if (!businessHours || !businessHours.isOpen) {
    return []; // Closed on this day
  }

  // Step 3: Get staff availability
  const staffList = ctx.staffId
    ? [await getStaff(ctx.staffId)]
    : await getAvailableStaff(ctx.providerId, ctx.date, ctx.services);

  if (staffList.length === 0) {
    return []; // No staff available
  }

  // Step 4: Get existing bookings and locks for all relevant staff
  const staffIds = staffList.map(s => s.id);
  const [existingBookings, activeLocks] = await Promise.all([
    getBookingsForDate(ctx.providerId, staffIds, ctx.date),
    getActiveSlotLocks(ctx.providerId, staffIds, ctx.date)
  ]);

  // Step 5: Generate all possible slots
  const slots: TimeSlot[] = [];
  const slotInterval = 15; // 15-minute intervals

  for (const staff of staffList) {
    const staffSchedule = await getStaffSchedule(staff.id, ctx.date);
    if (!staffSchedule.available) continue;

    // Get working hours (custom or default)
    const workStart = staffSchedule.customHours?.start || businessHours.openTime;
    const workEnd = staffSchedule.customHours?.end || businessHours.closeTime;

    // Generate time slots
    let currentTime = parseTime(ctx.date, workStart);
    const endOfDay = parseTime(ctx.date, workEnd);
    const minEndTime = subtractMinutes(endOfDay, ctx.totalDuration);

    while (currentTime <= minEndTime) {
      const slotEnd = addMinutes(currentTime, ctx.totalDuration);

      // Check if slot is valid
      const isValid = isSlotAvailable(
        currentTime,
        slotEnd,
        staff.id,
        existingBookings,
        activeLocks,
        staffSchedule.breaks,
        businessHours,
        ctx.bufferBefore,
        ctx.bufferAfter
      );

      if (isValid) {
        slots.push({
          startTime: currentTime.toISOString(),
          endTime: slotEnd.toISOString(),
          available: true,
          staffId: staff.id,
          staffName: staff.name
        });
      }

      // Move to next interval
      currentTime = addMinutes(currentTime, slotInterval);
    }
  }

  // Step 6: Deduplicate and sort
  const uniqueSlots = deduplicateSlots(slots);
  return uniqueSlots.sort((a, b) =>
    new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );
}

function isSlotAvailable(
  start: Date,
  end: Date,
  staffId: string,
  bookings: ExistingBooking[],
  locks: SlotLock[],
  breaks: Break[],
  businessHours: BusinessHours,
  bufferBefore: number,
  bufferAfter: number
): boolean {

  // Check 1: Within business hours
  const openTime = parseTime(start, businessHours.openTime);
  const closeTime = parseTime(start, businessHours.closeTime);

  if (start < openTime || end > closeTime) {
    return false;
  }

  // Check 2: Not during business break
  if (businessHours.breakStart && businessHours.breakEnd) {
    const breakStart = parseTime(start, businessHours.breakStart);
    const breakEnd = parseTime(start, businessHours.breakEnd);

    if (hasOverlap(start, end, breakStart, breakEnd)) {
      return false;
    }
  }

  // Check 3: Not during staff breaks
  for (const brk of breaks) {
    const breakStart = parseTime(start, brk.start);
    const breakEnd = parseTime(start, brk.end);

    if (hasOverlap(start, end, breakStart, breakEnd)) {
      return false;
    }
  }

  // Check 4: No conflicts with existing bookings (including buffer)
  const slotWithBuffer = {
    start: subtractMinutes(start, bufferBefore),
    end: addMinutes(end, bufferAfter)
  };

  for (const booking of bookings) {
    if (booking.staffId !== staffId) continue;

    const bookingWithBuffer = {
      start: booking.startTime,
      end: addMinutes(booking.endTime, booking.bufferAfter)
    };

    if (hasOverlap(
      slotWithBuffer.start,
      slotWithBuffer.end,
      bookingWithBuffer.start,
      bookingWithBuffer.end
    )) {
      return false;
    }
  }

  // Check 5: No active slot locks
  for (const lock of locks) {
    if (lock.staffId && lock.staffId !== staffId) continue;
    if (lock.expiresAt < new Date()) continue; // Expired

    if (hasOverlap(start, end, lock.startTime, lock.endTime)) {
      return false;
    }
  }

  // Check 6: Minimum booking lead time (e.g., 2 hours from now)
  const minLeadTime = addMinutes(new Date(), 120);
  if (start < minLeadTime) {
    return false;
  }

  return true;
}

function hasOverlap(start1: Date, end1: Date, start2: Date, end2: Date): boolean {
  return start1 < end2 && end1 > start2;
}

function deduplicateSlots(slots: TimeSlot[]): TimeSlot[] {
  // For "any staff" bookings, show each unique time once
  // with the first available staff
  const seen = new Map<string, TimeSlot>();

  for (const slot of slots) {
    const key = slot.startTime;
    if (!seen.has(key)) {
      seen.set(key, slot);
    }
  }

  return Array.from(seen.values());
}
```

### 5.4 Slot Locking Implementation

```typescript
async function lockSlot(request: LockSlotRequest): Promise<LockSlotResponse> {
  const { providerId, staffId, startTime, endTime, serviceIds } = request;

  // Transaction to prevent race conditions
  return await prisma.$transaction(async (tx) => {
    // Check if slot is still available
    const existingLock = await tx.slotLock.findFirst({
      where: {
        providerId,
        staffId: staffId || null,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        expiresAt: { gt: new Date() }
      }
    });

    if (existingLock) {
      throw new ConflictError('SLOT_ALREADY_LOCKED');
    }

    const existingBooking = await tx.booking.findFirst({
      where: {
        providerId,
        staffId: staffId || undefined,
        status: { in: ['PENDING', 'CONFIRMED'] },
        OR: [
          {
            scheduledAt: { lte: new Date(endTime) },
            endTime: { gt: new Date(startTime) }
          }
        ]
      }
    });

    if (existingBooking) {
      throw new ConflictError('SLOT_ALREADY_BOOKED');
    }

    // Create lock
    const lock = await tx.slotLock.create({
      data: {
        providerId,
        staffId,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        sessionId: request.sessionId,
        userId: request.userId,
        expiresAt: addMinutes(new Date(), 10) // 10 minute lock
      }
    });

    return {
      lockId: lock.id,
      expiresAt: lock.expiresAt.toISOString(),
      slot: {
        startTime,
        endTime,
        available: true,
        staffId
      }
    };
  });
}

// Cleanup job runs every minute
async function cleanupExpiredLocks(): Promise<void> {
  await prisma.slotLock.deleteMany({
    where: {
      expiresAt: { lt: new Date() }
    }
  });
}
```

---

## 6. Booking State Machine

### 6.1 State Diagram

```
                    ┌─────────────┐
                    │   PENDING   │
                    └──────┬──────┘
                           │
           ┌───────────────┼───────────────┐
           │               │               │
           ▼               ▼               ▼
    ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
    │  CONFIRMED  │ │  CANCELLED  │ │   EXPIRED   │
    └──────┬──────┘ └─────────────┘ └─────────────┘
           │
     ┌─────┴─────┬───────────────┐
     │           │               │
     ▼           ▼               ▼
┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│ IN_PROGRESS │ │  CANCELLED  │ │   NO_SHOW   │
└──────┬──────┘ └─────────────┘ └─────────────┘
       │
       ▼
┌─────────────┐
│  COMPLETED  │
└─────────────┘
```

### 6.2 Transition Rules

```typescript
interface StateTransition {
  from: BookingStatus;
  to: BookingStatus;
  allowedActors: ('consumer' | 'provider' | 'staff' | 'system')[];
  conditions?: string[];
  sideEffects: SideEffect[];
}

const transitions: StateTransition[] = [
  // From PENDING
  {
    from: 'PENDING',
    to: 'CONFIRMED',
    allowedActors: ['provider', 'staff', 'system'],
    conditions: ['within_confirmation_window'],
    sideEffects: [
      'SEND_CONFIRMATION_EMAIL',
      'SEND_CONFIRMATION_SMS',
      'CAPTURE_DEPOSIT_IF_REQUIRED',
      'CREATE_CALENDAR_EVENT'
    ]
  },
  {
    from: 'PENDING',
    to: 'CANCELLED',
    allowedActors: ['consumer', 'provider', 'staff', 'system'],
    sideEffects: [
      'SEND_CANCELLATION_EMAIL',
      'PROCESS_REFUND_IF_APPLICABLE',
      'RELEASE_SLOT'
    ]
  },
  {
    from: 'PENDING',
    to: 'EXPIRED',
    allowedActors: ['system'],
    conditions: ['confirmation_window_passed'],
    sideEffects: [
      'SEND_EXPIRY_NOTIFICATION',
      'RELEASE_SLOT',
      'REFUND_DEPOSIT'
    ]
  },

  // From CONFIRMED
  {
    from: 'CONFIRMED',
    to: 'IN_PROGRESS',
    allowedActors: ['provider', 'staff'],
    conditions: ['within_service_window'],
    sideEffects: []
  },
  {
    from: 'CONFIRMED',
    to: 'CANCELLED',
    allowedActors: ['consumer', 'provider', 'staff'],
    sideEffects: [
      'SEND_CANCELLATION_EMAIL',
      'CALCULATE_CANCELLATION_FEE',
      'PROCESS_REFUND',
      'UPDATE_CALENDAR'
    ]
  },
  {
    from: 'CONFIRMED',
    to: 'NO_SHOW',
    allowedActors: ['provider', 'staff', 'system'],
    conditions: ['past_appointment_time', 'grace_period_passed'],
    sideEffects: [
      'SEND_NO_SHOW_EMAIL',
      'CAPTURE_NO_SHOW_FEE',
      'UPDATE_CONSUMER_NO_SHOW_COUNT',
      'RELEASE_SLOT'
    ]
  },

  // From IN_PROGRESS
  {
    from: 'IN_PROGRESS',
    to: 'COMPLETED',
    allowedActors: ['provider', 'staff'],
    sideEffects: [
      'CAPTURE_REMAINING_PAYMENT',
      'SEND_RECEIPT',
      'REQUEST_REVIEW',
      'AWARD_LOYALTY_POINTS',
      'UPDATE_CONSUMER_VISIT_COUNT'
    ]
  }
];
```

### 6.3 Side Effect Handlers

```typescript
interface SideEffectHandler {
  execute(booking: Booking, context: TransitionContext): Promise<void>;
}

const sideEffectHandlers: Record<string, SideEffectHandler> = {
  SEND_CONFIRMATION_EMAIL: {
    async execute(booking, ctx) {
      await emailService.send({
        to: booking.consumerEmail,
        template: 'booking-confirmed',
        data: {
          bookingNumber: booking.bookingNumber,
          providerName: booking.provider.name,
          scheduledAt: formatDateTime(booking.scheduledAt, booking.timezone),
          services: booking.services.map(s => s.serviceName),
          address: booking.provider.address,
          cancellationPolicy: getCancellationPolicy(booking)
        }
      });
    }
  },

  SEND_CONFIRMATION_SMS: {
    async execute(booking, ctx) {
      if (!booking.consumerPhone) return;

      await smsService.send({
        to: booking.consumerPhone,
        message: `Your booking ${booking.bookingNumber} at ${booking.provider.name} is confirmed for ${formatDateTime(booking.scheduledAt)}. Reply HELP for options.`
      });
    }
  },

  PROCESS_REFUND: {
    async execute(booking, ctx) {
      if (booking.paymentStatus !== 'CAPTURED') return;

      const policy = getCancellationPolicy(booking);
      const refundAmount = calculateRefund(booking, policy);

      if (refundAmount > 0) {
        const refund = await stripeService.createRefund({
          paymentIntent: booking.paymentIntentId,
          amount: toStripeAmount(refundAmount)
        });

        await prisma.bookingCancellation.update({
          where: { bookingId: booking.id },
          data: {
            refundAmount,
            refundId: refund.id,
            refundStatus: 'processed',
            refundProcessedAt: new Date()
          }
        });
      }
    }
  },

  CAPTURE_NO_SHOW_FEE: {
    async execute(booking, ctx) {
      const policy = booking.provider.cancellationPolicy;
      const noShowFee = policy.noShowFeePercentage * booking.totalAmount / 100;

      if (booking.paymentIntentId) {
        // Card on file - capture the fee
        await stripeService.capturePaymentIntent({
          paymentIntent: booking.paymentIntentId,
          amount: toStripeAmount(noShowFee)
        });
      }

      // Update no-show count for fraud prevention
      await prisma.user.update({
        where: { id: booking.consumerId },
        data: { noShowCount: { increment: 1 } }
      });
    }
  },

  REQUEST_REVIEW: {
    async execute(booking, ctx) {
      // Schedule review request for 2 hours after completion
      await queueService.schedule('send-review-request', {
        bookingId: booking.id,
        consumerId: booking.consumerId,
        providerId: booking.providerId
      }, { delay: 2 * 60 * 60 * 1000 }); // 2 hours
    }
  },

  AWARD_LOYALTY_POINTS: {
    async execute(booking, ctx) {
      const points = Math.floor(booking.totalAmount); // 1 point per dollar

      await loyaltyService.awardPoints({
        userId: booking.consumerId,
        providerId: booking.providerId,
        points,
        reason: `Booking ${booking.bookingNumber}`,
        referenceId: booking.id
      });
    }
  }
};
```

---

## 7. Double-Booking Prevention

### 7.1 Database-Level Constraints

```sql
-- PostgreSQL constraint to prevent overlapping bookings
ALTER TABLE "Booking" ADD CONSTRAINT "no_overlapping_bookings"
EXCLUDE USING GIST (
  "staffId" WITH =,
  tstzrange("scheduledAt", "endTime", '[)') WITH &&
)
WHERE ("status" IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS'));

-- Index for efficient overlap checking
CREATE INDEX "idx_booking_staff_timerange" ON "Booking"
USING GIST ("staffId", tstzrange("scheduledAt", "endTime", '[)'))
WHERE "status" IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS');
```

### 7.2 Application-Level Locking

```typescript
async function createBookingWithLocking(
  request: CreateBookingRequest
): Promise<Booking> {
  const lockKey = `booking:${request.providerId}:${request.staffId || 'any'}:${request.scheduledAt}`;

  // Distributed lock using Redis
  const lock = await redlock.acquire([lockKey], 5000); // 5 second lock

  try {
    return await prisma.$transaction(async (tx) => {
      // Verify slot lock is still valid (if provided)
      if (request.slotLockId) {
        const slotLock = await tx.slotLock.findUnique({
          where: { id: request.slotLockId }
        });

        if (!slotLock || slotLock.expiresAt < new Date()) {
          throw new ConflictError('SLOT_LOCK_EXPIRED');
        }
      }

      // Double-check availability within transaction
      const conflictingBooking = await tx.booking.findFirst({
        where: {
          providerId: request.providerId,
          staffId: request.staffId,
          status: { in: ['PENDING', 'CONFIRMED', 'IN_PROGRESS'] },
          scheduledAt: { lt: request.endTime },
          endTime: { gt: request.scheduledAt }
        }
      });

      if (conflictingBooking) {
        throw new ConflictError('SLOT_UNAVAILABLE', {
          conflictWith: conflictingBooking.bookingNumber
        });
      }

      // Create the booking
      const booking = await tx.booking.create({
        data: {
          // ... booking data
        }
      });

      // Delete the slot lock
      if (request.slotLockId) {
        await tx.slotLock.delete({
          where: { id: request.slotLockId }
        });
      }

      return booking;
    }, {
      isolationLevel: 'Serializable' // Strongest isolation
    });

  } finally {
    await lock.release();
  }
}
```

### 7.3 Optimistic Concurrency with Version

```typescript
// Alternative: Optimistic locking with version column
async function rescheduleWithOptimisticLock(
  bookingId: string,
  newTime: Date,
  expectedVersion: number
): Promise<Booking> {
  const result = await prisma.booking.updateMany({
    where: {
      id: bookingId,
      version: expectedVersion,
      status: { in: ['PENDING', 'CONFIRMED'] }
    },
    data: {
      scheduledAt: newTime,
      endTime: addMinutes(newTime, totalDuration),
      version: { increment: 1 },
      updatedAt: new Date()
    }
  });

  if (result.count === 0) {
    // Either booking not found, wrong version, or wrong status
    const current = await prisma.booking.findUnique({
      where: { id: bookingId }
    });

    if (!current) {
      throw new NotFoundError('BOOKING_NOT_FOUND');
    }
    if (current.version !== expectedVersion) {
      throw new ConflictError('BOOKING_MODIFIED', {
        currentVersion: current.version
      });
    }
    throw new BadRequestError('INVALID_STATUS');
  }

  return prisma.booking.findUnique({ where: { id: bookingId } });
}
```

### 7.4 Race Condition Handling Flow

```typescript
// Frontend handling of concurrent booking attempts
async function handleBookingSubmit(bookingData: BookingData) {
  try {
    const booking = await api.createBooking(bookingData);
    router.push(`/bookings/${booking.id}/confirmed`);
  } catch (error) {
    if (error.code === 'SLOT_UNAVAILABLE') {
      // Refresh availability and show message
      await refreshAvailability(bookingData.date);
      showToast({
        type: 'warning',
        message: 'This slot was just booked. Please select another time.',
        suggestedSlots: error.details?.suggestedSlots
      });
    } else if (error.code === 'SLOT_LOCK_EXPIRED') {
      // Re-lock and retry
      const newLock = await api.lockSlot(bookingData);
      bookingData.slotLockId = newLock.lockId;
      return handleBookingSubmit(bookingData);
    } else {
      throw error;
    }
  }
}
```

---

## 8. Cancellation Policy

### 8.1 Policy Configuration

```typescript
interface CancellationPolicy {
  // Free cancellation window
  freeCancellationHours: number;    // e.g., 24 hours before

  // Fees after free window
  lateCancellationFee: {
    type: 'percentage' | 'fixed';
    value: number;                   // e.g., 50 (%) or 25 ($)
  };

  // Very late / no-show
  noShowFee: {
    type: 'percentage' | 'fixed';
    value: number;                   // e.g., 100 (%) or full amount
  };

  // Rescheduling
  freeRescheduleHours: number;       // e.g., 24 hours before
  maxReschedules: number;            // e.g., 2 per booking

  // Provider cancellation
  providerMustNotifyHours: number;   // e.g., 2 hours before
}

// Default policy
const defaultPolicy: CancellationPolicy = {
  freeCancellationHours: 24,
  lateCancellationFee: { type: 'percentage', value: 50 },
  noShowFee: { type: 'percentage', value: 100 },
  freeRescheduleHours: 24,
  maxReschedules: 2,
  providerMustNotifyHours: 2
};
```

### 8.2 Refund Calculation

```typescript
function calculateRefund(
  booking: Booking,
  policy: CancellationPolicy,
  cancelledAt: Date = new Date()
): RefundCalculation {
  const hoursUntilAppointment = differenceInHours(
    booking.scheduledAt,
    cancelledAt
  );

  const paidAmount = booking.depositAmount || booking.totalAmount;

  // Free cancellation window
  if (hoursUntilAppointment >= policy.freeCancellationHours) {
    return {
      refundAmount: paidAmount,
      refundPercentage: 100,
      cancellationFee: 0,
      reason: 'Within free cancellation window'
    };
  }

  // Late cancellation
  if (hoursUntilAppointment > 0) {
    const fee = policy.lateCancellationFee.type === 'percentage'
      ? (paidAmount * policy.lateCancellationFee.value / 100)
      : Math.min(policy.lateCancellationFee.value, paidAmount);

    return {
      refundAmount: Math.max(0, paidAmount - fee),
      refundPercentage: Math.round((paidAmount - fee) / paidAmount * 100),
      cancellationFee: fee,
      reason: 'Late cancellation fee applied'
    };
  }

  // No-show (past appointment time)
  const noShowFee = policy.noShowFee.type === 'percentage'
    ? (paidAmount * policy.noShowFee.value / 100)
    : Math.min(policy.noShowFee.value, paidAmount);

  return {
    refundAmount: Math.max(0, paidAmount - noShowFee),
    refundPercentage: Math.round((paidAmount - noShowFee) / paidAmount * 100),
    cancellationFee: noShowFee,
    reason: 'No-show fee applied'
  };
}
```

### 8.3 No-Show Handling

```typescript
// Scheduled job runs every 15 minutes
async function processNoShows(): Promise<void> {
  const gracePeriodMinutes = 15;
  const cutoffTime = subMinutes(new Date(), gracePeriodMinutes);

  // Find bookings past their scheduled time
  const overdueBookings = await prisma.booking.findMany({
    where: {
      status: 'CONFIRMED',
      scheduledAt: { lt: cutoffTime }
    },
    include: {
      provider: true,
      consumer: true
    }
  });

  for (const booking of overdueBookings) {
    // Check if provider has marked as no-show or started
    // If not, send reminder to provider

    const timeSinceScheduled = differenceInMinutes(
      new Date(),
      booking.scheduledAt
    );

    if (timeSinceScheduled >= 30) {
      // Auto-mark as no-show after 30 minutes
      await transitionBookingStatus(booking.id, 'NO_SHOW', {
        actorType: 'system',
        description: 'Automatically marked as no-show'
      });
    } else if (timeSinceScheduled >= 15) {
      // Notify provider to confirm arrival
      await notifyProviderNoShowCheck(booking);
    }
  }
}
```

### 8.4 Consumer No-Show Tracking

```typescript
// Track no-show rate for booking restrictions
interface ConsumerBookingStats {
  totalBookings: number;
  completedBookings: number;
  noShowCount: number;
  cancelledCount: number;
  noShowRate: number;        // percentage
}

async function getConsumerStats(consumerId: string): Promise<ConsumerBookingStats> {
  const stats = await prisma.booking.groupBy({
    by: ['status'],
    where: {
      consumerId,
      createdAt: { gte: subMonths(new Date(), 6) } // Last 6 months
    },
    _count: true
  });

  const total = stats.reduce((sum, s) => sum + s._count, 0);
  const noShows = stats.find(s => s.status === 'NO_SHOW')?._count || 0;
  const completed = stats.find(s => s.status === 'COMPLETED')?._count || 0;
  const cancelled = stats.find(s => s.status === 'CANCELLED')?._count || 0;

  return {
    totalBookings: total,
    completedBookings: completed,
    noShowCount: noShows,
    cancelledCount: cancelled,
    noShowRate: total > 0 ? (noShows / total) * 100 : 0
  };
}

// Require deposit for high no-show rate consumers
function requiresDeposit(stats: ConsumerBookingStats): boolean {
  return stats.noShowRate > 20 || stats.noShowCount >= 3;
}
```

---

## 9. Acceptance Criteria

### 9.1 Booking Creation

| ID | Criteria | Priority |
|----|----------|----------|
| BC-1 | Consumer can select multiple services for a single booking | Must |
| BC-2 | Consumer can select a specific staff member or "Any available" | Must |
| BC-3 | Available time slots reflect real-time availability | Must |
| BC-4 | Slot becomes locked for 10 minutes during checkout | Must |
| BC-5 | Booking fails gracefully if slot is taken during checkout | Must |
| BC-6 | Consumer receives email confirmation within 1 minute | Must |
| BC-7 | Consumer receives SMS confirmation if phone provided | Should |
| BC-8 | Booking number is human-readable (WTO-YYYY-XXXXXX) | Must |
| BC-9 | Consumer can add notes/special requests | Should |
| BC-10 | Payment is processed securely via Stripe | Must |

### 9.2 Availability Display

| ID | Criteria | Priority |
|----|----------|----------|
| AV-1 | Slots update in real-time (within 5 seconds) | Must |
| AV-2 | Unavailable dates are clearly marked on calendar | Must |
| AV-3 | Next available date shown if selected date has no slots | Should |
| AV-4 | Buffer time between appointments is respected | Must |
| AV-5 | Staff breaks and time-off are excluded | Must |
| AV-6 | Business hours are respected | Must |
| AV-7 | Minimum lead time (e.g., 2 hours) is enforced | Must |
| AV-8 | Maximum advance booking (e.g., 60 days) is enforced | Should |

### 9.3 Booking Management (Consumer)

| ID | Criteria | Priority |
|----|----------|----------|
| BM-1 | Consumer can view all their bookings (upcoming/past) | Must |
| BM-2 | Consumer can view full booking details | Must |
| BM-3 | Consumer can cancel booking with refund calculation | Must |
| BM-4 | Consumer can reschedule within allowed window | Must |
| BM-5 | Consumer sees cancellation policy before cancelling | Must |
| BM-6 | Consumer can add booking to calendar (Google/Apple/Outlook) | Should |
| BM-7 | Consumer receives reminder 24 hours before | Must |
| BM-8 | Consumer receives reminder 2 hours before | Should |
| BM-9 | Consumer can contact provider from booking details | Should |

### 9.4 Booking Management (Provider)

| ID | Criteria | Priority |
|----|----------|----------|
| PM-1 | Provider can view all bookings in calendar view | Must |
| PM-2 | Provider can filter by staff member | Must |
| PM-3 | Provider can confirm pending bookings | Must |
| PM-4 | Provider can mark booking as in-progress | Should |
| PM-5 | Provider can mark booking as completed | Must |
| PM-6 | Provider can mark as no-show with fee capture | Must |
| PM-7 | Provider can cancel booking with notification to consumer | Must |
| PM-8 | Provider can add internal notes to booking | Should |
| PM-9 | Provider can export bookings to CSV | Should |

### 9.5 State Transitions

| ID | Criteria | Priority |
|----|----------|----------|
| ST-1 | Only valid state transitions are allowed | Must |
| ST-2 | All state changes are logged in history | Must |
| ST-3 | Appropriate notifications sent on state change | Must |
| ST-4 | Payments captured/refunded on relevant transitions | Must |
| ST-5 | Expired pending bookings auto-cancel after 24 hours | Should |
| ST-6 | No-show auto-marked after 30 minute grace period | Should |

### 9.6 Double-Booking Prevention

| ID | Criteria | Priority |
|----|----------|----------|
| DB-1 | Same staff cannot have overlapping bookings | Must |
| DB-2 | Concurrent booking attempts handled gracefully | Must |
| DB-3 | Failed booking shows alternative available slots | Should |
| DB-4 | Database constraint prevents invalid overlaps | Must |
| DB-5 | Slot locks prevent race conditions during checkout | Must |
| DB-6 | Expired slot locks are cleaned up automatically | Must |

### 9.7 Cancellation & Refunds

| ID | Criteria | Priority |
|----|----------|----------|
| CR-1 | Free cancellation within policy window | Must |
| CR-2 | Late cancellation fee applied correctly | Must |
| CR-3 | No-show fee captured automatically | Must |
| CR-4 | Refund processed within 5-7 business days | Must |
| CR-5 | Cancellation reason is recorded | Should |
| CR-6 | Consumer sees refund amount before confirming | Must |
| CR-7 | Provider-initiated cancellation has no fee to consumer | Must |

### 9.8 Performance Requirements

| ID | Criteria | Priority |
|----|----------|----------|
| PF-1 | Availability query returns in < 500ms | Must |
| PF-2 | Booking creation completes in < 3s (including payment) | Must |
| PF-3 | Booking list loads in < 1s | Must |
| PF-4 | Calendar view loads in < 2s | Must |
| PF-5 | System handles 100 concurrent booking attempts | Should |
| PF-6 | 99.9% uptime for booking creation | Must |

---

## Appendix A: Cancellation Reasons

### Consumer Reasons

| Code | Label |
|------|-------|
| SCHEDULE_CONFLICT | Schedule conflict |
| FOUND_ALTERNATIVE | Found alternative provider |
| CHANGE_OF_PLANS | Change of plans |
| FINANCIAL_REASONS | Financial reasons |
| HEALTH_ISSUE | Health issue |
| TRANSPORTATION | Transportation issue |
| WEATHER | Weather conditions |
| OTHER | Other (please specify) |

### Provider Reasons

| Code | Label |
|------|-------|
| STAFF_UNAVAILABLE | Staff member unavailable |
| EMERGENCY_CLOSURE | Emergency closure |
| EQUIPMENT_ISSUE | Equipment issue |
| DOUBLE_BOOKING | Scheduling error |
| CUSTOMER_REQUEST | Customer requested |
| OTHER | Other (please specify) |

---

## Appendix B: Notification Templates

### Email: Booking Confirmed

```
Subject: Your booking at {provider_name} is confirmed - {booking_number}

Hi {consumer_name},

Your appointment is confirmed!

BOOKING DETAILS
---------------
Reference: {booking_number}
Date: {date}
Time: {time} ({timezone})
Duration: {duration} minutes

SERVICES
--------
{services_list}

Total: {total_amount}

LOCATION
--------
{provider_name}
{provider_address}
{directions_link}

CANCELLATION POLICY
-------------------
Free cancellation until {free_cancel_deadline}.
After that, a {cancel_fee}% fee applies.

Need to change your booking?
{reschedule_link}
{cancel_link}

See you soon!
{provider_name}
```

### SMS: Reminder (24h)

```
Reminder: Your appointment at {provider_name} is tomorrow at {time}.
Reply C to confirm, R to reschedule, or X to cancel.
```

### SMS: Reminder (2h)

```
Coming up: {provider_name} in 2 hours ({time}).
See you soon! Need help? Reply HELP
```

---

## Appendix C: Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| BOOKING_NOT_FOUND | 404 | Booking does not exist |
| PROVIDER_NOT_FOUND | 404 | Provider does not exist |
| SERVICE_NOT_FOUND | 404 | Service does not exist |
| SLOT_UNAVAILABLE | 409 | Time slot is no longer available |
| SLOT_LOCK_EXPIRED | 409 | Slot lock has expired |
| SLOT_ALREADY_LOCKED | 409 | Slot is locked by another user |
| INVALID_STATUS_TRANSITION | 400 | Cannot transition to requested status |
| OUTSIDE_RESCHEDULE_WINDOW | 403 | Too late to reschedule |
| MAX_RESCHEDULES_REACHED | 403 | Maximum reschedules exceeded |
| PAST_BOOKING_TIME | 400 | Cannot book in the past |
| OUTSIDE_BOOKING_WINDOW | 400 | Date is too far in advance |
| PAYMENT_FAILED | 422 | Payment processing failed |
| UNAUTHORIZED | 401 | Not authenticated |
| FORBIDDEN | 403 | Not authorized for this action |

---

*Document version: 1.0*
*Last updated: February 4, 2026*
