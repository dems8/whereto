# Whereto Provider Domain - Technical Specification

**Version:** 1.0
**Date:** February 4, 2026
**Status:** Implementation Ready

---

## Table of Contents

1. [Overview](#1-overview)
2. [Database Schema](#2-database-schema)
3. [API Endpoints](#3-api-endpoints)
4. [Frontend Components](#4-frontend-components)
5. [Provider Onboarding Flow](#5-provider-onboarding-flow)
6. [Availability Logic](#6-availability-logic)
7. [Acceptance Criteria](#7-acceptance-criteria)

---

## 1. Overview

The Provider domain handles all functionality related to service businesses (salons, barbers, spas, auto services, etc.) who list their services and availability on the Whereto platform.

### Key Capabilities

- Provider registration and onboarding
- Service catalog management
- Staff management (for multi-staff providers)
- Business hours and special hours configuration
- Image gallery management
- Amenities configuration
- Real-time availability calculation

### Domain Boundaries

This specification covers:
- Provider entity and related data models
- Provider-facing APIs and management interfaces
- Availability calculation logic

Out of scope (covered in other specs):
- Booking/reservation creation (03-BOOKING.md)
- Consumer search and discovery (04-SEARCH.md)
- Payments and payouts (05-PAYMENTS.md)
- Reviews and ratings (06-REVIEWS.md)

---

## 2. Database Schema

### 2.1 Entity Relationship Diagram

```
┌─────────────────┐       ┌──────────────────┐
│   ServiceCategory│◄──────│     Service      │
└─────────────────┘       └──────────────────┘
                                   │
                                   │ many-to-one
                                   ▼
┌─────────────────┐       ┌──────────────────┐       ┌─────────────────┐
│     Staff       │◄──────│    Provider      │──────►│  BusinessHours  │
└─────────────────┘       └──────────────────┘       └─────────────────┘
                                   │
                    ┌──────────────┼──────────────┐
                    ▼              ▼              ▼
          ┌─────────────┐  ┌─────────────┐  ┌─────────────┐
          │ProviderImage│  │SpecialHours │  │  Amenity    │
          └─────────────┘  └─────────────┘  └─────────────┘
```

### 2.2 Prisma Schema

```prisma
// ============================================
// PROVIDER DOMAIN MODELS
// ============================================

model Provider {
  id                String            @id @default(cuid())

  // Basic Information
  businessName      String
  slug              String            @unique
  description       String?           @db.Text

  // Contact Information
  email             String
  phone             String
  website           String?

  // Location
  addressLine1      String
  addressLine2      String?
  city              String
  state             String
  postalCode        String
  country           String            @default("US")
  latitude          Float?
  longitude         Float?

  // Business Settings
  timezone          String            @default("America/New_York")
  currency          String            @default("USD")
  bookingLeadTime   Int               @default(60)     // minutes before appointment can be booked
  bookingWindow     Int               @default(30)     // days in advance bookings are allowed
  bufferTime        Int               @default(0)      // minutes between appointments
  cancellationPolicy String?          @db.Text

  // Status
  status            ProviderStatus    @default(PENDING)
  isVerified        Boolean           @default(false)
  isFeatured        Boolean           @default(false)

  // Stripe Integration
  stripeAccountId   String?           @unique
  stripeOnboarded   Boolean           @default(false)

  // Metadata
  createdAt         DateTime          @default(now())
  updatedAt         DateTime          @updatedAt

  // Relations
  ownerId           String
  owner             User              @relation(fields: [ownerId], references: [id])
  services          Service[]
  staff             Staff[]
  businessHours     BusinessHours[]
  specialHours      SpecialHours[]
  images            ProviderImage[]
  amenities         ProviderAmenity[]
  bookings          Booking[]
  reviews           Review[]

  // Indexes
  @@index([ownerId])
  @@index([status])
  @@index([city, state])
  @@index([latitude, longitude])
  @@map("providers")
}

enum ProviderStatus {
  PENDING           // Awaiting approval
  ACTIVE            // Live and accepting bookings
  SUSPENDED         // Temporarily disabled
  INACTIVE          // Provider chose to deactivate
}

model ServiceCategory {
  id          String    @id @default(cuid())
  name        String    @unique
  slug        String    @unique
  description String?
  icon        String?   // Icon name or URL
  sortOrder   Int       @default(0)
  isActive    Boolean   @default(true)

  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  // Relations
  services    Service[]

  @@map("service_categories")
}

model Service {
  id              String          @id @default(cuid())

  // Basic Information
  name            String
  description     String?         @db.Text

  // Pricing
  price           Decimal         @db.Decimal(10, 2)
  priceType       PriceType       @default(FIXED)
  priceMin        Decimal?        @db.Decimal(10, 2)  // For RANGE pricing
  priceMax        Decimal?        @db.Decimal(10, 2)  // For RANGE pricing

  // Duration
  duration        Int             // minutes
  bufferBefore    Int             @default(0)  // prep time in minutes
  bufferAfter     Int             @default(0)  // cleanup time in minutes

  // Availability
  isActive        Boolean         @default(true)
  maxAdvanceBooking Int?          // Override provider's bookingWindow (days)

  // Categorization
  sortOrder       Int             @default(0)

  // Metadata
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt

  // Relations
  providerId      String
  provider        Provider        @relation(fields: [providerId], references: [id], onDelete: Cascade)
  categoryId      String
  category        ServiceCategory @relation(fields: [categoryId], references: [id])
  staffServices   StaffService[]
  bookings        Booking[]

  @@index([providerId])
  @@index([categoryId])
  @@index([providerId, isActive])
  @@map("services")
}

enum PriceType {
  FIXED             // Exact price
  STARTING_AT       // "From $X"
  RANGE             // "$X - $Y"
  FREE              // Consultation, etc.
}

model Staff {
  id              String          @id @default(cuid())

  // Personal Information
  firstName       String
  lastName        String
  email           String?
  phone           String?
  bio             String?         @db.Text
  avatarUrl       String?

  // Work Settings
  isActive        Boolean         @default(true)
  acceptsBookings Boolean         @default(true)
  displayOrder    Int             @default(0)

  // Color for calendar display
  calendarColor   String          @default("#3B82F6")

  // Metadata
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt

  // Relations
  providerId      String
  provider        Provider        @relation(fields: [providerId], references: [id], onDelete: Cascade)
  services        StaffService[]
  businessHours   StaffBusinessHours[]
  bookings        Booking[]

  // Linked user account (optional - for staff portal access)
  userId          String?         @unique
  user            User?           @relation(fields: [userId], references: [id])

  @@index([providerId])
  @@index([providerId, isActive])
  @@map("staff")
}

// Junction table for staff <-> service (which staff can perform which services)
model StaffService {
  id        String   @id @default(cuid())
  staffId   String
  staff     Staff    @relation(fields: [staffId], references: [id], onDelete: Cascade)
  serviceId String
  service   Service  @relation(fields: [serviceId], references: [id], onDelete: Cascade)

  // Optional overrides
  customDuration  Int?            // Override service duration for this staff
  customPrice     Decimal?        @db.Decimal(10, 2)  // Override price

  createdAt DateTime @default(now())

  @@unique([staffId, serviceId])
  @@map("staff_services")
}

model BusinessHours {
  id          String    @id @default(cuid())

  dayOfWeek   Int       // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  isOpen      Boolean   @default(true)
  openTime    String    // "09:00" (24-hour format)
  closeTime   String    // "17:00" (24-hour format)

  // Break time (optional)
  breakStart  String?   // "12:00"
  breakEnd    String?   // "13:00"

  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  // Relations
  providerId  String
  provider    Provider  @relation(fields: [providerId], references: [id], onDelete: Cascade)

  @@unique([providerId, dayOfWeek])
  @@map("business_hours")
}

// Staff-specific working hours (overrides provider hours)
model StaffBusinessHours {
  id          String    @id @default(cuid())

  dayOfWeek   Int       // 0-6
  isWorking   Boolean   @default(true)
  startTime   String    // "09:00"
  endTime     String    // "17:00"

  // Break time (optional)
  breakStart  String?
  breakEnd    String?

  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  // Relations
  staffId     String
  staff       Staff     @relation(fields: [staffId], references: [id], onDelete: Cascade)

  @@unique([staffId, dayOfWeek])
  @@map("staff_business_hours")
}

model SpecialHours {
  id          String    @id @default(cuid())

  date        DateTime  @db.Date
  isClosed    Boolean   @default(false)

  // If not closed, custom hours for this date
  openTime    String?   // "10:00"
  closeTime   String?   // "14:00"

  reason      String?   // "Christmas", "Staff Training", etc.

  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  // Relations
  providerId  String
  provider    Provider  @relation(fields: [providerId], references: [id], onDelete: Cascade)

  @@unique([providerId, date])
  @@index([providerId, date])
  @@map("special_hours")
}

model ProviderImage {
  id          String    @id @default(cuid())

  url         String
  thumbnailUrl String?
  alt         String?
  caption     String?

  // Image type
  imageType   ImageType @default(GALLERY)
  sortOrder   Int       @default(0)

  // Metadata
  width       Int?
  height      Int?
  sizeBytes   Int?

  createdAt   DateTime  @default(now())

  // Relations
  providerId  String
  provider    Provider  @relation(fields: [providerId], references: [id], onDelete: Cascade)

  @@index([providerId])
  @@index([providerId, imageType])
  @@map("provider_images")
}

enum ImageType {
  LOGO
  COVER
  GALLERY
}

model Amenity {
  id          String            @id @default(cuid())
  name        String            @unique
  slug        String            @unique
  icon        String?           // Icon name
  description String?
  isActive    Boolean           @default(true)

  createdAt   DateTime          @default(now())

  // Relations
  providers   ProviderAmenity[]

  @@map("amenities")
}

// Junction table for provider <-> amenity
model ProviderAmenity {
  id          String    @id @default(cuid())
  providerId  String
  provider    Provider  @relation(fields: [providerId], references: [id], onDelete: Cascade)
  amenityId   String
  amenity     Amenity   @relation(fields: [amenityId], references: [id], onDelete: Cascade)

  createdAt   DateTime  @default(now())

  @@unique([providerId, amenityId])
  @@map("provider_amenities")
}

// ============================================
// SEED DATA REFERENCE
// ============================================

// Service Categories (to seed):
// - Hair (haircuts, coloring, styling)
// - Nails (manicure, pedicure, nail art)
// - Skin & Facial (facials, peels, treatments)
// - Massage (Swedish, deep tissue, sports)
// - Spa & Wellness (body wraps, aromatherapy)
// - Barber (men's cuts, beard trims, shaves)
// - Makeup (bridal, special occasion)
// - Waxing & Hair Removal
// - Brows & Lashes (threading, extensions)
// - Tattoo & Piercing

// Amenities (to seed):
// - Free Parking
// - Street Parking
// - Wheelchair Accessible
// - WiFi
// - Restroom
// - Air Conditioning
// - Accepts Credit Cards
// - Online Booking
// - Walk-ins Welcome
// - Private Room Available
// - Gender Neutral
// - LGBTQ+ Friendly
// - Kids Friendly
```

### 2.3 Database Indexes Strategy

```sql
-- Additional indexes for performance (add via Prisma migration)

-- Geospatial queries
CREATE INDEX idx_providers_location ON providers USING GIST (
  ll_to_earth(latitude, longitude)
);

-- Full-text search on business name and description
CREATE INDEX idx_providers_search ON providers USING GIN (
  to_tsvector('english', business_name || ' ' || COALESCE(description, ''))
);

-- Service search
CREATE INDEX idx_services_search ON services USING GIN (
  to_tsvector('english', name || ' ' || COALESCE(description, ''))
);
```

---

## 3. API Endpoints

### 3.1 Provider Endpoints

#### GET /providers

List and search providers.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `q` | string | No | Search query (name, description) |
| `categoryId` | string | No | Filter by service category |
| `city` | string | No | Filter by city |
| `state` | string | No | Filter by state |
| `lat` | number | No | Latitude for proximity search |
| `lng` | number | No | Longitude for proximity search |
| `radius` | number | No | Search radius in miles (default: 25) |
| `amenities` | string[] | No | Filter by amenity slugs |
| `minRating` | number | No | Minimum average rating (1-5) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 20, max: 100) |
| `sortBy` | string | No | Sort field: `distance`, `rating`, `name`, `newest` |

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "clx1234567890",
      "businessName": "Bella's Beauty Salon",
      "slug": "bellas-beauty-salon",
      "description": "Full-service salon specializing in color and cuts",
      "phone": "+1-555-123-4567",
      "address": {
        "line1": "123 Main Street",
        "line2": "Suite 100",
        "city": "Austin",
        "state": "TX",
        "postalCode": "78701",
        "country": "US"
      },
      "location": {
        "lat": 30.2672,
        "lng": -97.7431
      },
      "distance": 2.4,
      "rating": {
        "average": 4.8,
        "count": 127
      },
      "priceRange": "$$",
      "isVerified": true,
      "coverImage": "https://cdn.whereto.com/images/...",
      "categories": ["Hair", "Nails"],
      "amenities": ["Free Parking", "WiFi", "Wheelchair Accessible"]
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 156,
    "totalPages": 8
  }
}
```

**Error Responses:**
- `400 Bad Request` - Invalid parameters

---

#### GET /providers/:id

Get single provider details.

**Path Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | string | Yes | Provider ID or slug |

**Response (200 OK):**
```json
{
  "id": "clx1234567890",
  "businessName": "Bella's Beauty Salon",
  "slug": "bellas-beauty-salon",
  "description": "Full-service salon specializing in color and cuts...",
  "email": "contact@bellasbeauty.com",
  "phone": "+1-555-123-4567",
  "website": "https://bellasbeauty.com",
  "address": {
    "line1": "123 Main Street",
    "line2": "Suite 100",
    "city": "Austin",
    "state": "TX",
    "postalCode": "78701",
    "country": "US"
  },
  "location": {
    "lat": 30.2672,
    "lng": -97.7431
  },
  "timezone": "America/Chicago",
  "settings": {
    "bookingLeadTime": 60,
    "bookingWindow": 30,
    "bufferTime": 15,
    "cancellationPolicy": "Free cancellation up to 24 hours before..."
  },
  "status": "ACTIVE",
  "isVerified": true,
  "isFeatured": false,
  "rating": {
    "average": 4.8,
    "count": 127,
    "breakdown": {
      "5": 98,
      "4": 22,
      "3": 5,
      "2": 1,
      "1": 1
    }
  },
  "businessHours": [
    {
      "dayOfWeek": 0,
      "dayName": "Sunday",
      "isOpen": false,
      "openTime": null,
      "closeTime": null
    },
    {
      "dayOfWeek": 1,
      "dayName": "Monday",
      "isOpen": true,
      "openTime": "09:00",
      "closeTime": "18:00",
      "breakStart": "12:00",
      "breakEnd": "13:00"
    }
  ],
  "images": {
    "logo": "https://cdn.whereto.com/...",
    "cover": "https://cdn.whereto.com/...",
    "gallery": [
      {
        "id": "img_123",
        "url": "https://cdn.whereto.com/...",
        "thumbnailUrl": "https://cdn.whereto.com/...",
        "alt": "Salon interior",
        "caption": "Our newly renovated space"
      }
    ]
  },
  "amenities": [
    {
      "id": "amenity_123",
      "name": "Free Parking",
      "slug": "free-parking",
      "icon": "parking"
    }
  ],
  "serviceCategories": [
    {
      "id": "cat_123",
      "name": "Hair",
      "slug": "hair",
      "serviceCount": 12
    }
  ],
  "staff": [
    {
      "id": "staff_123",
      "firstName": "Sarah",
      "lastName": "Johnson",
      "avatarUrl": "https://cdn.whereto.com/...",
      "bio": "10 years experience in color correction"
    }
  ],
  "createdAt": "2024-01-15T10:30:00Z",
  "updatedAt": "2024-02-01T14:20:00Z"
}
```

**Error Responses:**
- `404 Not Found` - Provider not found

---

#### POST /providers

Create a new provider (onboarding).

**Authorization:** Bearer token (authenticated user)

**Request Body:**
```json
{
  "businessName": "Bella's Beauty Salon",
  "description": "Full-service salon specializing in color and cuts",
  "email": "contact@bellasbeauty.com",
  "phone": "+1-555-123-4567",
  "website": "https://bellasbeauty.com",
  "address": {
    "line1": "123 Main Street",
    "line2": "Suite 100",
    "city": "Austin",
    "state": "TX",
    "postalCode": "78701",
    "country": "US"
  },
  "timezone": "America/Chicago",
  "categoryIds": ["cat_hair", "cat_nails"]
}
```

**Validation Rules:**
| Field | Rules |
|-------|-------|
| `businessName` | Required, 2-100 characters |
| `email` | Required, valid email format |
| `phone` | Required, valid phone format (E.164 or national) |
| `website` | Optional, valid URL format |
| `address.line1` | Required, 5-200 characters |
| `address.city` | Required, 2-100 characters |
| `address.state` | Required, 2-50 characters |
| `address.postalCode` | Required, valid format for country |
| `address.country` | Required, ISO 3166-1 alpha-2 code |
| `timezone` | Required, valid IANA timezone |
| `categoryIds` | Required, at least one valid category ID |

**Response (201 Created):**
```json
{
  "id": "clx1234567890",
  "businessName": "Bella's Beauty Salon",
  "slug": "bellas-beauty-salon",
  "status": "PENDING",
  "onboardingStep": "SERVICES",
  "createdAt": "2024-02-04T10:30:00Z"
}
```

**Error Responses:**
- `400 Bad Request` - Validation errors
- `401 Unauthorized` - Not authenticated
- `409 Conflict` - Business name/slug already exists

---

#### PUT /providers/:id

Update provider details.

**Authorization:** Bearer token (provider owner or admin)

**Request Body:**
```json
{
  "businessName": "Bella's Beauty Studio",
  "description": "Updated description...",
  "phone": "+1-555-987-6543",
  "website": "https://bellasbeautystudio.com",
  "address": {
    "line1": "456 Oak Avenue",
    "city": "Austin",
    "state": "TX",
    "postalCode": "78702"
  },
  "settings": {
    "bookingLeadTime": 120,
    "bookingWindow": 60,
    "bufferTime": 15,
    "cancellationPolicy": "24-hour cancellation required..."
  },
  "amenityIds": ["amenity_parking", "amenity_wifi"]
}
```

**Response (200 OK):**
```json
{
  "id": "clx1234567890",
  "businessName": "Bella's Beauty Studio",
  "slug": "bellas-beauty-studio",
  "updatedAt": "2024-02-04T15:45:00Z"
}
```

**Error Responses:**
- `400 Bad Request` - Validation errors
- `401 Unauthorized` - Not authenticated
- `403 Forbidden` - Not authorized to update this provider
- `404 Not Found` - Provider not found

---

#### DELETE /providers/:id

Deactivate a provider (soft delete).

**Authorization:** Bearer token (provider owner or admin)

**Response (200 OK):**
```json
{
  "id": "clx1234567890",
  "status": "INACTIVE",
  "deactivatedAt": "2024-02-04T16:00:00Z"
}
```

**Error Responses:**
- `401 Unauthorized` - Not authenticated
- `403 Forbidden` - Not authorized
- `404 Not Found` - Provider not found
- `409 Conflict` - Has pending bookings (must cancel first)

---

### 3.2 Service Endpoints

#### GET /providers/:id/services

List services for a provider.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `categoryId` | string | No | Filter by category |
| `staffId` | string | No | Filter by staff who can perform |
| `active` | boolean | No | Filter active/inactive (default: true) |

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "svc_123",
      "name": "Women's Haircut",
      "description": "Consultation, shampoo, cut, and style",
      "price": 65.00,
      "priceType": "FIXED",
      "duration": 60,
      "bufferBefore": 0,
      "bufferAfter": 10,
      "isActive": true,
      "category": {
        "id": "cat_hair",
        "name": "Hair",
        "slug": "hair"
      },
      "staff": [
        {
          "id": "staff_123",
          "firstName": "Sarah",
          "lastName": "Johnson"
        }
      ]
    }
  ],
  "categories": [
    {
      "id": "cat_hair",
      "name": "Hair",
      "count": 8
    }
  ]
}
```

---

#### POST /providers/:id/services

Create a new service.

**Authorization:** Bearer token (provider owner or admin)

**Request Body:**
```json
{
  "name": "Women's Haircut",
  "description": "Consultation, shampoo, cut, and style",
  "categoryId": "cat_hair",
  "price": 65.00,
  "priceType": "FIXED",
  "duration": 60,
  "bufferBefore": 0,
  "bufferAfter": 10,
  "staffIds": ["staff_123", "staff_456"]
}
```

**Validation Rules:**
| Field | Rules |
|-------|-------|
| `name` | Required, 2-100 characters |
| `description` | Optional, max 1000 characters |
| `categoryId` | Required, valid category ID |
| `price` | Required if FIXED/STARTING_AT, >= 0 |
| `priceMin/priceMax` | Required if RANGE type |
| `priceType` | Required, one of: FIXED, STARTING_AT, RANGE, FREE |
| `duration` | Required, 5-480 minutes |
| `bufferBefore` | Optional, 0-60 minutes |
| `bufferAfter` | Optional, 0-60 minutes |
| `staffIds` | Optional, array of valid staff IDs |

**Response (201 Created):**
```json
{
  "id": "svc_789",
  "name": "Women's Haircut",
  "createdAt": "2024-02-04T10:30:00Z"
}
```

---

#### PUT /providers/:id/services/:serviceId

Update a service.

**Authorization:** Bearer token (provider owner or admin)

**Request Body:**
```json
{
  "name": "Women's Haircut & Style",
  "price": 75.00,
  "duration": 75,
  "isActive": true,
  "staffIds": ["staff_123", "staff_456", "staff_789"]
}
```

**Response (200 OK):**
```json
{
  "id": "svc_789",
  "name": "Women's Haircut & Style",
  "updatedAt": "2024-02-04T15:00:00Z"
}
```

---

#### DELETE /providers/:id/services/:serviceId

Delete a service (soft delete - marks inactive).

**Authorization:** Bearer token (provider owner or admin)

**Response (200 OK):**
```json
{
  "id": "svc_789",
  "isActive": false,
  "deletedAt": "2024-02-04T16:00:00Z"
}
```

**Error Responses:**
- `409 Conflict` - Has future bookings (offer to deactivate instead)

---

### 3.3 Availability Endpoints

#### GET /providers/:id/availability

Get provider availability for booking.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `serviceId` | string | Yes | Service to check availability for |
| `staffId` | string | No | Specific staff member (optional) |
| `startDate` | string | Yes | Start date (ISO 8601) |
| `endDate` | string | No | End date (default: startDate + 7 days) |

**Response (200 OK):**
```json
{
  "providerId": "clx1234567890",
  "serviceId": "svc_123",
  "service": {
    "name": "Women's Haircut",
    "duration": 60,
    "price": 65.00
  },
  "timezone": "America/Chicago",
  "availability": [
    {
      "date": "2024-02-05",
      "dayOfWeek": 1,
      "isOpen": true,
      "slots": [
        {
          "startTime": "09:00",
          "endTime": "10:00",
          "staffId": "staff_123",
          "staffName": "Sarah Johnson"
        },
        {
          "startTime": "09:00",
          "endTime": "10:00",
          "staffId": "staff_456",
          "staffName": "Mike Chen"
        },
        {
          "startTime": "10:15",
          "endTime": "11:15",
          "staffId": "staff_123",
          "staffName": "Sarah Johnson"
        }
      ]
    },
    {
      "date": "2024-02-06",
      "dayOfWeek": 2,
      "isOpen": true,
      "slots": []
    }
  ]
}
```

---

#### PUT /providers/:id/availability

Update business hours and availability settings.

**Authorization:** Bearer token (provider owner or admin)

**Request Body:**
```json
{
  "businessHours": [
    {
      "dayOfWeek": 0,
      "isOpen": false
    },
    {
      "dayOfWeek": 1,
      "isOpen": true,
      "openTime": "09:00",
      "closeTime": "18:00",
      "breakStart": "12:00",
      "breakEnd": "13:00"
    },
    {
      "dayOfWeek": 2,
      "isOpen": true,
      "openTime": "09:00",
      "closeTime": "18:00"
    }
  ],
  "specialHours": [
    {
      "date": "2024-12-25",
      "isClosed": true,
      "reason": "Christmas Day"
    },
    {
      "date": "2024-12-24",
      "isClosed": false,
      "openTime": "09:00",
      "closeTime": "14:00",
      "reason": "Christmas Eve - Early Close"
    }
  ],
  "settings": {
    "bookingLeadTime": 60,
    "bookingWindow": 30,
    "bufferTime": 15
  }
}
```

**Validation Rules:**
| Field | Rules |
|-------|-------|
| `businessHours[].dayOfWeek` | Required, 0-6 |
| `businessHours[].isOpen` | Required, boolean |
| `businessHours[].openTime` | Required if isOpen, HH:MM format |
| `businessHours[].closeTime` | Required if isOpen, HH:MM format, > openTime |
| `specialHours[].date` | Required, ISO date, future date |
| `bookingLeadTime` | Optional, 0-10080 (minutes, max 1 week) |
| `bookingWindow` | Optional, 1-365 (days) |
| `bufferTime` | Optional, 0-120 (minutes) |

**Response (200 OK):**
```json
{
  "providerId": "clx1234567890",
  "updatedAt": "2024-02-04T10:30:00Z",
  "businessHours": [...],
  "specialHours": [...]
}
```

---

### 3.4 Staff Endpoints

#### GET /providers/:id/staff

List staff members.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `active` | boolean | No | Filter by active status |
| `serviceId` | string | No | Filter by service capability |

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "staff_123",
      "firstName": "Sarah",
      "lastName": "Johnson",
      "email": "sarah@bellasbeauty.com",
      "phone": "+1-555-111-2222",
      "bio": "10 years experience in color correction and balayage",
      "avatarUrl": "https://cdn.whereto.com/...",
      "isActive": true,
      "acceptsBookings": true,
      "calendarColor": "#3B82F6",
      "services": [
        {
          "id": "svc_123",
          "name": "Women's Haircut",
          "customDuration": null,
          "customPrice": null
        }
      ],
      "workingHours": [
        {
          "dayOfWeek": 1,
          "isWorking": true,
          "startTime": "09:00",
          "endTime": "18:00"
        }
      ]
    }
  ]
}
```

---

#### POST /providers/:id/staff

Add a staff member.

**Authorization:** Bearer token (provider owner or admin)

**Request Body:**
```json
{
  "firstName": "Sarah",
  "lastName": "Johnson",
  "email": "sarah@bellasbeauty.com",
  "phone": "+1-555-111-2222",
  "bio": "10 years experience in color correction",
  "serviceIds": ["svc_123", "svc_456"],
  "workingHours": [
    {
      "dayOfWeek": 1,
      "isWorking": true,
      "startTime": "09:00",
      "endTime": "18:00"
    }
  ]
}
```

**Validation Rules:**
| Field | Rules |
|-------|-------|
| `firstName` | Required, 1-50 characters |
| `lastName` | Required, 1-50 characters |
| `email` | Optional, valid email format, unique per provider |
| `phone` | Optional, valid phone format |
| `bio` | Optional, max 500 characters |
| `serviceIds` | Optional, array of valid service IDs |
| `workingHours` | Optional, array of day schedules |

**Response (201 Created):**
```json
{
  "id": "staff_789",
  "firstName": "Sarah",
  "lastName": "Johnson",
  "createdAt": "2024-02-04T10:30:00Z"
}
```

---

#### PUT /providers/:id/staff/:staffId

Update a staff member.

**Authorization:** Bearer token (provider owner or admin)

**Request Body:**
```json
{
  "firstName": "Sarah",
  "lastName": "Johnson-Smith",
  "bio": "Updated bio...",
  "isActive": true,
  "acceptsBookings": true,
  "serviceIds": ["svc_123", "svc_456", "svc_789"],
  "workingHours": [...]
}
```

**Response (200 OK):**
```json
{
  "id": "staff_789",
  "updatedAt": "2024-02-04T15:00:00Z"
}
```

---

#### DELETE /providers/:id/staff/:staffId

Remove a staff member (soft delete).

**Authorization:** Bearer token (provider owner or admin)

**Response (200 OK):**
```json
{
  "id": "staff_789",
  "isActive": false,
  "deletedAt": "2024-02-04T16:00:00Z"
}
```

**Error Responses:**
- `409 Conflict` - Has future bookings (must reassign first)

---

### 3.5 Image Upload Endpoints

#### POST /providers/:id/images

Upload images to provider gallery.

**Authorization:** Bearer token (provider owner or admin)

**Request:** `multipart/form-data`
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `images` | File[] | Yes | Image files (max 10) |
| `imageType` | string | No | LOGO, COVER, or GALLERY (default) |

**Validation Rules:**
- Max file size: 10MB per image
- Allowed formats: JPEG, PNG, WebP
- Max dimensions: 4000x4000 pixels
- Max 50 gallery images per provider

**Response (201 Created):**
```json
{
  "images": [
    {
      "id": "img_123",
      "url": "https://cdn.whereto.com/providers/clx123/img_123.jpg",
      "thumbnailUrl": "https://cdn.whereto.com/providers/clx123/img_123_thumb.jpg",
      "imageType": "GALLERY",
      "width": 1200,
      "height": 800
    }
  ]
}
```

---

#### DELETE /providers/:id/images/:imageId

Delete an image.

**Authorization:** Bearer token (provider owner or admin)

**Response (204 No Content)**

---

#### PUT /providers/:id/images/reorder

Reorder gallery images.

**Authorization:** Bearer token (provider owner or admin)

**Request Body:**
```json
{
  "imageIds": ["img_456", "img_123", "img_789"]
}
```

**Response (200 OK):**
```json
{
  "reordered": true
}
```

---

## 4. Frontend Components

### 4.1 Component Architecture

```
components/provider/
├── onboarding/
│   ├── OnboardingFlow.tsx          # Multi-step container
│   ├── BusinessInfoStep.tsx        # Step 1: Basic info
│   ├── CategoryStep.tsx            # Step 2: Categories
│   ├── ServicesStep.tsx            # Step 3: Services
│   ├── AvailabilityStep.tsx        # Step 4: Hours
│   ├── PhotosStep.tsx              # Step 5: Images
│   └── StripeConnectStep.tsx       # Step 6: Payments
├── dashboard/
│   ├── ProviderDashboard.tsx       # Main dashboard
│   ├── DashboardStats.tsx          # Key metrics
│   ├── UpcomingBookings.tsx        # Today's schedule
│   └── QuickActions.tsx            # Common tasks
├── services/
│   ├── ServiceManager.tsx          # Service list/CRUD
│   ├── ServiceForm.tsx             # Add/edit service
│   ├── ServiceCard.tsx             # Service display
│   └── CategoryPicker.tsx          # Category selection
├── availability/
│   ├── AvailabilityCalendar.tsx    # Visual calendar
│   ├── BusinessHoursEditor.tsx     # Weekly hours
│   ├── SpecialHoursManager.tsx     # Holidays/exceptions
│   └── TimeSlotPicker.tsx          # Time selection
├── staff/
│   ├── StaffManager.tsx            # Staff list/CRUD
│   ├── StaffForm.tsx               # Add/edit staff
│   ├── StaffCard.tsx               # Staff display
│   └── StaffScheduleEditor.tsx     # Individual schedules
├── profile/
│   ├── ProviderProfileEdit.tsx     # Edit profile
│   ├── LocationPicker.tsx          # Address/map
│   └── AmenitySelector.tsx         # Amenities checkboxes
└── shared/
    ├── ImageUploader.tsx           # Image upload component
    ├── ImageGallery.tsx            # Gallery display
    └── ImageCropper.tsx            # Image editing
```

### 4.2 Component Specifications

#### ProviderOnboardingFlow

Multi-step wizard for provider registration.

```typescript
// components/provider/onboarding/OnboardingFlow.tsx

interface OnboardingFlowProps {
  onComplete: (providerId: string) => void;
  onCancel: () => void;
}

interface OnboardingState {
  currentStep: number;
  completedSteps: Set<number>;
  data: {
    businessInfo: BusinessInfoData | null;
    categories: string[];
    services: ServiceData[];
    availability: AvailabilityData | null;
    photos: UploadedImage[];
    stripeAccountId: string | null;
  };
  errors: Record<string, string[]>;
  isSubmitting: boolean;
}

const ONBOARDING_STEPS = [
  { id: 1, title: 'Business Info', component: BusinessInfoStep },
  { id: 2, title: 'Categories', component: CategoryStep },
  { id: 3, title: 'Services', component: ServicesStep },
  { id: 4, title: 'Availability', component: AvailabilityStep },
  { id: 5, title: 'Photos', component: PhotosStep },
  { id: 6, title: 'Payments', component: StripeConnectStep },
];

// Features:
// - Step progress indicator
// - Data persistence between steps (localStorage backup)
// - Validation before proceeding
// - Skip optional steps (Photos, Stripe can be done later)
// - Save progress and resume later
```

#### ProviderDashboard

Main management interface for providers.

```typescript
// components/provider/dashboard/ProviderDashboard.tsx

interface ProviderDashboardProps {
  providerId: string;
}

// Layout:
// ┌────────────────────────────────────────────────────────┐
// │  Header: Business Name | Status Badge | Settings ⚙️    │
// ├────────────────────────────────────────────────────────┤
// │  Stats Row:                                            │
// │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐      │
// │  │ Today   │ │ This    │ │ Revenue │ │ Rating  │      │
// │  │ 8 appts │ │ Week 42 │ │ $2,450  │ │ 4.8 ⭐  │      │
// │  └─────────┘ └─────────┘ └─────────┘ └─────────┘      │
// ├────────────────────────────────────────────────────────┤
// │  ┌──────────────────────┐ ┌────────────────────────┐  │
// │  │ Today's Schedule     │ │ Quick Actions          │  │
// │  │ 9:00 - Sarah - Cut   │ │ [+ Add Service]        │  │
// │  │ 10:00 - Mike - Color │ │ [📅 Manage Hours]      │  │
// │  │ ...                  │ │ [👥 Add Staff]         │  │
// │  └──────────────────────┘ └────────────────────────┘  │
// └────────────────────────────────────────────────────────┘
```

#### ServiceManager

CRUD interface for services.

```typescript
// components/provider/services/ServiceManager.tsx

interface ServiceManagerProps {
  providerId: string;
  initialCategory?: string;
}

// Features:
// - List view with category filtering
// - Drag-and-drop reordering
// - Quick price/duration edit
// - Bulk actions (activate/deactivate)
// - Service duplication
// - Category grouping
```

#### AvailabilityCalendar

Visual calendar for managing hours and special dates.

```typescript
// components/provider/availability/AvailabilityCalendar.tsx

interface AvailabilityCalendarProps {
  providerId: string;
  staffId?: string;  // Optional: show specific staff's schedule
  view: 'week' | 'month';
  onSlotClick?: (date: Date, time: string) => void;
}

// Features:
// - Week/month view toggle
// - Visual business hours display
// - Special hours overlay (holidays)
// - Existing bookings displayed
// - Click to block time
// - Staff color coding
```

#### StaffManager

Staff member management interface.

```typescript
// components/provider/staff/StaffManager.tsx

interface StaffManagerProps {
  providerId: string;
}

// Features:
// - Staff list with avatars
// - Service assignments per staff
// - Individual working hours
// - Booking stats per staff
// - Active/inactive toggle
// - Invite staff to create account
```

#### ImageUploader

Reusable image upload component.

```typescript
// components/provider/shared/ImageUploader.tsx

interface ImageUploaderProps {
  providerId: string;
  imageType: 'LOGO' | 'COVER' | 'GALLERY';
  maxFiles?: number;  // 1 for logo/cover, 10 for gallery
  existingImages?: ProviderImage[];
  onUpload: (images: ProviderImage[]) => void;
  onDelete: (imageId: string) => void;
  onReorder?: (imageIds: string[]) => void;
}

// Features:
// - Drag and drop upload
// - Image preview before upload
// - Crop/resize for logo and cover
// - Progress indicator
// - Error handling (size, format)
// - Gallery reordering (drag and drop)
```

---

## 5. Provider Onboarding Flow

### 5.1 Flow Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    PROVIDER ONBOARDING                       │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ STEP 1: Business Information                                 │
│ ──────────────────────────────────────────────────────────  │
│ • Business name                                              │
│ • Address (with autocomplete + map)                          │
│ • Phone number                                               │
│ • Email                                                      │
│ • Website (optional)                                         │
│ • Description                                                │
│                                                              │
│ Validation: All required fields, address geocoded            │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ STEP 2: Service Categories                                   │
│ ──────────────────────────────────────────────────────────  │
│ • Select primary category (required)                         │
│ • Select additional categories (optional)                    │
│                                                              │
│ Categories: Hair, Nails, Massage, Spa, Barber, etc.         │
│ Visual: Icon grid with checkboxes                            │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ STEP 3: Add Services                                         │
│ ──────────────────────────────────────────────────────────  │
│ • Service name                                               │
│ • Description                                                │
│ • Duration (minutes)                                         │
│ • Price (or price type)                                      │
│ • Category assignment                                        │
│                                                              │
│ Minimum: 1 service required                                  │
│ Feature: "Add common services" quick-add                     │
│ Feature: Import from another platform                        │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ STEP 4: Set Availability                                     │
│ ──────────────────────────────────────────────────────────  │
│ • Business hours per day                                     │
│ • Break times (optional)                                     │
│ • Timezone confirmation                                      │
│                                                              │
│ Default: Mon-Fri 9-5 (can customize)                         │
│ Visual: Weekly grid with time pickers                        │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ STEP 5: Add Photos (OPTIONAL - can skip)                     │
│ ──────────────────────────────────────────────────────────  │
│ • Logo upload                                                │
│ • Cover photo                                                │
│ • Gallery images (workspace, services, etc.)                 │
│                                                              │
│ Recommendations shown: "Businesses with photos get 2x more"  │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ STEP 6: Connect Payments (OPTIONAL - can skip)               │
│ ──────────────────────────────────────────────────────────  │
│ • Stripe Connect OAuth flow                                  │
│ • Bank account setup                                         │
│ • Payout schedule configuration                              │
│                                                              │
│ Skip option: "Set up later (cash/card at location)"          │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ COMPLETION                                                   │
│ ──────────────────────────────────────────────────────────  │
│ • Provider status: PENDING (awaiting review)                 │
│ • Show checklist of what's complete                          │
│ • Redirect to dashboard                                      │
│ • Email confirmation with next steps                         │
└─────────────────────────────────────────────────────────────┘
```

### 5.2 Step Details

#### Step 1: Business Information

```typescript
interface BusinessInfoData {
  businessName: string;
  description: string;
  email: string;
  phone: string;
  website?: string;
  address: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  location?: {
    lat: number;
    lng: number;
  };
  timezone: string;
}

// UI Components:
// - Text inputs with validation
// - Address autocomplete (Google Places API)
// - Map preview showing location
// - Timezone auto-detected from address
```

#### Step 2: Service Categories

```typescript
interface CategorySelectionData {
  primaryCategoryId: string;
  additionalCategoryIds: string[];
}

// Pre-defined categories with icons:
const SERVICE_CATEGORIES = [
  { id: 'hair', name: 'Hair', icon: 'scissors' },
  { id: 'nails', name: 'Nails', icon: 'hand' },
  { id: 'massage', name: 'Massage', icon: 'spa' },
  { id: 'skin', name: 'Skin & Facial', icon: 'face' },
  { id: 'barber', name: 'Barber', icon: 'razor' },
  { id: 'spa', name: 'Spa & Wellness', icon: 'lotus' },
  { id: 'makeup', name: 'Makeup', icon: 'brush' },
  { id: 'waxing', name: 'Waxing', icon: 'wax' },
  { id: 'brows', name: 'Brows & Lashes', icon: 'eye' },
  { id: 'tattoo', name: 'Tattoo & Piercing', icon: 'ink' },
];
```

#### Step 3: Add Services

```typescript
interface ServiceData {
  name: string;
  description?: string;
  categoryId: string;
  price: number;
  priceType: 'FIXED' | 'STARTING_AT' | 'RANGE' | 'FREE';
  priceMin?: number;
  priceMax?: number;
  duration: number;  // minutes
  bufferBefore?: number;
  bufferAfter?: number;
}

// Quick-add templates per category:
const COMMON_SERVICES = {
  hair: [
    { name: "Women's Haircut", duration: 60, price: 65 },
    { name: "Men's Haircut", duration: 30, price: 35 },
    { name: "Root Touch-Up", duration: 90, price: 95 },
    { name: "Full Color", duration: 120, price: 150 },
    { name: "Highlights", duration: 150, price: 175 },
    { name: "Blowout", duration: 45, price: 45 },
  ],
  nails: [
    { name: "Manicure", duration: 30, price: 25 },
    { name: "Pedicure", duration: 45, price: 40 },
    { name: "Gel Manicure", duration: 45, price: 45 },
    { name: "Acrylic Full Set", duration: 75, price: 65 },
  ],
  // ... more categories
};
```

#### Step 4: Set Availability

```typescript
interface AvailabilityData {
  businessHours: {
    dayOfWeek: number;  // 0-6
    isOpen: boolean;
    openTime: string;   // "HH:mm"
    closeTime: string;
    breakStart?: string;
    breakEnd?: string;
  }[];
  timezone: string;
  bookingLeadTime: number;  // minutes
  bookingWindow: number;    // days
}

// Default hours template:
const DEFAULT_HOURS = {
  weekdays: { open: "09:00", close: "18:00" },
  saturday: { open: "10:00", close: "16:00" },
  sunday: { isOpen: false },
};
```

#### Step 5: Add Photos

```typescript
interface PhotosData {
  logo?: UploadedImage;
  cover?: UploadedImage;
  gallery: UploadedImage[];
}

interface UploadedImage {
  id: string;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
}

// Image guidelines:
// Logo: Square, min 200x200, max 2MB
// Cover: Landscape 16:9, min 1200x675, max 5MB
// Gallery: Any aspect, min 800px wide, max 10MB
```

#### Step 6: Connect Stripe

```typescript
interface StripeConnectData {
  stripeAccountId: string;
  stripeOnboarded: boolean;
  payoutSchedule: 'daily' | 'weekly' | 'monthly';
}

// Stripe Connect Express flow:
// 1. Create Connect account via API
// 2. Redirect to Stripe onboarding URL
// 3. Handle OAuth return
// 4. Verify account status
```

### 5.3 Data Persistence

```typescript
// Save progress to localStorage + server

const ONBOARDING_STORAGE_KEY = 'whereto_provider_onboarding';

interface OnboardingProgress {
  providerId?: string;  // Created after step 1
  currentStep: number;
  completedSteps: number[];
  data: Partial<{
    businessInfo: BusinessInfoData;
    categories: CategorySelectionData;
    services: ServiceData[];
    availability: AvailabilityData;
    photos: PhotosData;
    stripe: StripeConnectData;
  }>;
  lastSaved: string;  // ISO timestamp
}

// Auto-save on each field change
// Resume from where left off
// Clear on completion
```

---

## 6. Availability Logic

### 6.1 Data Model Overview

```
Provider Availability = Business Hours + Special Hours - Existing Bookings
                        + Staff Schedules (if multi-staff)
```

### 6.2 Business Hours Storage

```typescript
// Business hours are stored as individual records per day
// Each day can have:
// - Open/closed status
// - Open and close times
// - Optional break period

interface BusinessHour {
  dayOfWeek: number;    // 0 = Sunday, 6 = Saturday
  isOpen: boolean;
  openTime: string;     // "09:00" (HH:mm 24-hour)
  closeTime: string;    // "18:00"
  breakStart?: string;  // "12:00"
  breakEnd?: string;    // "13:00"
}

// Example: Mon-Fri 9-6, Sat 10-4, Sun closed
const exampleHours: BusinessHour[] = [
  { dayOfWeek: 0, isOpen: false, openTime: '', closeTime: '' },  // Sun
  { dayOfWeek: 1, isOpen: true, openTime: '09:00', closeTime: '18:00' },  // Mon
  { dayOfWeek: 2, isOpen: true, openTime: '09:00', closeTime: '18:00' },  // Tue
  { dayOfWeek: 3, isOpen: true, openTime: '09:00', closeTime: '18:00' },  // Wed
  { dayOfWeek: 4, isOpen: true, openTime: '09:00', closeTime: '18:00' },  // Thu
  { dayOfWeek: 5, isOpen: true, openTime: '09:00', closeTime: '18:00' },  // Fri
  { dayOfWeek: 6, isOpen: true, openTime: '10:00', closeTime: '16:00' },  // Sat
];
```

### 6.3 Special Hours Override

```typescript
// Special hours override regular business hours for specific dates
interface SpecialHour {
  date: Date;           // Specific date
  isClosed: boolean;    // Full day closure
  openTime?: string;    // Custom open time (if not closed)
  closeTime?: string;   // Custom close time
  reason?: string;      // "Christmas Day", "Staff Training"
}

// Special hours take precedence over business hours
// Check special hours first, then fall back to regular hours
```

### 6.4 Availability Calculation Algorithm

```typescript
/**
 * Calculate available time slots for a service on a given date range
 */
async function calculateAvailability(
  providerId: string,
  serviceId: string,
  startDate: Date,
  endDate: Date,
  staffId?: string  // Optional: specific staff member
): Promise<DayAvailability[]> {

  // 1. Load required data
  const provider = await getProvider(providerId);
  const service = await getService(serviceId);
  const businessHours = await getBusinessHours(providerId);
  const specialHours = await getSpecialHours(providerId, startDate, endDate);
  const existingBookings = await getBookings(providerId, startDate, endDate, staffId);
  const staff = staffId
    ? [await getStaff(staffId)]
    : await getStaffForService(providerId, serviceId);

  // 2. Calculate slot duration (service + buffers)
  const totalDuration = service.duration +
    (service.bufferBefore || 0) +
    (service.bufferAfter || 0) +
    (provider.bufferTime || 0);

  // 3. Determine slot interval (typically 15 or 30 minutes)
  const slotInterval = 15; // minutes

  // 4. Process each day in range
  const result: DayAvailability[] = [];

  for (let date = new Date(startDate); date <= endDate; date.setDate(date.getDate() + 1)) {
    const dayAvailability = calculateDayAvailability(
      date,
      provider,
      service,
      businessHours,
      specialHours,
      existingBookings,
      staff,
      totalDuration,
      slotInterval
    );
    result.push(dayAvailability);
  }

  return result;
}

/**
 * Calculate availability for a single day
 */
function calculateDayAvailability(
  date: Date,
  provider: Provider,
  service: Service,
  businessHours: BusinessHour[],
  specialHours: SpecialHour[],
  existingBookings: Booking[],
  staff: Staff[],
  totalDuration: number,
  slotInterval: number
): DayAvailability {

  const dayOfWeek = date.getDay();
  const dateStr = formatDate(date); // "YYYY-MM-DD"

  // 1. Check special hours first
  const specialHour = specialHours.find(sh =>
    formatDate(sh.date) === dateStr
  );

  if (specialHour?.isClosed) {
    return {
      date: dateStr,
      dayOfWeek,
      isOpen: false,
      reason: specialHour.reason,
      slots: []
    };
  }

  // 2. Get working hours for this day
  const regularHours = businessHours.find(bh => bh.dayOfWeek === dayOfWeek);

  if (!regularHours?.isOpen && !specialHour) {
    return {
      date: dateStr,
      dayOfWeek,
      isOpen: false,
      slots: []
    };
  }

  // 3. Determine actual open/close times
  const openTime = specialHour?.openTime || regularHours.openTime;
  const closeTime = specialHour?.closeTime || regularHours.closeTime;
  const breakStart = regularHours?.breakStart;
  const breakEnd = regularHours?.breakEnd;

  // 4. Generate potential slots
  const slots: TimeSlot[] = [];
  const openMinutes = timeToMinutes(openTime);
  const closeMinutes = timeToMinutes(closeTime);
  const breakStartMinutes = breakStart ? timeToMinutes(breakStart) : null;
  const breakEndMinutes = breakEnd ? timeToMinutes(breakEnd) : null;

  // 5. Check minimum booking lead time
  const now = new Date();
  const leadTimeMinutes = provider.bookingLeadTime || 60;
  const earliestBookingTime = new Date(now.getTime() + leadTimeMinutes * 60 * 1000);

  // 6. For each staff member, generate available slots
  for (const staffMember of staff) {
    // Get staff-specific hours if they exist
    const staffHours = await getStaffHours(staffMember.id, dayOfWeek);

    const staffOpenMinutes = staffHours?.startTime
      ? timeToMinutes(staffHours.startTime)
      : openMinutes;
    const staffCloseMinutes = staffHours?.endTime
      ? timeToMinutes(staffHours.endTime)
      : closeMinutes;

    // Get this staff's bookings for the day
    const staffBookings = existingBookings.filter(b =>
      b.staffId === staffMember.id &&
      formatDate(b.startTime) === dateStr
    );

    // Generate slots
    for (let slotStart = staffOpenMinutes;
         slotStart + totalDuration <= staffCloseMinutes;
         slotStart += slotInterval) {

      const slotEnd = slotStart + totalDuration;

      // Skip if slot overlaps with break
      if (breakStartMinutes && breakEndMinutes) {
        if (slotStart < breakEndMinutes && slotEnd > breakStartMinutes) {
          continue;
        }
      }

      // Skip if slot is in the past (considering lead time)
      const slotDateTime = new Date(date);
      slotDateTime.setHours(Math.floor(slotStart / 60), slotStart % 60);
      if (slotDateTime < earliestBookingTime) {
        continue;
      }

      // Skip if slot overlaps with existing booking
      const hasConflict = staffBookings.some(booking => {
        const bookingStart = timeToMinutes(formatTime(booking.startTime));
        const bookingEnd = timeToMinutes(formatTime(booking.endTime));
        return slotStart < bookingEnd && slotEnd > bookingStart;
      });

      if (hasConflict) {
        continue;
      }

      // Slot is available
      slots.push({
        startTime: minutesToTime(slotStart),
        endTime: minutesToTime(slotStart + service.duration),
        staffId: staffMember.id,
        staffName: `${staffMember.firstName} ${staffMember.lastName}`
      });
    }
  }

  return {
    date: dateStr,
    dayOfWeek,
    isOpen: true,
    slots
  };
}

// Helper functions
function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}
```

### 6.5 Timezone Handling

```typescript
/**
 * All times are stored in provider's local timezone.
 * Convert to/from UTC for storage and display.
 */

import { zonedTimeToUtc, utcToZonedTime, format } from 'date-fns-tz';

// When storing a booking
function convertToUTC(localTime: Date, timezone: string): Date {
  return zonedTimeToUtc(localTime, timezone);
}

// When displaying to user
function convertToLocal(utcTime: Date, timezone: string): Date {
  return utcToZonedTime(utcTime, timezone);
}

// Format time in provider's timezone
function formatInTimezone(date: Date, timezone: string, formatStr: string): string {
  const zonedDate = utcToZonedTime(date, timezone);
  return format(zonedDate, formatStr, { timeZone: timezone });
}

// Example usage:
// Provider in "America/Chicago" sets 9:00 AM slot
// Store as UTC: 2024-02-05T15:00:00Z (9 AM CST = 3 PM UTC)
// Display to user in "America/New_York": 10:00 AM EST
```

### 6.6 Buffer Time Handling

```typescript
interface BufferConfig {
  // Service-level buffers
  bufferBefore: number;  // Prep time before appointment
  bufferAfter: number;   // Cleanup time after appointment

  // Provider-level buffer
  providerBuffer: number;  // Time between any appointments
}

// Total blocked time for a 60-minute service with 10-minute buffers:
// |-- 10 min prep --|-- 60 min service --|-- 10 min cleanup --|
// Total: 80 minutes blocked on calendar
// But customer sees: 60 minutes service

// When displaying to customer: show service duration only
// When blocking calendar: include all buffers
```

### 6.7 Real-Time Availability Updates

```typescript
// Use WebSockets for real-time availability updates

interface AvailabilityUpdate {
  providerId: string;
  date: string;
  staffId?: string;
  action: 'SLOT_BOOKED' | 'SLOT_CANCELLED' | 'HOURS_CHANGED';
  affectedSlots: string[];  // ["09:00", "09:15", "09:30"]
}

// Server broadcasts availability changes
// Client subscribes to provider channel
// UI updates without full page refresh

// Implementation with Socket.io:
socket.on('availability:update', (update: AvailabilityUpdate) => {
  if (update.providerId === currentProvider.id) {
    // Remove booked slots from UI
    // Or refetch availability for affected date
  }
});
```

---

## 7. Acceptance Criteria

### 7.1 Provider Registration & Onboarding

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| PR-01 | User can start provider onboarding | Given a logged-in user, when they click "Become a Provider", then the onboarding wizard opens at Step 1 |
| PR-02 | Business info validation | Given Step 1 form, when required fields are empty, then submit button is disabled and validation errors shown |
| PR-03 | Address geocoding | Given a valid address, when submitted, then lat/lng coordinates are automatically populated |
| PR-04 | Category selection | Given Step 2, when user selects at least one category, then they can proceed to Step 3 |
| PR-05 | Service creation | Given Step 3, when user adds a service with valid data, then the service appears in the list |
| PR-06 | Minimum service requirement | Given Step 3, when no services exist, then user cannot proceed to Step 4 |
| PR-07 | Business hours setup | Given Step 4, when user sets hours for at least one day, then they can proceed to Step 5 |
| PR-08 | Photo upload (optional) | Given Step 5, when user skips photos, then they can still proceed to Step 6 |
| PR-09 | Stripe Connect (optional) | Given Step 6, when user skips Stripe setup, then onboarding completes with pending payment status |
| PR-10 | Onboarding completion | Given all required steps complete, when user finishes, then provider status is PENDING and dashboard is accessible |
| PR-11 | Progress persistence | Given user closes browser mid-onboarding, when they return, then progress is restored |

### 7.2 Service Management

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| SM-01 | View services list | Given a provider, when viewing services, then all services are listed grouped by category |
| SM-02 | Create service | Given valid service data, when submitted, then service is created and appears in list |
| SM-03 | Update service | Given an existing service, when edited, then changes are saved and reflected in list |
| SM-04 | Deactivate service | Given a service with no future bookings, when deactivated, then it no longer appears in public listings |
| SM-05 | Service with bookings | Given a service with future bookings, when delete attempted, then warning shown and only deactivation allowed |
| SM-06 | Price types | Given different price types (FIXED, STARTING_AT, RANGE, FREE), when displayed, then appropriate format shown |
| SM-07 | Service reordering | Given multiple services, when drag-and-dropped, then order is persisted |
| SM-08 | Staff assignment | Given a service, when staff assigned, then only those staff can be booked for this service |

### 7.3 Staff Management

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| ST-01 | Add staff member | Given valid staff data, when submitted, then staff member is created |
| ST-02 | Staff service assignment | Given a staff member, when services assigned, then they appear in availability for those services |
| ST-03 | Staff working hours | Given a staff member with custom hours, when availability checked, then their hours are used |
| ST-04 | Deactivate staff | Given a staff member with no future bookings, when deactivated, then they no longer appear in booking options |
| ST-05 | Staff with bookings | Given a staff member with future bookings, when delete attempted, then must reassign bookings first |
| ST-06 | Staff calendar color | Given staff members, when viewing calendar, then each staff has distinct color coding |

### 7.4 Availability Management

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| AV-01 | Set business hours | Given provider dashboard, when business hours set, then availability reflects those hours |
| AV-02 | Break times | Given a day with break time set, when availability calculated, then break period has no slots |
| AV-03 | Special hours closure | Given a special hours closure, when availability checked for that date, then no slots available |
| AV-04 | Special hours custom | Given custom special hours, when availability checked, then only custom hours shown |
| AV-05 | Booking lead time | Given 60-minute lead time, when current time is 10:00, then earliest slot is 11:00 or later |
| AV-06 | Booking window | Given 30-day booking window, when checking availability, then dates beyond 30 days show no slots |
| AV-07 | Buffer time | Given 15-minute buffer, when 60-minute service booked at 10:00, then next slot starts at 11:15 |
| AV-08 | Timezone handling | Given provider in Chicago, when user in NYC views, then times displayed in user's timezone |
| AV-09 | Real-time updates | Given a slot just booked, when another user viewing, then slot immediately shows unavailable |

### 7.5 Image Management

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| IM-01 | Upload logo | Given a square image, when uploaded as logo, then it displays in provider profile |
| IM-02 | Upload cover | Given a landscape image, when uploaded as cover, then it displays on provider page header |
| IM-03 | Upload gallery | Given multiple images, when uploaded to gallery, then all appear in gallery section |
| IM-04 | Image validation | Given an oversized image, when upload attempted, then error message shown |
| IM-05 | Image cropping | Given a non-standard aspect ratio, when uploading logo/cover, then crop tool appears |
| IM-06 | Gallery reorder | Given multiple gallery images, when drag-and-dropped, then new order is persisted |
| IM-07 | Delete image | Given an image, when deleted, then it's removed from provider profile |

### 7.6 Provider Profile

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| PP-01 | View profile | Given a provider ID/slug, when accessed, then full profile loads with all details |
| PP-02 | Edit profile | Given provider owner, when editing, then all editable fields can be updated |
| PP-03 | Amenities selection | Given amenities list, when selected, then they appear on provider profile |
| PP-04 | Status display | Given provider status (ACTIVE, PENDING, etc.), when viewed, then appropriate badge shown |
| PP-05 | Rating display | Given reviews exist, when profile viewed, then average rating and count displayed |
| PP-06 | Service categories | Given services in multiple categories, when profile viewed, then all categories shown |

### 7.7 API Performance Requirements

| Metric | Requirement |
|--------|-------------|
| GET /providers (list) | < 200ms p95 response time |
| GET /providers/:id | < 100ms p95 response time |
| GET /providers/:id/availability | < 300ms p95 response time |
| POST /providers | < 500ms p95 response time |
| Image upload | < 5s for 10MB image |

### 7.8 Security Requirements

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| SEC-01 | Provider ownership | Given a non-owner user, when attempting to edit provider, then 403 Forbidden returned |
| SEC-02 | Staff management | Given a non-owner user, when attempting to add staff, then 403 Forbidden returned |
| SEC-03 | Image validation | Given a non-image file, when upload attempted, then rejected with 400 Bad Request |
| SEC-04 | Rate limiting | Given excessive API requests, when limit exceeded, then 429 Too Many Requests returned |
| SEC-05 | Input sanitization | Given malicious input in text fields, when submitted, then XSS/injection prevented |

---

## Appendix A: Database Seed Data

### A.1 Service Categories

```typescript
const SERVICE_CATEGORIES = [
  { name: 'Hair', slug: 'hair', icon: 'scissors', sortOrder: 1 },
  { name: 'Nails', slug: 'nails', icon: 'hand', sortOrder: 2 },
  { name: 'Skin & Facial', slug: 'skin-facial', icon: 'face', sortOrder: 3 },
  { name: 'Massage', slug: 'massage', icon: 'spa', sortOrder: 4 },
  { name: 'Spa & Wellness', slug: 'spa-wellness', icon: 'lotus', sortOrder: 5 },
  { name: 'Barber', slug: 'barber', icon: 'razor', sortOrder: 6 },
  { name: 'Makeup', slug: 'makeup', icon: 'brush', sortOrder: 7 },
  { name: 'Waxing & Hair Removal', slug: 'waxing', icon: 'wax', sortOrder: 8 },
  { name: 'Brows & Lashes', slug: 'brows-lashes', icon: 'eye', sortOrder: 9 },
  { name: 'Tattoo & Piercing', slug: 'tattoo-piercing', icon: 'ink', sortOrder: 10 },
];
```

### A.2 Amenities

```typescript
const AMENITIES = [
  { name: 'Free Parking', slug: 'free-parking', icon: 'parking' },
  { name: 'Street Parking', slug: 'street-parking', icon: 'car' },
  { name: 'Wheelchair Accessible', slug: 'wheelchair-accessible', icon: 'wheelchair' },
  { name: 'WiFi', slug: 'wifi', icon: 'wifi' },
  { name: 'Restroom', slug: 'restroom', icon: 'restroom' },
  { name: 'Air Conditioning', slug: 'air-conditioning', icon: 'ac' },
  { name: 'Accepts Credit Cards', slug: 'accepts-credit-cards', icon: 'credit-card' },
  { name: 'Online Booking', slug: 'online-booking', icon: 'calendar' },
  { name: 'Walk-ins Welcome', slug: 'walk-ins-welcome', icon: 'walk' },
  { name: 'Private Room Available', slug: 'private-room', icon: 'room' },
  { name: 'Gender Neutral', slug: 'gender-neutral', icon: 'neutral' },
  { name: 'LGBTQ+ Friendly', slug: 'lgbtq-friendly', icon: 'rainbow' },
  { name: 'Kids Friendly', slug: 'kids-friendly', icon: 'child' },
];
```

---

## Appendix B: API Error Codes

| HTTP Status | Code | Description |
|-------------|------|-------------|
| 400 | VALIDATION_ERROR | Request body failed validation |
| 400 | INVALID_TIME_FORMAT | Time format must be HH:mm |
| 400 | INVALID_DATE_RANGE | End date must be after start date |
| 401 | UNAUTHORIZED | Authentication required |
| 403 | FORBIDDEN | Not authorized for this resource |
| 404 | PROVIDER_NOT_FOUND | Provider ID/slug not found |
| 404 | SERVICE_NOT_FOUND | Service ID not found |
| 404 | STAFF_NOT_FOUND | Staff ID not found |
| 409 | SLUG_EXISTS | Business name/slug already taken |
| 409 | HAS_FUTURE_BOOKINGS | Cannot delete resource with bookings |
| 413 | FILE_TOO_LARGE | Uploaded file exceeds size limit |
| 415 | UNSUPPORTED_FILE_TYPE | File type not allowed |
| 429 | RATE_LIMITED | Too many requests |
| 500 | INTERNAL_ERROR | Unexpected server error |

---

*Specification Version: 1.0*
*Last Updated: February 4, 2026*
*Author: Whereto Engineering Team*
