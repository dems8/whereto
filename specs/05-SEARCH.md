# Whereto - Search Domain Technical Specification

**Version:** 1.0
**Date:** February 4, 2026
**Status:** Implementation-Ready
**Domain:** Search & Discovery

---

## Table of Contents

1. [Overview](#1-overview)
2. [Database Considerations](#2-database-considerations)
3. [Search Algorithm](#3-search-algorithm)
4. [API Endpoints](#4-api-endpoints)
5. [Geospatial Implementation](#5-geospatial-implementation)
6. [Search Ranking Algorithm](#6-search-ranking-algorithm)
7. [Frontend Components](#7-frontend-components)
8. [Autocomplete & Suggestions](#8-autocomplete--suggestions)
9. [Performance Optimization](#9-performance-optimization)
10. [Mobile & Location Handling](#10-mobile--location-handling)
11. [Acceptance Criteria](#11-acceptance-criteria)

---

## 1. Overview

The Search domain is the core discovery mechanism for Whereto, enabling consumers to find service providers based on location, service type, availability, ratings, and price. This specification covers the complete implementation from database design to frontend components.

### Key Requirements

- Location-based search with configurable radius
- Real-time availability filtering
- Multi-factor ranking algorithm
- Sub-200ms response times for 95th percentile
- Mobile-first responsive design
- Offline-capable search suggestions

### Tech Stack

| Component | Technology |
|-----------|------------|
| Database | PostgreSQL 15+ with PostGIS 3.4 |
| Cache | Redis 7+ |
| Search Engine | PostgreSQL full-text + PostGIS (Phase 1), Elasticsearch (Phase 2) |
| API | Node.js/NestJS with TypeScript |
| Frontend | React 18 + TypeScript |
| Maps | Mapbox GL JS |

---

## 2. Database Considerations

### 2.1 Core Tables

#### Provider Table (Extended for Search)

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;  -- For fuzzy text search

CREATE TABLE providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,

    -- Location (PostGIS)
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    address_line1 VARCHAR(255) NOT NULL,
    address_line2 VARCHAR(255),
    city VARCHAR(100) NOT NULL,
    state VARCHAR(50) NOT NULL,
    postal_code VARCHAR(20) NOT NULL,
    country VARCHAR(2) DEFAULT 'US',

    -- Denormalized fields for fast queries
    avg_rating DECIMAL(2,1) DEFAULT 0.0,
    review_count INTEGER DEFAULT 0,
    total_bookings INTEGER DEFAULT 0,
    response_rate DECIMAL(3,2) DEFAULT 0.00,  -- 0.00 to 1.00
    response_time_minutes INTEGER,            -- Average response time
    profile_completeness DECIMAL(3,2) DEFAULT 0.00,

    -- Pricing
    min_price_cents INTEGER,
    max_price_cents INTEGER,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Status
    is_active BOOLEAN DEFAULT true,
    is_verified BOOLEAN DEFAULT false,
    is_promoted BOOLEAN DEFAULT false,
    promotion_tier INTEGER DEFAULT 0,  -- 0=none, 1=basic, 2=premium

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    last_active_at TIMESTAMPTZ DEFAULT NOW()
);

-- Category junction table
CREATE TABLE provider_categories (
    provider_id UUID REFERENCES providers(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
    is_primary BOOLEAN DEFAULT false,
    PRIMARY KEY (provider_id, category_id)
);

-- Categories table
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    parent_id UUID REFERENCES categories(id),
    icon VARCHAR(50),
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT true
);

-- Services table
CREATE TABLE services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID REFERENCES providers(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL,
    price_cents INTEGER NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    is_active BOOLEAN DEFAULT true,

    -- Search optimization
    search_vector TSVECTOR,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### 2.2 Indexes for Search Performance

```sql
-- Geospatial index (critical for location search)
CREATE INDEX idx_providers_location
ON providers USING GIST (location);

-- Covering index for common search queries
CREATE INDEX idx_providers_search_active
ON providers (is_active, avg_rating DESC, review_count DESC)
WHERE is_active = true;

-- Composite index for filtered searches
CREATE INDEX idx_providers_rating_reviews
ON providers (avg_rating DESC, review_count DESC, is_verified DESC)
WHERE is_active = true;

-- Category lookup
CREATE INDEX idx_provider_categories_provider
ON provider_categories (provider_id);

CREATE INDEX idx_provider_categories_category
ON provider_categories (category_id);

-- Price range queries
CREATE INDEX idx_providers_price_range
ON providers (min_price_cents, max_price_cents)
WHERE is_active = true;

-- Full-text search on services
CREATE INDEX idx_services_search
ON services USING GIN (search_vector);

-- Trigram index for fuzzy matching
CREATE INDEX idx_providers_name_trgm
ON providers USING GIN (business_name gin_trgm_ops);

CREATE INDEX idx_services_name_trgm
ON services USING GIN (name gin_trgm_ops);

-- Promoted listings (for boosted results)
CREATE INDEX idx_providers_promoted
ON providers (is_promoted, promotion_tier DESC)
WHERE is_promoted = true AND is_active = true;
```

### 2.3 Denormalized Field Update Triggers

```sql
-- Function to update provider rating stats
CREATE OR REPLACE FUNCTION update_provider_rating_stats()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE providers
    SET
        avg_rating = (
            SELECT COALESCE(AVG(rating), 0)
            FROM reviews
            WHERE provider_id = NEW.provider_id AND is_visible = true
        ),
        review_count = (
            SELECT COUNT(*)
            FROM reviews
            WHERE provider_id = NEW.provider_id AND is_visible = true
        ),
        updated_at = NOW()
    WHERE id = NEW.provider_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_provider_rating
AFTER INSERT OR UPDATE OR DELETE ON reviews
FOR EACH ROW
EXECUTE FUNCTION update_provider_rating_stats();

-- Function to update booking count
CREATE OR REPLACE FUNCTION update_provider_booking_count()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE providers
    SET
        total_bookings = (
            SELECT COUNT(*)
            FROM bookings
            WHERE provider_id = NEW.provider_id
            AND status IN ('completed', 'confirmed')
        ),
        updated_at = NOW()
    WHERE id = NEW.provider_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_booking_count
AFTER INSERT OR UPDATE ON bookings
FOR EACH ROW
EXECUTE FUNCTION update_provider_booking_count();

-- Update search vector on service changes
CREATE OR REPLACE FUNCTION update_service_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector :=
        setweight(to_tsvector('english', COALESCE(NEW.name, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'B');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_service_search
BEFORE INSERT OR UPDATE ON services
FOR EACH ROW
EXECUTE FUNCTION update_service_search_vector();
```

### 2.4 Materialized View for Search

```sql
-- Materialized view for search performance
CREATE MATERIALIZED VIEW mv_provider_search AS
SELECT
    p.id,
    p.business_name,
    p.slug,
    p.description,
    p.location,
    p.city,
    p.state,
    p.avg_rating,
    p.review_count,
    p.min_price_cents,
    p.max_price_cents,
    p.is_verified,
    p.is_promoted,
    p.promotion_tier,
    p.response_rate,
    p.profile_completeness,
    ARRAY_AGG(DISTINCT c.slug) FILTER (WHERE c.slug IS NOT NULL) AS category_slugs,
    ARRAY_AGG(DISTINCT c.id) FILTER (WHERE c.id IS NOT NULL) AS category_ids,
    (
        SELECT MIN(s.price_cents)
        FROM services s
        WHERE s.provider_id = p.id AND s.is_active = true
    ) AS service_min_price,
    -- Composite search vector
    setweight(to_tsvector('english', p.business_name), 'A') ||
    setweight(to_tsvector('english', COALESCE(p.description, '')), 'B') ||
    setweight(to_tsvector('english', p.city), 'C') AS search_vector
FROM providers p
LEFT JOIN provider_categories pc ON p.id = pc.provider_id
LEFT JOIN categories c ON pc.category_id = c.id
WHERE p.is_active = true
GROUP BY p.id;

-- Indexes on materialized view
CREATE UNIQUE INDEX idx_mv_search_id ON mv_provider_search (id);
CREATE INDEX idx_mv_search_location ON mv_provider_search USING GIST (location);
CREATE INDEX idx_mv_search_vector ON mv_provider_search USING GIN (search_vector);
CREATE INDEX idx_mv_search_categories ON mv_provider_search USING GIN (category_slugs);

-- Refresh function (call periodically or on significant changes)
CREATE OR REPLACE FUNCTION refresh_search_view()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_provider_search;
END;
$$ LANGUAGE plpgsql;
```

---

## 3. Search Algorithm

### 3.1 Filter Specifications

| Filter | Type | Description | Default |
|--------|------|-------------|---------|
| Location | Required | Latitude/Longitude coordinates | User location |
| Radius | Optional | Search radius in miles/km | 10 miles |
| Category | Optional | Service category slug | All |
| Min Rating | Optional | Minimum star rating (1-5) | None |
| Max Price | Optional | Maximum price in cents | None |
| Date | Optional | Available on specific date | None |
| Time | Optional | Available at specific time | None |
| Verified Only | Optional | Only verified providers | false |

### 3.2 Filter Logic

```typescript
interface SearchFilters {
  lat: number;
  lng: number;
  radius?: number;           // Default: 10 miles
  radiusUnit?: 'miles' | 'km';
  category?: string;         // Category slug
  categories?: string[];     // Multiple categories
  minRating?: number;        // 1-5
  maxPrice?: number;         // In cents
  minPrice?: number;         // In cents
  date?: string;             // ISO date YYYY-MM-DD
  time?: string;             // HH:MM format
  verifiedOnly?: boolean;
  query?: string;            // Text search
  sort?: SortOption;
  page?: number;
  limit?: number;            // Default: 20, max: 50
}

type SortOption =
  | 'distance'      // Nearest first
  | 'rating'        // Highest rated first
  | 'reviews'       // Most reviewed first
  | 'price_low'     // Lowest price first
  | 'price_high'    // Highest price first
  | 'relevance';    // Default: combined score
```

### 3.3 Availability Filter Implementation

```sql
-- Check if provider has available slots on a given date
CREATE OR REPLACE FUNCTION provider_has_availability(
    p_provider_id UUID,
    p_date DATE,
    p_time TIME DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
    day_of_week INTEGER;
    has_schedule BOOLEAN;
    has_slots BOOLEAN;
BEGIN
    day_of_week := EXTRACT(DOW FROM p_date);

    -- Check if provider works on this day
    SELECT EXISTS (
        SELECT 1 FROM provider_schedules
        WHERE provider_id = p_provider_id
        AND day_of_week = day_of_week
        AND is_available = true
    ) INTO has_schedule;

    IF NOT has_schedule THEN
        RETURN false;
    END IF;

    -- Check for available time slots (not booked)
    IF p_time IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1 FROM provider_schedules ps
            WHERE ps.provider_id = p_provider_id
            AND ps.day_of_week = day_of_week
            AND ps.is_available = true
            AND p_time >= ps.start_time
            AND p_time < ps.end_time
            AND NOT EXISTS (
                SELECT 1 FROM bookings b
                WHERE b.provider_id = p_provider_id
                AND b.booking_date = p_date
                AND b.status NOT IN ('cancelled', 'no_show')
                AND p_time >= b.start_time
                AND p_time < b.end_time
            )
        ) INTO has_slots;
    ELSE
        -- Any slot available on this day
        SELECT EXISTS (
            SELECT 1 FROM provider_schedules ps
            WHERE ps.provider_id = p_provider_id
            AND ps.day_of_week = day_of_week
            AND ps.is_available = true
        ) INTO has_slots;
    END IF;

    RETURN has_slots;
END;
$$ LANGUAGE plpgsql;
```

---

## 4. API Endpoints

### 4.1 Search Providers

**Endpoint:** `GET /api/v1/search/providers`

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| lat | number | Yes | Latitude (-90 to 90) |
| lng | number | Yes | Longitude (-180 to 180) |
| radius | number | No | Search radius (default: 10) |
| radiusUnit | string | No | 'miles' or 'km' (default: miles) |
| category | string | No | Category slug |
| minRating | number | No | Minimum rating (1-5) |
| maxPrice | number | No | Maximum price in cents |
| date | string | No | ISO date (YYYY-MM-DD) |
| time | string | No | Time (HH:MM) |
| verifiedOnly | boolean | No | Only verified providers |
| q | string | No | Text search query |
| sort | string | No | Sort option |
| page | number | No | Page number (default: 1) |
| limit | number | No | Results per page (default: 20, max: 50) |

**Request Example:**

```http
GET /api/v1/search/providers?lat=40.7128&lng=-74.0060&radius=10&category=hair&minRating=4&maxPrice=10000&date=2026-03-15&sort=distance&page=1&limit=20
```

**Response:**

```json
{
  "success": true,
  "data": {
    "providers": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "businessName": "Style Studio NYC",
        "slug": "style-studio-nyc",
        "description": "Premier hair salon in Manhattan...",
        "location": {
          "lat": 40.7135,
          "lng": -74.0046,
          "address": "123 Broadway",
          "city": "New York",
          "state": "NY",
          "postalCode": "10006"
        },
        "distance": {
          "value": 0.8,
          "unit": "miles"
        },
        "rating": {
          "average": 4.7,
          "count": 156
        },
        "pricing": {
          "min": 3500,
          "max": 15000,
          "currency": "USD"
        },
        "categories": [
          {
            "id": "cat-hair",
            "name": "Hair Salon",
            "slug": "hair"
          }
        ],
        "isVerified": true,
        "isPromoted": false,
        "nextAvailable": "2026-03-15T10:00:00Z",
        "images": {
          "thumbnail": "https://cdn.whereto.com/providers/550e84.../thumb.jpg",
          "hero": "https://cdn.whereto.com/providers/550e84.../hero.jpg"
        },
        "badges": ["top_rated", "quick_responder"]
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 147,
      "totalPages": 8,
      "hasNext": true,
      "hasPrev": false
    },
    "filters": {
      "applied": {
        "category": "hair",
        "minRating": 4,
        "maxPrice": 10000,
        "date": "2026-03-15"
      },
      "available": {
        "categories": [
          {"slug": "hair", "name": "Hair Salon", "count": 89},
          {"slug": "nails", "name": "Nail Salon", "count": 45}
        ],
        "priceRange": {
          "min": 1500,
          "max": 50000
        },
        "ratingDistribution": {
          "5": 45,
          "4": 62,
          "3": 28,
          "2": 8,
          "1": 4
        }
      }
    },
    "meta": {
      "searchId": "srch_abc123",
      "processingTimeMs": 47,
      "searchCenter": {
        "lat": 40.7128,
        "lng": -74.0060
      }
    }
  }
}
```

**Error Response:**

```json
{
  "success": false,
  "error": {
    "code": "INVALID_COORDINATES",
    "message": "Latitude must be between -90 and 90",
    "field": "lat"
  }
}
```

### 4.2 Search Services

**Endpoint:** `GET /api/v1/search/services`

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| q | string | Yes | Search query |
| lat | number | No | Latitude |
| lng | number | No | Longitude |
| radius | number | No | Search radius |
| category | string | No | Category filter |
| page | number | No | Page number |
| limit | number | No | Results per page |

**Request Example:**

```http
GET /api/v1/search/services?q=haircut&lat=40.7128&lng=-74.0060&limit=20
```

**Response:**

```json
{
  "success": true,
  "data": {
    "services": [
      {
        "id": "svc-001",
        "name": "Men's Haircut",
        "description": "Classic men's haircut with hot towel finish",
        "price": {
          "amount": 3500,
          "currency": "USD"
        },
        "duration": 30,
        "provider": {
          "id": "550e8400-e29b-41d4-a716-446655440000",
          "businessName": "Style Studio NYC",
          "slug": "style-studio-nyc",
          "rating": 4.7,
          "reviewCount": 156,
          "distance": 0.8
        },
        "category": {
          "id": "cat-hair",
          "name": "Hair Salon",
          "slug": "hair"
        }
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 89,
      "totalPages": 5,
      "hasNext": true,
      "hasPrev": false
    }
  }
}
```

### 4.3 Search Suggestions (Autocomplete)

**Endpoint:** `GET /api/v1/search/suggestions`

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| q | string | Yes | Partial search query (min 2 chars) |
| lat | number | No | For location-aware suggestions |
| lng | number | No | For location-aware suggestions |
| limit | number | No | Max suggestions (default: 10) |

**Request Example:**

```http
GET /api/v1/search/suggestions?q=hair&lat=40.7128&lng=-74.0060
```

**Response:**

```json
{
  "success": true,
  "data": {
    "suggestions": [
      {
        "type": "service",
        "text": "Haircut",
        "category": "Hair Salon",
        "count": 234
      },
      {
        "type": "service",
        "text": "Hair Coloring",
        "category": "Hair Salon",
        "count": 156
      },
      {
        "type": "category",
        "text": "Hair Salon",
        "slug": "hair",
        "count": 89
      },
      {
        "type": "provider",
        "text": "Hair by Maria",
        "id": "prov-123",
        "distance": 1.2
      }
    ],
    "recent": [
      {
        "type": "search",
        "text": "hair salon near me",
        "timestamp": "2026-02-03T14:30:00Z"
      }
    ],
    "popular": [
      {
        "type": "search",
        "text": "haircut",
        "searches": 1250
      }
    ]
  }
}
```

### 4.4 Get Categories

**Endpoint:** `GET /api/v1/search/categories`

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| lat | number | No | For location-based counts |
| lng | number | No | For location-based counts |
| radius | number | No | Radius for provider counts |
| parentId | string | No | Get subcategories of parent |

**Response:**

```json
{
  "success": true,
  "data": {
    "categories": [
      {
        "id": "cat-beauty",
        "name": "Beauty & Wellness",
        "slug": "beauty-wellness",
        "icon": "sparkles",
        "providerCount": 234,
        "subcategories": [
          {
            "id": "cat-hair",
            "name": "Hair Salon",
            "slug": "hair",
            "icon": "scissors",
            "providerCount": 89
          },
          {
            "id": "cat-nails",
            "name": "Nail Salon",
            "slug": "nails",
            "icon": "hand",
            "providerCount": 67
          },
          {
            "id": "cat-spa",
            "name": "Spa & Massage",
            "slug": "spa",
            "icon": "leaf",
            "providerCount": 45
          }
        ]
      },
      {
        "id": "cat-auto",
        "name": "Auto Services",
        "slug": "auto",
        "icon": "car",
        "providerCount": 156,
        "subcategories": [
          {
            "id": "cat-auto-repair",
            "name": "Auto Repair",
            "slug": "auto-repair",
            "icon": "wrench",
            "providerCount": 78
          },
          {
            "id": "cat-car-wash",
            "name": "Car Wash",
            "slug": "car-wash",
            "icon": "droplet",
            "providerCount": 45
          }
        ]
      },
      {
        "id": "cat-home",
        "name": "Home Services",
        "slug": "home",
        "icon": "home",
        "providerCount": 312,
        "subcategories": []
      }
    ]
  }
}
```

---

## 5. Geospatial Implementation

### 5.1 PostGIS Extension Setup

```sql
-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;

-- Verify installation
SELECT PostGIS_Version();
```

### 5.2 Storing Coordinates

```sql
-- Insert provider with location
INSERT INTO providers (
    business_name,
    location,
    address_line1,
    city,
    state,
    postal_code
) VALUES (
    'Style Studio NYC',
    ST_SetSRID(ST_MakePoint(-74.0046, 40.7135), 4326)::geography,
    '123 Broadway',
    'New York',
    'NY',
    '10006'
);

-- Update location
UPDATE providers
SET location = ST_SetSRID(ST_MakePoint($longitude, $latitude), 4326)::geography
WHERE id = $provider_id;
```

### 5.3 Distance Calculation Queries

#### Basic Distance Search (ST_DWithin)

```sql
-- Find providers within X miles of a point
-- ST_DWithin uses meters for geography type

SELECT
    p.id,
    p.business_name,
    p.avg_rating,
    p.review_count,
    ST_Distance(
        p.location,
        ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography
    ) / 1609.34 AS distance_miles
FROM providers p
WHERE
    p.is_active = true
    AND ST_DWithin(
        p.location,
        ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography,
        $radius_miles * 1609.34  -- Convert miles to meters
    )
ORDER BY distance_miles ASC
LIMIT $limit OFFSET $offset;
```

#### Optimized Search with Bounding Box

```sql
-- Bounding box pre-filter for better performance
-- Uses spatial index before precise distance calculation

WITH search_params AS (
    SELECT
        ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography AS center,
        $radius_miles * 1609.34 AS radius_meters
),
bbox_filtered AS (
    SELECT p.*
    FROM providers p, search_params sp
    WHERE
        p.is_active = true
        AND p.location && ST_Expand(
            sp.center::geometry,
            sp.radius_meters / 111320  -- Approximate degrees
        )
)
SELECT
    bf.id,
    bf.business_name,
    bf.avg_rating,
    bf.review_count,
    bf.min_price_cents,
    bf.max_price_cents,
    bf.is_verified,
    bf.is_promoted,
    bf.promotion_tier,
    ST_Y(bf.location::geometry) AS lat,
    ST_X(bf.location::geometry) AS lng,
    ST_Distance(
        bf.location,
        (SELECT center FROM search_params)
    ) / 1609.34 AS distance_miles
FROM bbox_filtered bf, search_params sp
WHERE ST_DWithin(bf.location, sp.center, sp.radius_meters)
ORDER BY distance_miles ASC
LIMIT $limit OFFSET $offset;
```

### 5.4 Complete Search Query

```sql
-- Full search query with all filters
WITH search_params AS (
    SELECT
        ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography AS center,
        $radius_miles * 1609.34 AS radius_meters
),
filtered_providers AS (
    SELECT
        p.id,
        p.business_name,
        p.slug,
        p.description,
        p.avg_rating,
        p.review_count,
        p.min_price_cents,
        p.max_price_cents,
        p.is_verified,
        p.is_promoted,
        p.promotion_tier,
        p.response_rate,
        p.profile_completeness,
        p.location,
        ST_Y(p.location::geometry) AS lat,
        ST_X(p.location::geometry) AS lng,
        p.address_line1,
        p.city,
        p.state,
        p.postal_code,
        ST_Distance(p.location, sp.center) / 1609.34 AS distance_miles
    FROM providers p, search_params sp
    WHERE
        p.is_active = true
        AND ST_DWithin(p.location, sp.center, sp.radius_meters)
        -- Category filter
        AND (
            $category_slug IS NULL
            OR EXISTS (
                SELECT 1 FROM provider_categories pc
                JOIN categories c ON pc.category_id = c.id
                WHERE pc.provider_id = p.id AND c.slug = $category_slug
            )
        )
        -- Rating filter
        AND ($min_rating IS NULL OR p.avg_rating >= $min_rating)
        -- Price filter
        AND ($max_price IS NULL OR p.min_price_cents <= $max_price)
        AND ($min_price IS NULL OR p.max_price_cents >= $min_price)
        -- Verified filter
        AND ($verified_only IS NULL OR $verified_only = false OR p.is_verified = true)
        -- Text search
        AND (
            $query IS NULL
            OR to_tsvector('english', p.business_name || ' ' || COALESCE(p.description, ''))
               @@ plainto_tsquery('english', $query)
        )
        -- Availability filter
        AND (
            $date IS NULL
            OR provider_has_availability(p.id, $date::DATE, $time::TIME)
        )
),
ranked_providers AS (
    SELECT
        fp.*,
        -- Calculate relevance score (see Section 6)
        CASE
            WHEN fp.is_promoted AND fp.promotion_tier = 2 THEN 100
            WHEN fp.is_promoted AND fp.promotion_tier = 1 THEN 50
            ELSE 0
        END +
        (1 - LEAST(fp.distance_miles / $radius_miles, 1)) * 30 +
        (fp.avg_rating / 5.0) * 25 +
        LEAST(fp.review_count / 100.0, 1) * 15 +
        fp.response_rate * 10 +
        fp.profile_completeness * 5 AS relevance_score
    FROM filtered_providers fp
)
SELECT
    rp.*,
    (SELECT COUNT(*) FROM ranked_providers) AS total_count,
    ARRAY_AGG(DISTINCT c.slug) FILTER (WHERE c.slug IS NOT NULL) AS categories
FROM ranked_providers rp
LEFT JOIN provider_categories pc ON rp.id = pc.provider_id
LEFT JOIN categories c ON pc.category_id = c.id
GROUP BY
    rp.id, rp.business_name, rp.slug, rp.description, rp.avg_rating,
    rp.review_count, rp.min_price_cents, rp.max_price_cents, rp.is_verified,
    rp.is_promoted, rp.promotion_tier, rp.response_rate, rp.profile_completeness,
    rp.location, rp.lat, rp.lng, rp.address_line1, rp.city, rp.state,
    rp.postal_code, rp.distance_miles, rp.relevance_score
ORDER BY
    CASE $sort
        WHEN 'distance' THEN rp.distance_miles
        WHEN 'price_low' THEN rp.min_price_cents
        WHEN 'price_high' THEN -rp.max_price_cents
        ELSE -rp.relevance_score
    END,
    CASE $sort
        WHEN 'rating' THEN -rp.avg_rating
        WHEN 'reviews' THEN -rp.review_count
        ELSE 0
    END,
    rp.distance_miles ASC  -- Secondary sort by distance
LIMIT $limit OFFSET ($page - 1) * $limit;
```

### 5.5 Geocoding Integration

```typescript
// Backend service for geocoding addresses
interface GeocodingService {
  // Forward geocoding: address to coordinates
  geocode(address: string): Promise<{
    lat: number;
    lng: number;
    formattedAddress: string;
    confidence: number;
  }>;

  // Reverse geocoding: coordinates to address
  reverseGeocode(lat: number, lng: number): Promise<{
    address: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  }>;
}

// Implementation with Mapbox
class MapboxGeocodingService implements GeocodingService {
  private readonly apiKey: string;
  private readonly baseUrl = 'https://api.mapbox.com/geocoding/v5/mapbox.places';

  async geocode(address: string) {
    const response = await fetch(
      `${this.baseUrl}/${encodeURIComponent(address)}.json?access_token=${this.apiKey}&limit=1`
    );
    const data = await response.json();

    if (data.features.length === 0) {
      throw new Error('Address not found');
    }

    const feature = data.features[0];
    return {
      lat: feature.center[1],
      lng: feature.center[0],
      formattedAddress: feature.place_name,
      confidence: feature.relevance
    };
  }
}
```

---

## 6. Search Ranking Algorithm

### 6.1 Ranking Factors

| Factor | Weight | Description | Range |
|--------|--------|-------------|-------|
| Distance | 30% | Proximity to search location | 0-1 (inverted) |
| Rating | 25% | Average star rating | 0-5 |
| Review Count | 15% | Number of reviews (with diminishing returns) | 0-1 |
| Response Rate | 10% | How often provider responds | 0-1 |
| Profile Completeness | 5% | Photos, description, services | 0-1 |
| Recency | 5% | Recent activity/bookings | 0-1 |
| Promoted | 10% | Paid promotion boost | 0-100 |

### 6.2 Scoring Formula

```typescript
interface RankingFactors {
  distance: number;        // Miles from search center
  maxDistance: number;     // Search radius
  avgRating: number;       // 0-5
  reviewCount: number;
  responseRate: number;    // 0-1
  profileCompleteness: number; // 0-1
  lastActiveAt: Date;
  isPromoted: boolean;
  promotionTier: number;   // 0=none, 1=basic, 2=premium
}

function calculateRelevanceScore(factors: RankingFactors): number {
  // Distance score (closer = higher, inverted)
  const distanceScore = 1 - Math.min(factors.distance / factors.maxDistance, 1);

  // Rating score (normalized to 0-1)
  const ratingScore = factors.avgRating / 5;

  // Review count with diminishing returns (log scale)
  // 100 reviews = 1.0, 10 reviews = 0.5, 1 review = 0
  const reviewScore = Math.min(Math.log10(factors.reviewCount + 1) / 2, 1);

  // Recency score (active in last 7 days = 1.0)
  const daysSinceActive = (Date.now() - factors.lastActiveAt.getTime()) / (1000 * 60 * 60 * 24);
  const recencyScore = Math.max(1 - (daysSinceActive / 30), 0);

  // Promotion boost
  let promotionBoost = 0;
  if (factors.isPromoted) {
    promotionBoost = factors.promotionTier === 2 ? 100 : 50;
  }

  // Weighted sum
  const baseScore =
    (distanceScore * 0.30) +
    (ratingScore * 0.25) +
    (reviewScore * 0.15) +
    (factors.responseRate * 0.10) +
    (factors.profileCompleteness * 0.05) +
    (recencyScore * 0.05);

  // Scale to 0-100 and add promotion
  return (baseScore * 100) + promotionBoost;
}
```

### 6.3 Query-Specific Boosting

```typescript
// Boost factors when text search is present
function calculateTextSearchBoost(factors: {
  queryMatch: 'exact' | 'partial' | 'fuzzy';
  matchField: 'name' | 'description' | 'service';
}): number {
  const matchTypeBoost = {
    exact: 1.5,
    partial: 1.2,
    fuzzy: 1.0
  };

  const fieldBoost = {
    name: 1.3,
    service: 1.2,
    description: 1.0
  };

  return matchTypeBoost[factors.queryMatch] * fieldBoost[factors.matchField];
}
```

### 6.4 Promoted Listings Integration

```sql
-- Promoted listings appear at top but are clearly marked
-- Premium (tier 2): Guaranteed top 3 position
-- Basic (tier 1): Boosted but not guaranteed position

WITH ranked AS (
    SELECT
        *,
        ROW_NUMBER() OVER (
            ORDER BY
                CASE WHEN is_promoted AND promotion_tier = 2 THEN 0 ELSE 1 END,
                relevance_score DESC
        ) as rank
    FROM search_results
)
SELECT * FROM ranked
ORDER BY
    CASE WHEN is_promoted AND promotion_tier = 2 AND rank <= 3 THEN rank ELSE 1000 END,
    relevance_score DESC;
```

---

## 7. Frontend Components

### 7.1 Component Tree

```
SearchPage/
├── SearchBar/
│   ├── LocationInput
│   ├── CategoryDropdown
│   └── SearchButton
├── FilterPanel/
│   ├── CategoryFilter
│   ├── PriceRangeSlider
│   ├── RatingFilter
│   ├── DistanceSlider
│   ├── DatePicker
│   └── VerifiedToggle
├── SearchResults/
│   ├── ResultsHeader (count, sort)
│   ├── ViewToggle (list/map)
│   ├── ProviderList/
│   │   └── ProviderCard[]
│   ├── MapView/
│   │   └── ProviderMarker[]
│   ├── LoadingSkeletons
│   ├── NoResults
│   └── Pagination
└── MobileFilterDrawer
```

### 7.2 SearchBar Component

```tsx
// components/search/SearchBar.tsx
import { useState, useCallback, useRef } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { SearchSuggestions } from './SearchSuggestions';
import { LocationInput } from './LocationInput';

interface SearchBarProps {
  onSearch: (params: SearchParams) => void;
  initialQuery?: string;
  initialLocation?: Location;
}

export function SearchBar({ onSearch, initialQuery, initialLocation }: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery || '');
  const [location, setLocation] = useState<Location | null>(initialLocation || null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const debouncedQuery = useDebounce(query, 300);

  const handleSearch = useCallback(() => {
    if (!location) {
      // Prompt for location
      return;
    }

    onSearch({
      query,
      lat: location.lat,
      lng: location.lng
    });
    setShowSuggestions(false);
  }, [query, location, onSearch]);

  const handleSuggestionSelect = useCallback((suggestion: Suggestion) => {
    if (suggestion.type === 'provider') {
      // Navigate directly to provider
      window.location.href = `/provider/${suggestion.id}`;
    } else {
      setQuery(suggestion.text);
      handleSearch();
    }
  }, [handleSearch]);

  return (
    <div className="relative w-full">
      <div className="flex gap-2 p-2 bg-white rounded-lg shadow-md">
        {/* Search Input */}
        <div className="relative flex-1">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setShowSuggestions(true)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Search for services..."
            className="w-full px-4 py-3 pl-10 border rounded-lg focus:ring-2 focus:ring-blue-500"
          />
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        </div>

        {/* Location Input */}
        <LocationInput
          value={location}
          onChange={setLocation}
          className="w-64"
        />

        {/* Search Button */}
        <button
          onClick={handleSearch}
          className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
        >
          Search
        </button>
      </div>

      {/* Suggestions Dropdown */}
      {showSuggestions && debouncedQuery.length >= 2 && (
        <SearchSuggestions
          query={debouncedQuery}
          location={location}
          onSelect={handleSuggestionSelect}
          onClose={() => setShowSuggestions(false)}
        />
      )}
    </div>
  );
}
```

### 7.3 ProviderCard Component

```tsx
// components/search/ProviderCard.tsx
interface ProviderCardProps {
  provider: SearchResultProvider;
  onSelect: (id: string) => void;
}

export function ProviderCard({ provider, onSelect }: ProviderCardProps) {
  return (
    <div
      className="flex gap-4 p-4 bg-white rounded-lg shadow hover:shadow-md transition cursor-pointer"
      onClick={() => onSelect(provider.id)}
    >
      {/* Image */}
      <div className="relative w-24 h-24 flex-shrink-0">
        <img
          src={provider.images.thumbnail}
          alt={provider.businessName}
          className="w-full h-full object-cover rounded-lg"
        />
        {provider.isPromoted && (
          <span className="absolute top-1 left-1 px-1.5 py-0.5 bg-yellow-400 text-xs font-medium rounded">
            Featured
          </span>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-gray-900 truncate">
              {provider.businessName}
            </h3>
            <p className="text-sm text-gray-500">
              {provider.categories[0]?.name} • {provider.distance.value.toFixed(1)} {provider.distance.unit}
            </p>
          </div>

          {/* Rating */}
          <div className="flex items-center gap-1">
            <StarIcon className="w-4 h-4 text-yellow-400" />
            <span className="font-medium">{provider.rating.average.toFixed(1)}</span>
            <span className="text-sm text-gray-400">({provider.rating.count})</span>
          </div>
        </div>

        {/* Price Range */}
        <div className="mt-2 flex items-center gap-2">
          <span className="text-sm font-medium">
            {formatPrice(provider.pricing.min)} - {formatPrice(provider.pricing.max)}
          </span>
          {provider.isVerified && (
            <span className="flex items-center gap-1 text-xs text-green-600">
              <CheckCircleIcon className="w-3.5 h-3.5" />
              Verified
            </span>
          )}
        </div>

        {/* Badges */}
        {provider.badges.length > 0 && (
          <div className="mt-2 flex gap-1">
            {provider.badges.map(badge => (
              <ProviderBadge key={badge} type={badge} />
            ))}
          </div>
        )}

        {/* Next Available */}
        {provider.nextAvailable && (
          <p className="mt-2 text-sm text-green-600">
            Next available: {formatDate(provider.nextAvailable)}
          </p>
        )}
      </div>
    </div>
  );
}
```

### 7.4 FilterPanel Component

```tsx
// components/search/FilterPanel.tsx
interface FilterPanelProps {
  filters: SearchFilters;
  availableFilters: AvailableFilters;
  onChange: (filters: SearchFilters) => void;
  onReset: () => void;
}

export function FilterPanel({
  filters,
  availableFilters,
  onChange,
  onReset
}: FilterPanelProps) {
  const activeFilterCount = countActiveFilters(filters);

  return (
    <div className="w-64 bg-white rounded-lg shadow p-4 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-gray-900">Filters</h3>
        {activeFilterCount > 0 && (
          <button
            onClick={onReset}
            className="text-sm text-blue-600 hover:underline"
          >
            Reset ({activeFilterCount})
          </button>
        )}
      </div>

      {/* Category Filter */}
      <div>
        <h4 className="text-sm font-medium text-gray-700 mb-2">Category</h4>
        <div className="space-y-2">
          {availableFilters.categories.map(cat => (
            <label key={cat.slug} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="category"
                checked={filters.category === cat.slug}
                onChange={() => onChange({ ...filters, category: cat.slug })}
                className="text-blue-600"
              />
              <span className="text-sm">{cat.name}</span>
              <span className="text-xs text-gray-400 ml-auto">({cat.count})</span>
            </label>
          ))}
        </div>
      </div>

      {/* Price Range */}
      <div>
        <h4 className="text-sm font-medium text-gray-700 mb-2">Price Range</h4>
        <PriceRangeSlider
          min={availableFilters.priceRange.min}
          max={availableFilters.priceRange.max}
          value={[filters.minPrice || 0, filters.maxPrice || availableFilters.priceRange.max]}
          onChange={([min, max]) => onChange({ ...filters, minPrice: min, maxPrice: max })}
        />
        <div className="flex justify-between text-xs text-gray-500 mt-1">
          <span>{formatPrice(filters.minPrice || 0)}</span>
          <span>{formatPrice(filters.maxPrice || availableFilters.priceRange.max)}</span>
        </div>
      </div>

      {/* Rating Filter */}
      <div>
        <h4 className="text-sm font-medium text-gray-700 mb-2">Minimum Rating</h4>
        <div className="flex gap-2">
          {[4, 3, 2, 1].map(rating => (
            <button
              key={rating}
              onClick={() => onChange({ ...filters, minRating: rating })}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-sm ${
                filters.minRating === rating
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <StarIcon className="w-4 h-4" />
              {rating}+
            </button>
          ))}
        </div>
      </div>

      {/* Distance Filter */}
      <div>
        <h4 className="text-sm font-medium text-gray-700 mb-2">
          Distance: {filters.radius || 10} miles
        </h4>
        <input
          type="range"
          min={1}
          max={50}
          value={filters.radius || 10}
          onChange={(e) => onChange({ ...filters, radius: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      {/* Date Filter */}
      <div>
        <h4 className="text-sm font-medium text-gray-700 mb-2">Available Date</h4>
        <input
          type="date"
          value={filters.date || ''}
          onChange={(e) => onChange({ ...filters, date: e.target.value })}
          min={new Date().toISOString().split('T')[0]}
          className="w-full px-3 py-2 border rounded-lg"
        />
      </div>

      {/* Verified Only */}
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={filters.verifiedOnly || false}
          onChange={(e) => onChange({ ...filters, verifiedOnly: e.target.checked })}
          className="text-blue-600 rounded"
        />
        <span className="text-sm">Verified providers only</span>
      </label>
    </div>
  );
}
```

### 7.5 MapView Component

```tsx
// components/search/MapView.tsx
import { useRef, useEffect, useState } from 'react';
import mapboxgl from 'mapbox-gl';

interface MapViewProps {
  providers: SearchResultProvider[];
  center: { lat: number; lng: number };
  radius: number;
  onProviderSelect: (id: string) => void;
  selectedProviderId?: string;
}

export function MapView({
  providers,
  center,
  radius,
  onProviderSelect,
  selectedProviderId
}: MapViewProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());

  // Initialize map
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [center.lng, center.lat],
      zoom: calculateZoomForRadius(radius)
    });

    // Add navigation controls
    map.current.addControl(new mapboxgl.NavigationControl(), 'top-right');

    // Add user location marker
    new mapboxgl.Marker({ color: '#3B82F6' })
      .setLngLat([center.lng, center.lat])
      .addTo(map.current);

    return () => {
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Update markers when providers change
  useEffect(() => {
    if (!map.current) return;

    // Remove old markers
    markersRef.current.forEach(marker => marker.remove());
    markersRef.current.clear();

    // Add new markers
    providers.forEach(provider => {
      const el = document.createElement('div');
      el.className = 'provider-marker';
      el.innerHTML = `
        <div class="w-8 h-8 bg-white rounded-full shadow-md flex items-center justify-center border-2 ${
          provider.id === selectedProviderId ? 'border-blue-600' : 'border-gray-200'
        }">
          <span class="text-xs font-bold">${provider.rating.average.toFixed(1)}</span>
        </div>
      `;

      const marker = new mapboxgl.Marker(el)
        .setLngLat([provider.location.lng, provider.location.lat])
        .setPopup(
          new mapboxgl.Popup({ offset: 25 })
            .setHTML(`
              <div class="p-2">
                <h4 class="font-semibold">${provider.businessName}</h4>
                <p class="text-sm text-gray-500">${provider.categories[0]?.name}</p>
                <p class="text-sm">${formatPrice(provider.pricing.min)}+</p>
              </div>
            `)
        )
        .addTo(map.current!);

      el.addEventListener('click', () => onProviderSelect(provider.id));
      markersRef.current.set(provider.id, marker);
    });
  }, [providers, selectedProviderId]);

  // Fit bounds when providers change
  useEffect(() => {
    if (!map.current || providers.length === 0) return;

    const bounds = new mapboxgl.LngLatBounds();
    bounds.extend([center.lng, center.lat]);
    providers.forEach(p => bounds.extend([p.location.lng, p.location.lat]));

    map.current.fitBounds(bounds, { padding: 50 });
  }, [providers, center]);

  return (
    <div ref={mapContainer} className="w-full h-[500px] rounded-lg overflow-hidden" />
  );
}

function calculateZoomForRadius(radiusMiles: number): number {
  // Approximate zoom level based on radius
  if (radiusMiles <= 1) return 15;
  if (radiusMiles <= 5) return 13;
  if (radiusMiles <= 10) return 12;
  if (radiusMiles <= 25) return 11;
  return 10;
}
```

### 7.6 Loading Skeletons

```tsx
// components/search/LoadingSkeletons.tsx
export function ProviderCardSkeleton() {
  return (
    <div className="flex gap-4 p-4 bg-white rounded-lg shadow animate-pulse">
      <div className="w-24 h-24 bg-gray-200 rounded-lg" />
      <div className="flex-1 space-y-3">
        <div className="h-5 bg-gray-200 rounded w-3/4" />
        <div className="h-4 bg-gray-200 rounded w-1/2" />
        <div className="h-4 bg-gray-200 rounded w-1/4" />
      </div>
    </div>
  );
}

export function SearchResultsSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }).map((_, i) => (
        <ProviderCardSkeleton key={i} />
      ))}
    </div>
  );
}
```

### 7.7 NoResults Component

```tsx
// components/search/NoResults.tsx
interface NoResultsProps {
  query?: string;
  filters: SearchFilters;
  onResetFilters: () => void;
  onExpandRadius: () => void;
}

export function NoResults({
  query,
  filters,
  onResetFilters,
  onExpandRadius
}: NoResultsProps) {
  const hasFilters = countActiveFilters(filters) > 0;

  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <SearchXIcon className="w-16 h-16 text-gray-300 mb-4" />

      <h3 className="text-lg font-semibold text-gray-900 mb-2">
        No providers found
      </h3>

      <p className="text-gray-500 mb-6 max-w-md">
        {query
          ? `We couldn't find any providers matching "${query}" in your area.`
          : `We couldn't find any providers matching your criteria.`
        }
      </p>

      <div className="flex flex-col sm:flex-row gap-3">
        {hasFilters && (
          <button
            onClick={onResetFilters}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Clear all filters
          </button>
        )}

        <button
          onClick={onExpandRadius}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          Expand search area
        </button>
      </div>

      {/* Suggestions */}
      <div className="mt-8">
        <p className="text-sm text-gray-500 mb-3">Try these suggestions:</p>
        <ul className="text-sm text-gray-600 space-y-1">
          <li>Check your spelling</li>
          <li>Try more general terms</li>
          <li>Remove some filters</li>
          <li>Increase search distance</li>
        </ul>
      </div>
    </div>
  );
}
```

---

## 8. Autocomplete & Suggestions

### 8.1 Suggestion Types

```typescript
type SuggestionType = 'service' | 'category' | 'provider' | 'search';

interface Suggestion {
  type: SuggestionType;
  text: string;
  id?: string;           // For provider/category
  slug?: string;         // For category
  category?: string;     // For service
  count?: number;        // Result count
  distance?: number;     // For provider
  icon?: string;
}

interface SuggestionsResponse {
  suggestions: Suggestion[];
  recent: Suggestion[];
  popular: Suggestion[];
}
```

### 8.2 Backend Suggestion Query

```sql
-- Combined suggestion query
WITH service_matches AS (
    SELECT DISTINCT ON (name)
        'service' as type,
        s.name as text,
        c.name as category,
        COUNT(*) OVER (PARTITION BY s.name) as count
    FROM services s
    JOIN categories c ON s.category_id = c.id
    WHERE
        s.is_active = true
        AND s.name ILIKE $query || '%'
    ORDER BY s.name, count DESC
    LIMIT 5
),
category_matches AS (
    SELECT
        'category' as type,
        c.name as text,
        c.slug,
        (
            SELECT COUNT(DISTINCT pc.provider_id)
            FROM provider_categories pc
            JOIN providers p ON pc.provider_id = p.id
            WHERE pc.category_id = c.id AND p.is_active = true
        ) as count
    FROM categories c
    WHERE
        c.is_active = true
        AND c.name ILIKE '%' || $query || '%'
    ORDER BY count DESC
    LIMIT 3
),
provider_matches AS (
    SELECT
        'provider' as type,
        p.business_name as text,
        p.id::text as id,
        ST_Distance(
            p.location,
            ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography
        ) / 1609.34 as distance
    FROM providers p
    WHERE
        p.is_active = true
        AND p.business_name ILIKE '%' || $query || '%'
        AND ($lat IS NULL OR ST_DWithin(
            p.location,
            ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography,
            80467  -- 50 miles in meters
        ))
    ORDER BY distance NULLS LAST
    LIMIT 3
)
SELECT * FROM service_matches
UNION ALL
SELECT type, text, NULL, NULL, count FROM category_matches
UNION ALL
SELECT type, text, id, NULL, NULL FROM provider_matches;
```

### 8.3 Recent Searches (Client-Side)

```typescript
// hooks/useRecentSearches.ts
const STORAGE_KEY = 'whereto_recent_searches';
const MAX_RECENT = 5;

interface RecentSearch {
  query: string;
  timestamp: number;
  location?: {
    city: string;
    state: string;
  };
}

export function useRecentSearches() {
  const [recent, setRecent] = useState<RecentSearch[]>([]);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        setRecent(JSON.parse(stored));
      } catch (e) {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  const addSearch = useCallback((search: Omit<RecentSearch, 'timestamp'>) => {
    setRecent(prev => {
      // Remove duplicates
      const filtered = prev.filter(s => s.query !== search.query);

      const updated = [
        { ...search, timestamp: Date.now() },
        ...filtered
      ].slice(0, MAX_RECENT);

      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const clearRecent = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setRecent([]);
  }, []);

  return { recent, addSearch, clearRecent };
}
```

### 8.4 Popular Searches (Backend)

```sql
-- Track and query popular searches
CREATE TABLE search_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query TEXT NOT NULL,
    normalized_query TEXT NOT NULL,  -- Lowercase, trimmed
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    result_count INTEGER,
    user_id UUID,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_search_logs_query ON search_logs (normalized_query);
CREATE INDEX idx_search_logs_created ON search_logs (created_at);

-- Get popular searches (last 7 days)
SELECT
    normalized_query as query,
    COUNT(*) as search_count
FROM search_logs
WHERE
    created_at > NOW() - INTERVAL '7 days'
    AND result_count > 0  -- Only successful searches
GROUP BY normalized_query
ORDER BY search_count DESC
LIMIT 10;
```

---

## 9. Performance Optimization

### 9.1 Caching Strategy

```typescript
// Redis caching layers
interface CacheConfig {
  // Search results cache (short TTL due to availability changes)
  searchResults: {
    prefix: 'search:results:',
    ttl: 60,  // 1 minute
    keyGenerator: (params: SearchParams) => string
  };

  // Categories cache (longer TTL, changes rarely)
  categories: {
    prefix: 'search:categories:',
    ttl: 3600,  // 1 hour
  };

  // Popular searches (refresh periodically)
  popularSearches: {
    prefix: 'search:popular:',
    ttl: 1800,  // 30 minutes
  };

  // Provider counts by area (for category counts)
  providerCounts: {
    prefix: 'search:counts:',
    ttl: 300,  // 5 minutes
  };
}

// Cache key generation (deterministic)
function generateSearchCacheKey(params: SearchParams): string {
  const normalized = {
    lat: Math.round(params.lat * 1000) / 1000,  // 3 decimal places (~100m precision)
    lng: Math.round(params.lng * 1000) / 1000,
    radius: params.radius || 10,
    category: params.category || '',
    minRating: params.minRating || 0,
    maxPrice: params.maxPrice || 0,
    date: params.date || '',
    sort: params.sort || 'relevance',
    page: params.page || 1
  };

  return `search:results:${JSON.stringify(normalized)}`;
}
```

### 9.2 Pagination Strategy

```typescript
// Cursor-based pagination for better performance
interface CursorPagination {
  cursor?: string;  // Encoded (relevance_score, id) tuple
  limit: number;
}

// Cursor encoding/decoding
function encodeCursor(score: number, id: string): string {
  return Buffer.from(`${score}:${id}`).toString('base64');
}

function decodeCursor(cursor: string): { score: number; id: string } {
  const decoded = Buffer.from(cursor, 'base64').toString('utf-8');
  const [score, id] = decoded.split(':');
  return { score: parseFloat(score), id };
}

// SQL with cursor pagination
const cursorQuery = `
  SELECT * FROM ranked_providers
  WHERE
    ($cursor_score IS NULL OR
     (relevance_score, id) < ($cursor_score, $cursor_id::uuid))
  ORDER BY relevance_score DESC, id DESC
  LIMIT $limit + 1  -- Fetch one extra to determine hasNext
`;
```

### 9.3 Query Optimization

```typescript
// Debounced search hook
function useSearch(initialFilters: SearchFilters) {
  const [filters, setFilters] = useState(initialFilters);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);

  // Debounce filter changes (300ms)
  const debouncedFilters = useDebounce(filters, 300);

  // Abort controller for cancelling in-flight requests
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    async function search() {
      // Cancel previous request
      abortControllerRef.current?.abort();
      abortControllerRef.current = new AbortController();

      setLoading(true);

      try {
        const response = await fetch(
          `/api/v1/search/providers?${buildQueryString(debouncedFilters)}`,
          { signal: abortControllerRef.current.signal }
        );

        if (!response.ok) throw new Error('Search failed');

        const data = await response.json();
        setResults(data.data);
      } catch (e) {
        if (e.name !== 'AbortError') {
          console.error('Search error:', e);
        }
      } finally {
        setLoading(false);
      }
    }

    search();

    return () => abortControllerRef.current?.abort();
  }, [debouncedFilters]);

  return { results, loading, filters, setFilters };
}
```

### 9.4 Lazy Loading

```tsx
// Infinite scroll with intersection observer
function useInfiniteSearch(initialFilters: SearchFilters) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;

    setLoading(true);

    try {
      const response = await searchProviders({
        ...initialFilters,
        page: page + 1
      });

      setProviders(prev => [...prev, ...response.providers]);
      setHasMore(response.pagination.hasNext);
      setPage(p => p + 1);
    } finally {
      setLoading(false);
    }
  }, [page, loading, hasMore, initialFilters]);

  // Intersection observer for infinite scroll
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadMoreRef = useCallback((node: HTMLDivElement | null) => {
    if (loading) return;

    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    observerRef.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore) {
        loadMore();
      }
    });

    if (node) {
      observerRef.current.observe(node);
    }
  }, [loading, hasMore, loadMore]);

  return { providers, loading, hasMore, loadMoreRef };
}
```

---

## 10. Mobile & Location Handling

### 10.1 Geolocation Service

```typescript
// services/geolocation.ts
interface GeolocationResult {
  lat: number;
  lng: number;
  accuracy: number;
  source: 'gps' | 'ip' | 'manual';
}

