# Whereto Reviews Domain - Technical Specification

> Implementation-ready specification for the Reviews system in the Whereto multi-service booking platform.

**Version:** 1.0
**Date:** February 4, 2026
**Status:** Ready for Implementation

---

## Table of Contents

1. [Overview](#overview)
2. [Database Schema](#database-schema)
3. [API Endpoints](#api-endpoints)
4. [Review Eligibility Rules](#review-eligibility-rules)
5. [Rating System](#rating-system)
6. [Review Display Logic](#review-display-logic)
7. [Provider Rating Calculation](#provider-rating-calculation)
8. [Frontend Components](#frontend-components)
9. [Moderation System](#moderation-system)
10. [Review Request Flow](#review-request-flow)
11. [Acceptance Criteria](#acceptance-criteria)

---

## Overview

Reviews are critical for trust in the Whereto platform. Research shows 99%+ of consumers read reviews before choosing a service provider. This specification covers the complete reviews domain including:

- Verified reviews (only completed bookings can leave reviews)
- Provider response capability
- Review moderation and reporting
- Rating calculation with Bayesian averaging
- Review request automation

### Key Principles

1. **Trust through verification** - Only verified bookings can leave reviews
2. **Fairness for providers** - Providers can respond to reviews
3. **Quality over quantity** - Thoughtful reviews with sub-ratings
4. **Fraud prevention** - Automated and manual moderation

---

## Database Schema

### Prisma Schema

```prisma
// ==========================================
// REVIEWS DOMAIN
// ==========================================

model Review {
  id                String            @id @default(cuid())

  // Relationships
  bookingId         String            @unique
  booking           Booking           @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  userId            String
  user              User              @relation(fields: [userId], references: [id], onDelete: Cascade)
  providerId        String
  provider          Provider          @relation(fields: [providerId], references: [id], onDelete: Cascade)

  // Rating Data
  overallRating     Int               // 1-5 stars (required)
  serviceQuality    Int?              // 1-5 stars (optional sub-rating)
  cleanliness       Int?              // 1-5 stars (optional sub-rating)
  valueForMoney     Int?              // 1-5 stars (optional sub-rating)
  punctuality       Int?              // 1-5 stars (optional sub-rating)

  // Content
  text              String?           @db.Text // Optional, min 10 chars if provided

  // Metadata
  isVerified        Boolean           @default(true) // Always true since booking-linked
  helpfulCount      Int               @default(0)    // Denormalized count
  reportCount       Int               @default(0)    // Denormalized count
  status            ReviewStatus      @default(PUBLISHED)

  // Timestamps
  createdAt         DateTime          @default(now())
  updatedAt         DateTime          @updatedAt
  serviceDate       DateTime          // Date the service was performed

  // Relations
  photos            ReviewPhoto[]
  response          ReviewResponse?
  reports           ReviewReport[]
  helpfulVotes      ReviewHelpful[]

  @@index([providerId, status, createdAt])
  @@index([userId])
  @@index([overallRating])
  @@index([status])
}

enum ReviewStatus {
  PENDING_MODERATION  // Flagged for review
  PUBLISHED           // Visible to all
  HIDDEN              // Hidden by moderation
  DELETED             // Soft deleted
}

model ReviewPhoto {
  id          String   @id @default(cuid())
  reviewId    String
  review      Review   @relation(fields: [reviewId], references: [id], onDelete: Cascade)
  url         String   // S3/R2 URL
  thumbnailUrl String? // Optimized thumbnail
  caption     String?
  order       Int      @default(0)
  createdAt   DateTime @default(now())

  @@index([reviewId])
}

model ReviewResponse {
  id          String   @id @default(cuid())
  reviewId    String   @unique
  review      Review   @relation(fields: [reviewId], references: [id], onDelete: Cascade)
  providerId  String
  provider    Provider @relation(fields: [providerId], references: [id], onDelete: Cascade)
  text        String   @db.Text
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([providerId])
}

model ReviewReport {
  id          String       @id @default(cuid())
  reviewId    String
  review      Review       @relation(fields: [reviewId], references: [id], onDelete: Cascade)
  reporterId  String
  reporter    User         @relation(fields: [reporterId], references: [id], onDelete: Cascade)
  reason      ReportReason
  description String?      @db.Text
  status      ReportStatus @default(PENDING)
  resolvedAt  DateTime?
  resolvedBy  String?      // Admin user ID
  resolution  String?      // Admin notes
  createdAt   DateTime     @default(now())

  @@unique([reviewId, reporterId]) // One report per user per review
  @@index([status])
  @@index([reviewId])
}

enum ReportReason {
  SPAM
  INAPPROPRIATE_CONTENT
  FAKE_REVIEW
  HARASSMENT
  PERSONAL_INFORMATION
  WRONG_BUSINESS
  OTHER
}

enum ReportStatus {
  PENDING
  REVIEWED
  DISMISSED
  ACTION_TAKEN
}

model ReviewHelpful {
  id        String   @id @default(cuid())
  reviewId  String
  review    Review   @relation(fields: [reviewId], references: [id], onDelete: Cascade)
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  isHelpful Boolean  // true = helpful, false = not helpful
  createdAt DateTime @default(now())

  @@unique([reviewId, userId]) // One vote per user per review
  @@index([reviewId])
}

// ==========================================
// PROVIDER MODEL ADDITIONS (denormalized)
// ==========================================

// Add these fields to the existing Provider model:
model Provider {
  // ... existing fields ...

  // Denormalized review statistics
  avgRating           Float?   // Null until minimum reviews reached
  reviewCount         Int      @default(0)
  ratingDistribution  Json?    // {"1": 5, "2": 10, "3": 25, "4": 50, "5": 100}

  // Sub-rating averages (when enough data)
  avgServiceQuality   Float?
  avgCleanliness      Float?
  avgValueForMoney    Float?
  avgPunctuality      Float?

  // Review relations
  reviews             Review[]
  reviewResponses     ReviewResponse[]

  // ... existing relations ...
}

// ==========================================
// BOOKING MODEL ADDITIONS
// ==========================================

// Add to existing Booking model:
model Booking {
  // ... existing fields ...

  review              Review?
  reviewRequestSentAt DateTime?  // Track when review request was sent

  // ... existing relations ...
}
```

### Database Indexes Strategy

```sql
-- Performance indexes for common queries
CREATE INDEX idx_reviews_provider_published ON "Review" ("providerId", "status", "createdAt" DESC)
  WHERE status = 'PUBLISHED';

CREATE INDEX idx_reviews_provider_rating ON "Review" ("providerId", "overallRating")
  WHERE status = 'PUBLISHED';

CREATE INDEX idx_reviews_helpful ON "Review" ("providerId", "helpfulCount" DESC)
  WHERE status = 'PUBLISHED';

-- Full-text search index (PostgreSQL)
CREATE INDEX idx_reviews_text_search ON "Review"
  USING GIN (to_tsvector('english', COALESCE(text, '')));
```

---

## API Endpoints

### Base URL: `/api/v1`

### List Provider Reviews

```http
GET /providers/:providerId/reviews
```

**Query Parameters:**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `page` | number | 1 | Page number |
| `limit` | number | 10 | Items per page (max 50) |
| `sort` | string | `recent` | Sort order: `recent`, `highest`, `lowest`, `helpful` |
| `rating` | number | - | Filter by rating (1-5) |
| `withPhotos` | boolean | false | Only reviews with photos |
| `withText` | boolean | false | Only reviews with text |

**Response:**

```json
{
  "data": {
    "reviews": [
      {
        "id": "clx123abc",
        "overallRating": 5,
        "serviceQuality": 5,
        "cleanliness": 5,
        "valueForMoney": 4,
        "punctuality": 5,
        "text": "Excellent service! The team was professional...",
        "photos": [
          {
            "id": "photo123",
            "url": "https://cdn.whereto.app/reviews/photo123.jpg",
            "thumbnailUrl": "https://cdn.whereto.app/reviews/photo123_thumb.jpg"
          }
        ],
        "user": {
          "id": "user123",
          "displayName": "John D.",
          "avatarUrl": "https://cdn.whereto.app/avatars/user123.jpg",
          "reviewCount": 15
        },
        "serviceDate": "2026-01-28T14:00:00Z",
        "createdAt": "2026-01-30T10:30:00Z",
        "helpfulCount": 12,
        "isVerified": true,
        "response": {
          "text": "Thank you for your kind words, John!",
          "createdAt": "2026-01-31T09:00:00Z"
        }
      }
    ],
    "stats": {
      "avgRating": 4.7,
      "totalReviews": 156,
      "distribution": {
        "5": 98,
        "4": 35,
        "3": 15,
        "2": 5,
        "1": 3
      },
      "subRatings": {
        "serviceQuality": 4.8,
        "cleanliness": 4.6,
        "valueForMoney": 4.5,
        "punctuality": 4.7
      }
    },
    "pagination": {
      "page": 1,
      "limit": 10,
      "totalPages": 16,
      "totalItems": 156
    }
  }
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 404 | `PROVIDER_NOT_FOUND` | Provider does not exist |
| 400 | `INVALID_SORT` | Invalid sort parameter |

---

### Create Review

```http
POST /reviews
```

**Authentication:** Required (Bearer token)

**Request Body:**

```json
{
  "bookingId": "booking123",
  "overallRating": 5,
  "serviceQuality": 5,
  "cleanliness": 4,
  "valueForMoney": 4,
  "punctuality": 5,
  "text": "Great experience! The service was top-notch...",
  "photos": [
    {
      "url": "https://cdn.whereto.app/uploads/temp/img123.jpg",
      "caption": "Before and after"
    }
  ]
}
```

**Validation Rules:**

| Field | Rule |
|-------|------|
| `bookingId` | Required, must belong to authenticated user |
| `overallRating` | Required, integer 1-5 |
| `serviceQuality` | Optional, integer 1-5 |
| `cleanliness` | Optional, integer 1-5 |
| `valueForMoney` | Optional, integer 1-5 |
| `punctuality` | Optional, integer 1-5 |
| `text` | Optional, min 10 chars, max 5000 chars |
| `photos` | Optional, max 5 photos |

**Response (201 Created):**

```json
{
  "data": {
    "id": "review123",
    "overallRating": 5,
    "status": "PUBLISHED",
    "createdAt": "2026-02-01T12:00:00Z"
  },
  "message": "Review submitted successfully"
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 400 | `INVALID_BOOKING` | Booking not found or not owned by user |
| 400 | `BOOKING_NOT_COMPLETED` | Booking status is not completed |
| 400 | `REVIEW_WINDOW_EXPIRED` | More than 30 days since service |
| 400 | `REVIEW_EXISTS` | Review already submitted for this booking |
| 400 | `TEXT_TOO_SHORT` | Text provided but less than 10 chars |
| 400 | `TOO_MANY_PHOTOS` | More than 5 photos |
| 401 | `UNAUTHORIZED` | Not authenticated |

---

### Update Review

```http
PUT /reviews/:reviewId
```

**Authentication:** Required (must be review author)

**Request Body:**

```json
{
  "overallRating": 4,
  "serviceQuality": 4,
  "text": "Updated review text...",
  "photos": [
    {
      "id": "existing-photo-id"
    },
    {
      "url": "https://cdn.whereto.app/uploads/temp/new-img.jpg"
    }
  ]
}
```

**Constraints:**

- Can update within 30 days of original review
- Shows "edited" badge after update
- Edit history is preserved internally (not shown publicly)

**Response (200 OK):**

```json
{
  "data": {
    "id": "review123",
    "overallRating": 4,
    "updatedAt": "2026-02-02T14:00:00Z"
  },
  "message": "Review updated successfully"
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 403 | `NOT_OWNER` | User is not the review author |
| 400 | `EDIT_WINDOW_EXPIRED` | More than 30 days since review created |
| 404 | `REVIEW_NOT_FOUND` | Review does not exist |

---

### Delete Review

```http
DELETE /reviews/:reviewId
```

**Authentication:** Required (must be review author or admin)

**Response (200 OK):**

```json
{
  "message": "Review deleted successfully"
}
```

**Note:** Soft delete - sets status to `DELETED`. Provider ratings are recalculated.

---

### Create Provider Response

```http
POST /reviews/:reviewId/response
```

**Authentication:** Required (must be provider owner or staff)

**Request Body:**

```json
{
  "text": "Thank you for your feedback! We appreciate you taking the time to share your experience..."
}
```

**Validation Rules:**

| Field | Rule |
|-------|------|
| `text` | Required, min 10 chars, max 2000 chars |

**Response (201 Created):**

```json
{
  "data": {
    "id": "response123",
    "text": "Thank you for your feedback!...",
    "createdAt": "2026-02-01T15:00:00Z"
  },
  "message": "Response posted successfully"
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 403 | `NOT_PROVIDER_OWNER` | User not authorized for this provider |
| 400 | `RESPONSE_EXISTS` | Response already exists (use PUT to update) |
| 404 | `REVIEW_NOT_FOUND` | Review does not exist |

---

### Update Provider Response

```http
PUT /reviews/:reviewId/response
```

**Authentication:** Required (must be provider owner or staff)

**Request Body:**

```json
{
  "text": "Updated response text..."
}
```

**Response (200 OK):**

```json
{
  "data": {
    "id": "response123",
    "text": "Updated response text...",
    "updatedAt": "2026-02-02T10:00:00Z"
  },
  "message": "Response updated successfully"
}
```

---

### Delete Provider Response

```http
DELETE /reviews/:reviewId/response
```

**Authentication:** Required (must be provider owner or staff)

**Response (200 OK):**

```json
{
  "message": "Response deleted successfully"
}
```

---

### Report Review

```http
POST /reviews/:reviewId/report
```

**Authentication:** Required

**Request Body:**

```json
{
  "reason": "FAKE_REVIEW",
  "description": "This person never visited our business. The booking was cancelled..."
}
```

**Validation Rules:**

| Field | Rule |
|-------|------|
| `reason` | Required, valid ReportReason enum |
| `description` | Optional, max 1000 chars |

**Response (201 Created):**

```json
{
  "message": "Report submitted successfully. Our team will review it within 48 hours."
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 400 | `ALREADY_REPORTED` | User already reported this review |
| 404 | `REVIEW_NOT_FOUND` | Review does not exist |

---

### Mark Review Helpful

```http
POST /reviews/:reviewId/helpful
```

**Authentication:** Required

**Request Body:**

```json
{
  "isHelpful": true
}
```

**Response (200 OK):**

```json
{
  "data": {
    "helpfulCount": 13
  }
}
```

**Note:** Toggle behavior - calling again with same value removes the vote.

---

### Get Pending Reviews

```http
GET /reviews/pending
```

**Authentication:** Required

Returns bookings that the user can review (completed, within 30 days, not yet reviewed).

**Response (200 OK):**

```json
{
  "data": {
    "pendingReviews": [
      {
        "booking": {
          "id": "booking456",
          "serviceName": "Haircut & Styling",
          "serviceDate": "2026-01-25T10:00:00Z",
          "provider": {
            "id": "provider789",
            "name": "Style Studio",
            "avatarUrl": "https://cdn.whereto.app/providers/789.jpg"
          }
        },
        "daysRemaining": 21,
        "canReview": true
      }
    ]
  }
}
```

---

## Review Eligibility Rules

### Eligibility Criteria

| Rule | Requirement | Validation |
|------|-------------|------------|
| Verified Booking | Must have a completed booking with the provider | Check `booking.status === 'COMPLETED'` |
| Time Window | Within 30 days of service completion | `serviceDate + 30 days > now` |
| One Per Booking | Maximum one review per booking | Check `booking.review === null` |
| Same Provider | Cannot have multiple active reviews for same provider | Soft rule - prompt to update existing |

### Eligibility Check Algorithm

```typescript
interface ReviewEligibility {
  canReview: boolean;
  reason?: string;
  existingReview?: Review;
  booking?: Booking;
  daysRemaining?: number;
}

async function checkReviewEligibility(
  userId: string,
  bookingId: string
): Promise<ReviewEligibility> {
  // 1. Fetch booking with review
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { review: true, provider: true }
  });

  // 2. Check booking exists and belongs to user
  if (!booking) {
    return { canReview: false, reason: 'BOOKING_NOT_FOUND' };
  }

  if (booking.userId !== userId) {
    return { canReview: false, reason: 'NOT_BOOKING_OWNER' };
  }

  // 3. Check booking is completed
  if (booking.status !== 'COMPLETED') {
    return { canReview: false, reason: 'BOOKING_NOT_COMPLETED' };
  }

  // 4. Check time window (30 days)
  const serviceDate = new Date(booking.serviceDate);
  const deadline = addDays(serviceDate, 30);
  const now = new Date();

  if (now > deadline) {
    return { canReview: false, reason: 'REVIEW_WINDOW_EXPIRED' };
  }

  // 5. Check if already reviewed
  if (booking.review) {
    return {
      canReview: false,
      reason: 'ALREADY_REVIEWED',
      existingReview: booking.review
    };
  }

  // 6. Check for existing review of same provider (different booking)
  const existingProviderReview = await prisma.review.findFirst({
    where: {
      userId,
      providerId: booking.providerId,
      status: { in: ['PUBLISHED', 'PENDING_MODERATION'] }
    }
  });

  if (existingProviderReview) {
    return {
      canReview: true, // Can still review, but suggest updating
      reason: 'HAS_PROVIDER_REVIEW',
      existingReview: existingProviderReview,
      booking,
      daysRemaining: differenceInDays(deadline, now)
    };
  }

  // 7. Eligible to review
  return {
    canReview: true,
    booking,
    daysRemaining: differenceInDays(deadline, now)
  };
}
```

### Time Windows

| Action | Window | Notes |
|--------|--------|-------|
| Create review | 30 days from service | Hard limit |
| Edit review | 30 days from review creation | Hard limit |
| Delete review | Anytime | User can always delete own review |
| Provider response | Anytime | No time limit |

---

## Rating System

### Overall Rating

- **Required:** Yes
- **Scale:** 1-5 stars (integer only)
- **Display:** Stars with half-star precision for averages

### Sub-Ratings (Optional)

| Sub-Rating | Description | Display If |
|------------|-------------|------------|
| Service Quality | Quality of the actual service delivered | Always shown if provided |
| Cleanliness | Cleanliness of venue/equipment | Relevant for salons, medical, food |
| Value for Money | Price-to-quality ratio | Always shown if provided |
| Punctuality | Timeliness of service | Always shown if provided |

### Text Review

| Attribute | Value |
|-----------|-------|
| Required | No |
| Minimum length | 10 characters (if provided) |
| Maximum length | 5,000 characters |
| Formatting | Plain text, basic emoji support |
| Profanity filter | Automated |

### Photo Upload

| Attribute | Value |
|-----------|-------|
| Maximum photos | 5 per review |
| Accepted formats | JPEG, PNG, WebP |
| Maximum file size | 10MB per photo |
| Processing | Auto-resize, thumbnail generation |
| Storage | S3/R2 with CDN |

### Rating Input Component Behavior

```typescript
interface RatingInputProps {
  value: number;          // Current rating (0 = unselected)
  onChange: (rating: number) => void;
  size?: 'sm' | 'md' | 'lg';
  allowHalf?: boolean;    // For display only, not input
  readonly?: boolean;
}

// Behavior:
// - Clicking star N sets rating to N
// - Clicking same star N again clears rating (sets to 0)
// - Hover preview shows filled stars up to cursor
// - Keyboard: Arrow keys to adjust, Enter to confirm
// - Touch: Tap to select, supports drag
```

---

## Review Display Logic

### Sort Options

| Sort Key | Description | Default |
|----------|-------------|---------|
| `recent` | Newest first by creation date | Yes |
| `highest` | Highest rated first | No |
| `lowest` | Lowest rated first | No |
| `helpful` | Most helpful votes first | No |

### Sort Implementation

```typescript
function getReviewOrderBy(sort: string): Prisma.ReviewOrderByWithRelationInput {
  switch (sort) {
    case 'recent':
      return { createdAt: 'desc' };
    case 'highest':
      return { overallRating: 'desc' };
    case 'lowest':
      return { overallRating: 'asc' };
    case 'helpful':
      return { helpfulCount: 'desc' };
    default:
      return { createdAt: 'desc' };
  }
}
```

### Filter Options

| Filter | Type | Description |
|--------|------|-------------|
| Rating | Single select (1-5) | Show only X-star reviews |
| With photos | Boolean | Only reviews with photos |
| With text | Boolean | Only reviews with text content |

### Display Rules

| Element | Rule |
|---------|------|
| User name | First name + last initial (e.g., "John D.") |
| User avatar | Show if available, else initials |
| Verified badge | Always show for booking-verified reviews |
| Service name | Show which service was booked |
| Service date | Relative ("2 weeks ago") if <30 days, else date |
| Review date | Relative format |
| Edited badge | Show if `updatedAt > createdAt` |
| Provider response | Inline below review, indented |
| Response date | Relative format |

### Pagination

- Default: 10 reviews per page
- Maximum: 50 reviews per page
- Infinite scroll on mobile
- Traditional pagination on desktop

---

## Provider Rating Calculation

### Bayesian Average Formula

To prevent providers with few reviews from having extreme ratings, we use a Bayesian average:

```
Bayesian Average = (C × M + Sum of Ratings) / (C + Number of Reviews)

Where:
- C = confidence value (minimum reviews before "trusting" the rating)
- M = prior mean (platform-wide average rating)
```

### Implementation

```typescript
interface RatingCalculation {
  avgRating: number | null;
  reviewCount: number;
  distribution: Record<string, number>;
  displayRating: number | null;
}

const RATING_CONFIG = {
  CONFIDENCE_VALUE: 5,           // C - weight given to prior
  MINIMUM_REVIEWS_FOR_DISPLAY: 3, // Don't show rating until X reviews
  PLATFORM_AVERAGE: 4.0,          // M - recalculated periodically
};

async function calculateProviderRating(providerId: string): Promise<RatingCalculation> {
  // 1. Get all published reviews for provider
  const reviews = await prisma.review.findMany({
    where: {
      providerId,
      status: 'PUBLISHED'
    },
    select: {
      overallRating: true
    }
  });

  const reviewCount = reviews.length;

  // 2. Calculate distribution
  const distribution: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  let sum = 0;

  for (const review of reviews) {
    distribution[review.overallRating.toString()]++;
    sum += review.overallRating;
  }

  // 3. Calculate simple average
  const simpleAverage = reviewCount > 0 ? sum / reviewCount : null;

  // 4. Calculate Bayesian average
  let displayRating: number | null = null;

  if (reviewCount >= RATING_CONFIG.MINIMUM_REVIEWS_FOR_DISPLAY) {
    const bayesianAverage = (
      (RATING_CONFIG.CONFIDENCE_VALUE * RATING_CONFIG.PLATFORM_AVERAGE + sum) /
      (RATING_CONFIG.CONFIDENCE_VALUE + reviewCount)
    );

    // Round to 1 decimal place
    displayRating = Math.round(bayesianAverage * 10) / 10;
  }

  return {
    avgRating: simpleAverage ? Math.round(simpleAverage * 10) / 10 : null,
    reviewCount,
    distribution,
    displayRating
  };
}
```

### Bayesian Average Example

| Scenario | Reviews | Simple Avg | Bayesian Avg |
|----------|---------|------------|--------------|
| New provider, 1 five-star | 1 | 5.0 | Not shown (< 3) |
| New provider, 3 five-stars | 3 | 5.0 | 4.4 |
| Established, 100 reviews | 100 | 4.5 | 4.5 |
| Few reviews, extreme rating | 5 | 1.0 | 2.5 |

### Rating Recalculation Triggers

| Event | Action |
|-------|--------|
| New review created | Recalculate immediately |
| Review updated | Recalculate immediately |
| Review deleted | Recalculate immediately |
| Review moderation status change | Recalculate immediately |
| Periodic job | Recalculate all providers (daily) |

### Denormalization Update

```typescript
async function updateProviderRatingStats(providerId: string): Promise<void> {
  const stats = await calculateProviderRating(providerId);

  // Calculate sub-rating averages
  const subRatings = await prisma.review.aggregate({
    where: { providerId, status: 'PUBLISHED' },
    _avg: {
      serviceQuality: true,
      cleanliness: true,
      valueForMoney: true,
      punctuality: true
    },
    _count: {
      serviceQuality: true,
      cleanliness: true,
      valueForMoney: true,
      punctuality: true
    }
  });

  await prisma.provider.update({
    where: { id: providerId },
    data: {
      avgRating: stats.displayRating,
      reviewCount: stats.reviewCount,
      ratingDistribution: stats.distribution,
      avgServiceQuality: subRatings._count.serviceQuality >= 3
        ? Math.round(subRatings._avg.serviceQuality! * 10) / 10
        : null,
      avgCleanliness: subRatings._count.cleanliness >= 3
        ? Math.round(subRatings._avg.cleanliness! * 10) / 10
        : null,
      avgValueForMoney: subRatings._count.valueForMoney >= 3
        ? Math.round(subRatings._avg.valueForMoney! * 10) / 10
        : null,
      avgPunctuality: subRatings._count.punctuality >= 3
        ? Math.round(subRatings._avg.punctuality! * 10) / 10
        : null
    }
  });
}
```

---

## Frontend Components

### Component Architecture

```
src/
  components/
    reviews/
      ReviewForm.tsx           # Create/edit review form
      ReviewList.tsx           # Paginated review list
      ReviewCard.tsx           # Individual review display
      ReviewResponseForm.tsx   # Provider response form
      ReviewStats.tsx          # Rating breakdown chart
      ReviewPrompt.tsx         # Post-booking review prompt
      StarRating.tsx           # Reusable star display/input
      ReviewFilters.tsx        # Sort and filter controls
      ReviewPhotos.tsx         # Photo gallery for review
      ReviewSkeleton.tsx       # Loading state
```

### StarRating Component

```typescript
// StarRating.tsx
interface StarRatingProps {
  rating: number;              // 0-5, supports decimals for display
  maxRating?: number;          // Default 5
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showValue?: boolean;         // Show numeric value
  interactive?: boolean;       // Allow clicking to change
  onChange?: (rating: number) => void;
  className?: string;
}

// Usage examples:
// Display: <StarRating rating={4.5} size="md" showValue />
// Input:   <StarRating rating={value} interactive onChange={setValue} />
```

### ReviewForm Component

```typescript
// ReviewForm.tsx
interface ReviewFormProps {
  bookingId: string;
  providerId: string;
  providerName: string;
  serviceName: string;
  serviceDate: Date;
  existingReview?: Review;     // For edit mode
  onSubmit: (data: ReviewFormData) => Promise<void>;
  onCancel: () => void;
}

interface ReviewFormData {
  overallRating: number;
  serviceQuality?: number;
  cleanliness?: number;
  valueForMoney?: number;
  punctuality?: number;
  text?: string;
  photos?: File[];
}

// Features:
// - Star selection for each rating category
// - Character counter for text (10 min, 5000 max)
// - Photo upload with preview and reorder
// - Validation feedback
// - Submit loading state
```

### ReviewList Component

```typescript
// ReviewList.tsx
interface ReviewListProps {
  providerId: string;
  initialSort?: SortOption;
  showStats?: boolean;         // Show ReviewStats at top
  showFilters?: boolean;       // Show filter controls
  pageSize?: number;
}

// Features:
// - Infinite scroll or pagination
// - Sort dropdown
// - Rating filter
// - Photo/text filters
// - Empty state
// - Loading skeletons
```

### ReviewCard Component

```typescript
// ReviewCard.tsx
interface ReviewCardProps {
  review: Review;
  showProvider?: boolean;      // Show provider info (for user's reviews page)
  showActions?: boolean;       // Show edit/delete (if user is author)
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
  onHelpful?: (isHelpful: boolean) => void;
}

// Display elements:
// - User avatar, name, review count
// - Star rating with sub-ratings expandable
// - Review text (with "read more" for long text)
// - Photo thumbnails (click to expand)
// - Service name and date
// - Verified badge
// - Helpful button with count
// - Report button
// - Provider response (if exists)
// - Edited badge (if edited)
```

### ReviewResponseForm Component

```typescript
// ReviewResponseForm.tsx
interface ReviewResponseFormProps {
  reviewId: string;
  existingResponse?: ReviewResponse;
  onSubmit: (text: string) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => void;       // For existing response
}

// Features:
// - Text area with character counter
// - Submit/cancel buttons
// - Delete option for existing
// - Loading states
```

### ReviewStats Component

```typescript
// ReviewStats.tsx
interface ReviewStatsProps {
  avgRating: number | null;
  reviewCount: number;
  distribution: Record<string, number>;
  subRatings?: {
    serviceQuality?: number;
    cleanliness?: number;
    valueForMoney?: number;
    punctuality?: number;
  };
}

// Display:
// - Large average rating with star
// - Total review count
// - Bar chart showing distribution (5-star to 1-star)
// - Sub-rating breakdown (if available)
```

### ReviewPrompt Component

```typescript
// ReviewPrompt.tsx
interface ReviewPromptProps {
  booking: {
    id: string;
    serviceName: string;
    providerName: string;
    serviceDate: Date;
  };
  onReview: () => void;
  onDismiss: () => void;
  daysRemaining: number;
}

// Display:
// - "How was your experience?" heading
// - Provider/service info
// - Star rating quick-select
// - "Write a review" button
// - "Remind me later" / "Dismiss" options
// - Days remaining indicator
```

### Component Styling Guidelines

```typescript
// Design tokens for reviews
const reviewStyles = {
  starColors: {
    filled: '#F59E0B',      // Amber-500
    empty: '#D1D5DB',       // Gray-300
    hover: '#FCD34D',       // Amber-300
  },
  ratingBadge: {
    excellent: '#10B981',   // Green (4.5+)
    good: '#3B82F6',        // Blue (4.0-4.4)
    average: '#F59E0B',     // Amber (3.0-3.9)
    poor: '#EF4444',        // Red (<3.0)
  },
  card: {
    background: '#FFFFFF',
    border: '#E5E7EB',
    responseBg: '#F9FAFB',  // Slightly gray for response
  }
};
```

---

## Moderation System

### Automated Moderation

#### Profanity Filter

```typescript
interface ProfanityCheckResult {
  hasProfanity: boolean;
  flaggedWords: string[];
  cleanedText: string;
}

async function checkProfanity(text: string): Promise<ProfanityCheckResult> {
  // Use library like 'bad-words' or external API
  // Returns cleaned text with profanity replaced

  const filter = new BadWordsFilter();
  const hasProfanity = filter.isProfane(text);

  return {
    hasProfanity,
    flaggedWords: filter.list.filter(word =>
      text.toLowerCase().includes(word.toLowerCase())
    ),
    cleanedText: filter.clean(text)
  };
}

// Action: If profanity detected, auto-replace and flag for review
```

#### Spam Detection

```typescript
interface SpamCheckResult {
  isSpam: boolean;
  confidence: number;
  reasons: string[];
}

async function checkSpam(review: ReviewInput, user: User): Promise<SpamCheckResult> {
  const reasons: string[] = [];
  let spamScore = 0;

  // Check 1: Excessive links
  const linkCount = (review.text?.match(/https?:\/\//g) || []).length;
  if (linkCount > 2) {
    spamScore += 30;
    reasons.push('excessive_links');
  }

  // Check 2: Repetitive text patterns
  if (hasRepetitivePatterns(review.text)) {
    spamScore += 20;
    reasons.push('repetitive_text');
  }

  // Check 3: All caps
  if (review.text && review.text === review.text.toUpperCase() && review.text.length > 50) {
    spamScore += 15;
    reasons.push('all_caps');
  }

  // Check 4: New user with extreme rating
  const userReviewCount = await prisma.review.count({ where: { userId: user.id } });
  if (userReviewCount === 0 && (review.overallRating === 1 || review.overallRating === 5)) {
    spamScore += 10;
    reasons.push('new_user_extreme_rating');
  }

  // Check 5: Review velocity (multiple reviews in short time)
  const recentReviews = await prisma.review.count({
    where: {
      userId: user.id,
      createdAt: { gte: subHours(new Date(), 1) }
    }
  });
  if (recentReviews >= 3) {
    spamScore += 25;
    reasons.push('high_velocity');
  }

  return {
    isSpam: spamScore >= 50,
    confidence: Math.min(spamScore, 100),
    reasons
  };
}

// Action: If spam score >= 50, set status to PENDING_MODERATION
```

#### Fake Review Prevention

```typescript
// Built into eligibility - only verified bookings can review
// Additional checks:

async function detectFakeReview(review: ReviewInput, booking: Booking): Promise<boolean> {
  // Check 1: Booking must be completed (not cancelled)
  if (booking.status !== 'COMPLETED') return true;

  // Check 2: User must have actually received the service
  // (Check if there are transaction records, check-in records, etc.)

  // Check 3: IP/device fingerprint analysis
  // (Flag if same device/IP leaves multiple reviews for same provider)

  // Check 4: Text similarity to other reviews
  // (Flag if suspiciously similar to other reviews)

  return false;
}
```

### Manual Moderation

#### Report Queue

```typescript
interface ModerationQueueItem {
  reviewId: string;
  review: Review;
  reports: ReviewReport[];
  reportCount: number;
  automatedFlags: string[];
  priority: 'low' | 'medium' | 'high' | 'urgent';
}

async function getModerationQueue(): Promise<ModerationQueueItem[]> {
  return prisma.review.findMany({
    where: {
      OR: [
        { status: 'PENDING_MODERATION' },
        { reportCount: { gte: 1 } }
      ]
    },
    include: {
      reports: { include: { reporter: true } },
      user: true,
      provider: true,
      booking: true
    },
    orderBy: [
      { reportCount: 'desc' },
      { createdAt: 'asc' }
    ]
  });
}

// Priority calculation:
// - urgent: 5+ reports or legal concern
// - high: 3-4 reports or profanity flagged
// - medium: 1-2 reports or spam flagged
// - low: auto-flagged only
```

#### Moderation Actions

```typescript
enum ModerationAction {
  APPROVE = 'APPROVE',           // Publish/keep published
  HIDE = 'HIDE',                 // Hide from public view
  DELETE = 'DELETE',             // Soft delete
  EDIT = 'EDIT',                 // Edit content (remove specific content)
  WARN_USER = 'WARN_USER',       // Approve but warn user
  BAN_USER = 'BAN_USER',         // Approve/hide and ban user from reviews
}

interface ModerationDecision {
  action: ModerationAction;
  reviewId: string;
  adminId: string;
  reason: string;
  editedContent?: string;        // If action is EDIT
}

async function moderateReview(decision: ModerationDecision): Promise<void> {
  const { action, reviewId, adminId, reason, editedContent } = decision;

  switch (action) {
    case 'APPROVE':
      await prisma.review.update({
        where: { id: reviewId },
        data: { status: 'PUBLISHED' }
      });
      break;

    case 'HIDE':
      await prisma.review.update({
        where: { id: reviewId },
        data: { status: 'HIDDEN' }
      });
      break;

    case 'DELETE':
      await prisma.review.update({
        where: { id: reviewId },
        data: { status: 'DELETED' }
      });
      break;

    case 'EDIT':
      await prisma.review.update({
        where: { id: reviewId },
        data: {
          text: editedContent,
          status: 'PUBLISHED'
        }
      });
      break;
  }

  // Log moderation action
  await prisma.moderationLog.create({
    data: {
      reviewId,
      adminId,
      action,
      reason,
      createdAt: new Date()
    }
  });

  // Update all reports for this review
  await prisma.reviewReport.updateMany({
    where: { reviewId },
    data: {
      status: action === 'APPROVE' ? 'DISMISSED' : 'ACTION_TAKEN',
      resolvedAt: new Date(),
      resolvedBy: adminId,
      resolution: reason
    }
  });

  // Recalculate provider rating
  const review = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { providerId: true }
  });
  if (review) {
    await updateProviderRatingStats(review.providerId);
  }
}
```

### Response Time Metrics

```typescript
interface ModerationMetrics {
  totalPending: number;
  avgResponseTime: number;       // Hours
  resolvedLast24h: number;
  resolvedLast7d: number;
  byPriority: {
    urgent: number;
    high: number;
    medium: number;
    low: number;
  };
}

// Target SLAs:
// - Urgent: < 4 hours
// - High: < 24 hours
// - Medium: < 48 hours
// - Low: < 7 days
```

---

## Review Request Flow

### Automated Review Request Sequence

```
Booking Completed
      │
      ▼
┌─────────────────────────────────────────┐
│ +2 hours: Initial Review Request        │
│                                         │
│ Channel: Email + Push Notification      │
│ Subject: "How was your [service]?"      │
│ CTA: "Write a Review" → Review Form     │
└─────────────────────────────────────────┘
      │
      │ (if not reviewed)
      ▼
┌─────────────────────────────────────────┐
│ +3 days: First Reminder                 │
│                                         │
│ Channel: Push Notification              │
│ Subject: "Share your experience"        │
│ CTA: Quick star rating + "Add details"  │
└─────────────────────────────────────────┘
      │
      │ (if not reviewed)
      ▼
┌─────────────────────────────────────────┐
│ +7 days: Final Reminder                 │
│                                         │
│ Channel: Email                          │
│ Subject: "Last chance to review [name]" │
│ Note: "23 days left to review"          │
│ CTA: "Write a Review"                   │
└─────────────────────────────────────────┘
      │
      │ (if not reviewed after 30 days)
      ▼
┌─────────────────────────────────────────┐
│ Review window expires                   │
│ No more reminders sent                  │
└─────────────────────────────────────────┘
```

### Implementation

```typescript
// Scheduled job: Run every hour
async function processReviewRequests(): Promise<void> {
  const now = new Date();

  // Find bookings needing review requests
  const bookings = await prisma.booking.findMany({
    where: {
      status: 'COMPLETED',
      review: null,
      serviceDate: {
        // Within review window (30 days)
        gte: subDays(now, 30),
        // At least 2 hours old
        lte: subHours(now, 2)
      }
    },
    include: {
      user: true,
      provider: true,
      service: true
    }
  });

  for (const booking of bookings) {
    const hoursSinceService = differenceInHours(now, booking.serviceDate);
    const daysSinceService = differenceInDays(now, booking.serviceDate);

    // Determine which notification to send
    if (!booking.reviewRequestSentAt && hoursSinceService >= 2) {
      // Initial request (2+ hours)
      await sendInitialReviewRequest(booking);
      await markReviewRequestSent(booking.id);
    } else if (daysSinceService >= 3 && daysSinceService < 4) {
      // First reminder (day 3)
      await sendReviewReminder(booking, 'first');
    } else if (daysSinceService >= 7 && daysSinceService < 8) {
      // Final reminder (day 7)
      await sendReviewReminder(booking, 'final');
    }
  }
}

// Email template data
interface ReviewRequestEmail {
  to: string;
  subject: string;
  templateId: string;
  data: {
    userName: string;
    providerName: string;
    serviceName: string;
    serviceDate: string;
    reviewUrl: string;
    daysRemaining?: number;
  };
}

async function sendInitialReviewRequest(booking: BookingWithRelations): Promise<void> {
  await sendEmail({
    to: booking.user.email,
    subject: `How was your ${booking.service.name} at ${booking.provider.name}?`,
    templateId: 'review-request-initial',
    data: {
      userName: booking.user.firstName,
      providerName: booking.provider.name,
      serviceName: booking.service.name,
      serviceDate: format(booking.serviceDate, 'MMMM d, yyyy'),
      reviewUrl: `${APP_URL}/review/${booking.id}`
    }
  });

  await sendPushNotification(booking.user.id, {
    title: 'How was your experience?',
    body: `Rate your ${booking.service.name} at ${booking.provider.name}`,
    data: { type: 'review_request', bookingId: booking.id }
  });
}

async function sendReviewReminder(
  booking: BookingWithRelations,
  type: 'first' | 'final'
): Promise<void> {
  const daysRemaining = 30 - differenceInDays(new Date(), booking.serviceDate);

  if (type === 'first') {
    // Push only
    await sendPushNotification(booking.user.id, {
      title: 'Share your experience',
      body: `How was ${booking.provider.name}? Tap to review.`,
      data: { type: 'review_reminder', bookingId: booking.id }
    });
  } else {
    // Email for final reminder
    await sendEmail({
      to: booking.user.email,
      subject: `Last chance to review ${booking.provider.name}`,
      templateId: 'review-request-final',
      data: {
        userName: booking.user.firstName,
        providerName: booking.provider.name,
        serviceName: booking.service.name,
        serviceDate: format(booking.serviceDate, 'MMMM d, yyyy'),
        reviewUrl: `${APP_URL}/review/${booking.id}`,
        daysRemaining
      }
    });
  }
}
```

### User Preferences

```typescript
interface ReviewNotificationPreferences {
  receiveReviewRequests: boolean;      // Master toggle
  emailRequests: boolean;              // Email channel
  pushRequests: boolean;               // Push notification channel
  maxReminders: number;                // 0-3 (0 = initial only)
}

// Default preferences:
const DEFAULT_REVIEW_PREFS: ReviewNotificationPreferences = {
  receiveReviewRequests: true,
  emailRequests: true,
  pushRequests: true,
  maxReminders: 2  // Initial + 2 reminders
};
```

---

## Acceptance Criteria

### AC1: Create Review

```gherkin
Feature: Create Review

  Scenario: User creates review for completed booking
    Given I am logged in as a user
    And I have a completed booking from 5 days ago
    And I have not reviewed this booking
    When I navigate to the review form for this booking
    And I select 4 stars for overall rating
    And I enter "Great service, will come back!" as the review text
    And I submit the review
    Then the review should be created with status "PUBLISHED"
    And the provider's rating should be recalculated
    And I should see a success message

  Scenario: User cannot review without completed booking
    Given I am logged in as a user
    And I try to review a booking I don't own
    Then I should see an error "Invalid booking"

  Scenario: User cannot review expired booking
    Given I am logged in as a user
    And I have a completed booking from 35 days ago
    When I try to create a review
    Then I should see an error "Review window expired"

  Scenario: Review text minimum length
    Given I am creating a review
    When I enter "Good" as the review text (4 characters)
    And I submit the review
    Then I should see an error "Review must be at least 10 characters"
```

### AC2: Update Review

```gherkin
Feature: Update Review

  Scenario: User updates their review within edit window
    Given I have a review created 10 days ago
    When I update the overall rating to 5 stars
    And I update the text to "Even better than I remembered!"
    And I save the changes
    Then the review should be updated
    And the "edited" badge should appear
    And the provider's rating should be recalculated

  Scenario: User cannot update review after edit window
    Given I have a review created 35 days ago
    When I try to edit the review
    Then I should see an error "Edit window expired"
```

### AC3: Provider Response

```gherkin
Feature: Provider Response

  Scenario: Provider responds to a review
    Given I am logged in as a provider owner
    And there is a review on my provider profile
    When I click "Respond"
    And I enter "Thank you for your kind words!"
    And I submit the response
    Then the response should appear below the review
    And the reviewer should be notified

  Scenario: Provider cannot respond to other provider's reviews
    Given I am logged in as a provider owner
    And there is a review on a different provider
    When I try to respond
    Then I should see an error "Not authorized"
```

### AC4: Report Review

```gherkin
Feature: Report Review

  Scenario: User reports inappropriate review
    Given I am logged in as a user
    And I see a review with inappropriate content
    When I click "Report"
    And I select "Inappropriate content" as the reason
    And I submit the report
    Then the report should be created
    And I should see "Report submitted"
    And the review should be added to moderation queue

  Scenario: User cannot report same review twice
    Given I have already reported a review
    When I try to report it again
    Then I should see an error "Already reported"
```

### AC5: Helpful Votes

```gherkin
Feature: Helpful Votes

  Scenario: User marks review as helpful
    Given I am viewing a review
    When I click "Helpful"
    Then the helpful count should increase by 1
    And my vote should be recorded

  Scenario: User removes helpful vote
    Given I have marked a review as helpful
    When I click "Helpful" again
    Then the helpful count should decrease by 1
    And my vote should be removed
```

### AC6: Rating Calculation

```gherkin
Feature: Rating Calculation

  Scenario: New provider rating not displayed
    Given a provider has 2 reviews
    Then the provider rating should show "Not enough reviews"

  Scenario: Provider rating displayed with Bayesian average
    Given a provider has 10 reviews with average 4.8
    And the platform average is 4.0
    And the confidence value is 5
    Then the displayed rating should be approximately 4.53

  Scenario: Rating recalculates on review changes
    Given a provider has rating 4.5 from 20 reviews
    When a new 5-star review is added
    Then the rating should be recalculated and updated
```

### AC7: Review Display

```gherkin
Feature: Review Display

  Scenario: Reviews sorted by most recent
    Given a provider has 50 reviews
    When I view the reviews with sort "recent"
    Then reviews should be ordered by creation date descending

  Scenario: Reviews filtered by rating
    Given a provider has reviews with various ratings
    When I filter by "5 stars"
    Then only 5-star reviews should be displayed

  Scenario: Verified badge displayed
    Given I am viewing a review
    And the review is from a verified booking
    Then I should see the "Verified" badge
```

### AC8: Review Request Flow

```gherkin
Feature: Review Request Flow

  Scenario: Initial review request sent
    Given I completed a booking 3 hours ago
    When the review request job runs
    Then I should receive an email asking for a review
    And I should receive a push notification

  Scenario: First reminder sent
    Given I completed a booking 3 days ago
    And I have not written a review
    When the review request job runs
    Then I should receive a push notification reminder

  Scenario: Final reminder sent
    Given I completed a booking 7 days ago
    And I have not written a review
    When the review request job runs
    Then I should receive an email with days remaining

  Scenario: No reminders after review window
    Given I completed a booking 31 days ago
    And I have not written a review
    When the review request job runs
    Then I should not receive any notifications
```

### AC9: Moderation

```gherkin
Feature: Moderation

  Scenario: Review with profanity is flagged
    Given I am creating a review
    When I submit text containing profanity
    Then the profanity should be replaced with asterisks
    And the review should be flagged for moderation

  Scenario: Spam review is held for moderation
    Given I am a new user with no reviews
    And I submit 5 reviews in 10 minutes
    Then the reviews should be set to "PENDING_MODERATION"

  Scenario: Admin moderates reported review
    Given there is a review with 3 reports
    When an admin reviews the report queue
    And decides to hide the review
    Then the review status should be "HIDDEN"
    And all reports should be marked "ACTION_TAKEN"
    And the provider rating should be recalculated
```

---

## Appendix: Database Migration

```sql
-- Migration: Create Reviews Tables
-- Run after booking and provider tables exist

-- Create enums
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING_MODERATION', 'PUBLISHED', 'HIDDEN', 'DELETED');
CREATE TYPE "ReportReason" AS ENUM ('SPAM', 'INAPPROPRIATE_CONTENT', 'FAKE_REVIEW', 'HARASSMENT', 'PERSONAL_INFORMATION', 'WRONG_BUSINESS', 'OTHER');
CREATE TYPE "ReportStatus" AS ENUM ('PENDING', 'REVIEWED', 'DISMISSED', 'ACTION_TAKEN');

-- Create Review table
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "overallRating" INTEGER NOT NULL,
    "serviceQuality" INTEGER,
    "cleanliness" INTEGER,
    "valueForMoney" INTEGER,
    "punctuality" INTEGER,
    "text" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT true,
    "helpfulCount" INTEGER NOT NULL DEFAULT 0,
    "reportCount" INTEGER NOT NULL DEFAULT 0,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "serviceDate" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Review_bookingId_key" UNIQUE ("bookingId"),
    CONSTRAINT "Review_overallRating_check" CHECK ("overallRating" >= 1 AND "overallRating" <= 5),
    CONSTRAINT "Review_serviceQuality_check" CHECK ("serviceQuality" IS NULL OR ("serviceQuality" >= 1 AND "serviceQuality" <= 5)),
    CONSTRAINT "Review_cleanliness_check" CHECK ("cleanliness" IS NULL OR ("cleanliness" >= 1 AND "cleanliness" <= 5)),
    CONSTRAINT "Review_valueForMoney_check" CHECK ("valueForMoney" IS NULL OR ("valueForMoney" >= 1 AND "valueForMoney" <= 5)),
    CONSTRAINT "Review_punctuality_check" CHECK ("punctuality" IS NULL OR ("punctuality" >= 1 AND "punctuality" <= 5))
);

-- Create indexes
CREATE INDEX "idx_reviews_provider_published" ON "Review"("providerId", "status", "createdAt" DESC) WHERE "status" = 'PUBLISHED';
CREATE INDEX "idx_reviews_user" ON "Review"("userId");
CREATE INDEX "idx_reviews_rating" ON "Review"("overallRating");

-- Add foreign keys
ALTER TABLE "Review" ADD CONSTRAINT "Review_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE CASCADE;

-- Create ReviewPhoto table
CREATE TABLE "ReviewPhoto" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "caption" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewPhoto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_review_photos" ON "ReviewPhoto"("reviewId");
ALTER TABLE "ReviewPhoto" ADD CONSTRAINT "ReviewPhoto_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE;

-- Create ReviewResponse table
CREATE TABLE "ReviewResponse" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewResponse_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReviewResponse_reviewId_key" UNIQUE ("reviewId")
);

CREATE INDEX "idx_review_response_provider" ON "ReviewResponse"("providerId");
ALTER TABLE "ReviewResponse" ADD CONSTRAINT "ReviewResponse_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE;
ALTER TABLE "ReviewResponse" ADD CONSTRAINT "ReviewResponse_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE CASCADE;

-- Create ReviewReport table
CREATE TABLE "ReviewReport" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "description" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "resolution" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReviewReport_reviewId_reporterId_key" UNIQUE ("reviewId", "reporterId")
);

CREATE INDEX "idx_review_reports_status" ON "ReviewReport"("status");
CREATE INDEX "idx_review_reports_review" ON "ReviewReport"("reviewId");
ALTER TABLE "ReviewReport" ADD CONSTRAINT "ReviewReport_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE;
ALTER TABLE "ReviewReport" ADD CONSTRAINT "ReviewReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE;

-- Create ReviewHelpful table
CREATE TABLE "ReviewHelpful" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isHelpful" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewHelpful_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReviewHelpful_reviewId_userId_key" UNIQUE ("reviewId", "userId")
);

CREATE INDEX "idx_review_helpful_review" ON "ReviewHelpful"("reviewId");
ALTER TABLE "ReviewHelpful" ADD CONSTRAINT "ReviewHelpful_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE;
ALTER TABLE "ReviewHelpful" ADD CONSTRAINT "ReviewHelpful_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;

-- Add denormalized fields to Provider table
ALTER TABLE "Provider" ADD COLUMN "avgRating" DOUBLE PRECISION;
ALTER TABLE "Provider" ADD COLUMN "reviewCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Provider" ADD COLUMN "ratingDistribution" JSONB;
ALTER TABLE "Provider" ADD COLUMN "avgServiceQuality" DOUBLE PRECISION;
ALTER TABLE "Provider" ADD COLUMN "avgCleanliness" DOUBLE PRECISION;
ALTER TABLE "Provider" ADD COLUMN "avgValueForMoney" DOUBLE PRECISION;
ALTER TABLE "Provider" ADD COLUMN "avgPunctuality" DOUBLE PRECISION;

-- Add review tracking to Booking table
ALTER TABLE "Booking" ADD COLUMN "reviewRequestSentAt" TIMESTAMP(3);
```

---

*Specification Version: 1.0*
*Last Updated: February 4, 2026*
*Author: Whereto Engineering Team*