interface GeolocationError {
  code: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'NOT_SUPPORTED';
  message: string;
}

class GeolocationService {
  private cachedPosition: GeolocationResult | null = null;
  private cacheExpiry: number = 0;
  private readonly CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  async getCurrentPosition(options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }): Promise<GeolocationResult> {
    // Check cache
    if (this.cachedPosition && Date.now() < this.cacheExpiry) {
      return this.cachedPosition;
    }

    // Try browser geolocation
    if ('geolocation' in navigator) {
      try {
        const position = await this.getBrowserPosition(options);
        this.cachePosition(position);
        return position;
      } catch (error) {
        console.warn('Browser geolocation failed:', error);
        // Fall through to IP-based
      }
    }

    // Fallback to IP-based geolocation
    return this.getIPBasedPosition();
  }

  private getBrowserPosition(options?: PositionOptions): Promise<GeolocationResult> {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy,
            source: 'gps'
          });
        },
        (error) => {
          const errorMap: Record<number, GeolocationError['code']> = {
            1: 'PERMISSION_DENIED',
            2: 'POSITION_UNAVAILABLE',
            3: 'TIMEOUT'
          };

          reject({
            code: errorMap[error.code] || 'POSITION_UNAVAILABLE',
            message: error.message
          });
        },
        {
          enableHighAccuracy: options?.enableHighAccuracy ?? false,
          timeout: options?.timeout ?? 10000,
          maximumAge: options?.maximumAge ?? 60000
        }
      );
    });
  }

  private async getIPBasedPosition(): Promise<GeolocationResult> {
    const response = await fetch('/api/v1/geolocation/ip');

    if (!response.ok) {
      throw { code: 'POSITION_UNAVAILABLE', message: 'IP geolocation failed' };
    }

    const data = await response.json();
    return {
      lat: data.lat,
      lng: data.lng,
      accuracy: 5000,  // ~5km accuracy for IP-based
      source: 'ip'
    };
  }

  private cachePosition(position: GeolocationResult): void {
    this.cachedPosition = position;
    this.cacheExpiry = Date.now() + this.CACHE_DURATION;
  }
}

export const geolocationService = new GeolocationService();
```

### 10.2 Location Permission Handling

```tsx
// components/LocationPermissionModal.tsx
interface LocationPermissionModalProps {
  isOpen: boolean;
  onAllow: () => void;
  onDeny: () => void;
  onManualEntry: () => void;
}

export function LocationPermissionModal({
  isOpen,
  onAllow,
  onDeny,
  onManualEntry
}: LocationPermissionModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onDeny}>
      <div className="p-6 text-center">
        <MapPinIcon className="w-16 h-16 text-blue-500 mx-auto mb-4" />

        <h2 className="text-xl font-semibold mb-2">
          Enable Location Services
        </h2>

        <p className="text-gray-600 mb-6">
          Whereto needs your location to show nearby service providers.
          Your location is never shared with third parties.
        </p>

        <div className="space-y-3">
          <button
            onClick={onAllow}
            className="w-full py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Allow Location Access
          </button>

          <button
            onClick={onManualEntry}
            className="w-full py-3 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Enter Location Manually
          </button>

          <button
            onClick={onDeny}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            Not now
          </button>
        </div>
      </div>
    </Modal>
  );
}
```

### 10.3 Location Input with Autocomplete

```tsx
// components/LocationInput.tsx
interface LocationInputProps {
  value: Location | null;
  onChange: (location: Location) => void;
  placeholder?: string;
}

export function LocationInput({ value, onChange, placeholder }: LocationInputProps) {
  const [query, setQuery] = useState(value?.displayName || '');
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [detecting, setDetecting] = useState(false);

  const debouncedQuery = useDebounce(query, 300);

  // Fetch location suggestions
  useEffect(() => {
    if (debouncedQuery.length < 3) {
      setSuggestions([]);
      return;
    }

    async function fetchSuggestions() {
      const response = await fetch(
        `/api/v1/geolocation/autocomplete?q=${encodeURIComponent(debouncedQuery)}`
      );
      const data = await response.json();
      setSuggestions(data.suggestions);
    }

    fetchSuggestions();
  }, [debouncedQuery]);

  const detectLocation = async () => {
    setDetecting(true);

    try {
      const position = await geolocationService.getCurrentPosition();
      const address = await reverseGeocode(position.lat, position.lng);

      onChange({
        lat: position.lat,
        lng: position.lng,
        displayName: address.city + ', ' + address.state
      });
      setQuery(address.city + ', ' + address.state);
    } catch (error) {
      console.error('Location detection failed:', error);
      // Show error toast
    } finally {
      setDetecting(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setShowSuggestions(true)}
          placeholder={placeholder || 'Enter city or zip code'}
          className="w-full px-4 py-2 pr-10 border rounded-lg"
        />

        <button
          onClick={detectLocation}
          disabled={detecting}
          className="absolute right-2 p-1 text-gray-400 hover:text-blue-600"
          title="Use my location"
        >
          {detecting ? (
            <SpinnerIcon className="w-5 h-5 animate-spin" />
          ) : (
            <CrosshairIcon className="w-5 h-5" />
          )}
        </button>
      </div>

      {/* Suggestions dropdown */}
      {showSuggestions && suggestions.length > 0 && (
        <ul className="absolute z-10 w-full mt-1 bg-white border rounded-lg shadow-lg">
          {suggestions.map((suggestion, index) => (
            <li
              key={index}
              onClick={() => {
                onChange(suggestion);
                setQuery(suggestion.displayName);
                setShowSuggestions(false);
              }}
              className="px-4 py-2 cursor-pointer hover:bg-gray-50"
            >
              <span className="font-medium">{suggestion.displayName}</span>
              {suggestion.type === 'city' && (
                <span className="text-sm text-gray-500 ml-2">
                  {suggestion.state}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

### 10.4 IP-Based Geolocation API

```typescript
// Backend: /api/v1/geolocation/ip
import { Request, Response } from 'express';
import geoip from 'geoip-lite';

export async function getIPLocation(req: Request, res: Response) {
  // Get client IP
  const ip = req.headers['x-forwarded-for']?.toString().split(',')[0]
    || req.socket.remoteAddress
    || '';

  // Skip for localhost/private IPs
  if (isPrivateIP(ip)) {
    // Return default location (could be based on config)
    return res.json({
      lat: 40.7128,
      lng: -74.0060,
      city: 'New York',
      state: 'NY',
      country: 'US',
      source: 'default'
    });
  }

  const geo = geoip.lookup(ip);

  if (!geo) {
    return res.status(404).json({
      error: 'LOCATION_NOT_FOUND',
      message: 'Could not determine location from IP'
    });
  }

  return res.json({
    lat: geo.ll[0],
    lng: geo.ll[1],
    city: geo.city,
    state: geo.region,
    country: geo.country,
    source: 'ip'
  });
}

function isPrivateIP(ip: string): boolean {
  return /^(127\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|192\.168\.)/.test(ip)
    || ip === '::1'
    || ip === 'localhost';
}
```

---

## 11. Acceptance Criteria

### 11.1 Search Providers

| Criteria | Description | Priority |
|----------|-------------|----------|
| AC-S001 | User can search providers by current location (GPS) | P0 |
| AC-S002 | User can search providers by entered location | P0 |
| AC-S003 | Search returns providers within specified radius | P0 |
| AC-S004 | Search results show distance from search location | P0 |
| AC-S005 | User can filter by category | P0 |
| AC-S006 | User can filter by minimum rating | P1 |
| AC-S007 | User can filter by price range | P1 |
| AC-S008 | User can filter by availability date | P1 |
| AC-S009 | User can sort by distance, rating, price, relevance | P1 |
| AC-S010 | Search results paginate correctly | P0 |
| AC-S011 | Empty results show helpful message with suggestions | P1 |
| AC-S012 | Search completes in under 500ms for 95th percentile | P1 |

### 11.2 Autocomplete & Suggestions

| Criteria | Description | Priority |
|----------|-------------|----------|
| AC-A001 | Suggestions appear after 2 characters | P1 |
| AC-A002 | Suggestions include services, categories, and providers | P1 |
| AC-A003 | Suggestions are debounced (300ms) | P1 |
| AC-A004 | Recent searches are stored locally | P2 |
| AC-A005 | Popular searches are displayed when input is focused | P2 |
| AC-A006 | Selecting a provider navigates directly to their page | P1 |
| AC-A007 | Keyboard navigation works (up/down arrows, enter) | P2 |

### 11.3 Map View

| Criteria | Description | Priority |
|----------|-------------|----------|
| AC-M001 | Map displays all search result providers as markers | P1 |
| AC-M002 | Clicking a marker shows provider preview | P1 |
| AC-M003 | Map auto-fits bounds to show all results | P1 |
| AC-M004 | User's search location is marked distinctly | P1 |
| AC-M005 | Map and list views are synchronized (selection) | P2 |
| AC-M006 | Map is responsive on mobile devices | P1 |

### 11.4 Filters

| Criteria | Description | Priority |
|----------|-------------|----------|
| AC-F001 | Active filter count is displayed | P2 |
| AC-F002 | All filters can be reset at once | P1 |
| AC-F003 | Filters update results without page reload | P1 |
| AC-F004 | Mobile filter panel opens as drawer/modal | P1 |
| AC-F005 | Available filter options show result counts | P2 |
| AC-F006 | Unavailable filter options are disabled or hidden | P2 |

### 11.5 Location Handling

| Criteria | Description | Priority |
|----------|-------------|----------|
| AC-L001 | App requests location permission with clear explanation | P0 |
| AC-L002 | User can deny permission and enter location manually | P0 |
| AC-L003 | IP-based fallback works when GPS is unavailable | P1 |
| AC-L004 | Location input supports autocomplete for cities/addresses | P1 |
| AC-L005 | Location is cached for 5 minutes to reduce battery drain | P2 |
| AC-L006 | "Use my location" button updates location on demand | P1 |

### 11.6 Performance

| Criteria | Description | Priority |
|----------|-------------|----------|
| AC-P001 | Initial search results load in under 1 second | P0 |
| AC-P002 | Subsequent filter changes update in under 500ms | P1 |
| AC-P003 | Skeleton loaders display during data fetching | P1 |
| AC-P004 | Search input is debounced to prevent excessive API calls | P1 |
| AC-P005 | In-flight requests are cancelled when filters change | P1 |
| AC-P006 | Results are cached in Redis for 1 minute | P2 |

### 11.7 Mobile Experience

| Criteria | Description | Priority |
|----------|-------------|----------|
| AC-MB001 | Search bar is prominently displayed on mobile | P0 |
| AC-MB002 | Filter panel opens as full-screen drawer on mobile | P1 |
| AC-MB003 | Results list is scrollable with pull-to-refresh | P1 |
| AC-MB004 | Map view is available and touch-friendly | P1 |
| AC-MB005 | Provider cards are tap-friendly (min 44px touch targets) | P1 |
| AC-MB006 | Infinite scroll works smoothly on mobile | P2 |

---

## Appendix A: SQL Migration Scripts

```sql
-- Migration: 001_create_search_tables.sql

BEGIN;

-- Enable extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Categories table
CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    parent_id UUID REFERENCES categories(id),
    icon VARCHAR(50),
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Provider categories junction
CREATE TABLE IF NOT EXISTS provider_categories (
    provider_id UUID REFERENCES providers(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
    is_primary BOOLEAN DEFAULT false,
    PRIMARY KEY (provider_id, category_id)
);

-- Search logs for analytics
CREATE TABLE IF NOT EXISTS search_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query TEXT,
    normalized_query TEXT,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    radius_miles INTEGER,
    category_slug VARCHAR(100),
    result_count INTEGER,
    response_time_ms INTEGER,
    user_id UUID,
    session_id VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_categories_parent ON categories(parent_id);
CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
CREATE INDEX IF NOT EXISTS idx_search_logs_query ON search_logs(normalized_query);
CREATE INDEX IF NOT EXISTS idx_search_logs_created ON search_logs(created_at);

COMMIT;
```

---

## Appendix B: Environment Variables

```bash
# Database
DATABASE_URL=postgresql://user:pass@host:5432/whereto?sslmode=require
REDIS_URL=redis://localhost:6379

# Geolocation
MAPBOX_ACCESS_TOKEN=pk.xxx
GEOIP_DATABASE_PATH=/data/GeoLite2-City.mmdb

# Search Configuration
SEARCH_DEFAULT_RADIUS_MILES=10
SEARCH_MAX_RADIUS_MILES=50
SEARCH_RESULTS_PER_PAGE=20
SEARCH_MAX_RESULTS_PER_PAGE=50
SEARCH_CACHE_TTL_SECONDS=60

# Feature Flags
FEATURE_PROMOTED_LISTINGS=true
FEATURE_AVAILABILITY_FILTER=true
```

---

## Appendix C: API Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| INVALID_COORDINATES | 400 | Latitude/longitude out of range |
| MISSING_LOCATION | 400 | Location coordinates required |
| INVALID_RADIUS | 400 | Radius must be between 1-50 miles |
| INVALID_RATING | 400 | Rating must be between 1-5 |
| INVALID_DATE | 400 | Date must be in YYYY-MM-DD format |
| CATEGORY_NOT_FOUND | 404 | Category slug does not exist |
| GEOCODING_FAILED | 502 | External geocoding service failed |
| SEARCH_TIMEOUT | 504 | Search query exceeded timeout |

---

*Document Version: 1.0*
*Last Updated: February 4, 2026*
*Author: Whereto Engineering Team*
