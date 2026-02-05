# Whereto - Project Setup Technical Specification

> Implementation-ready technical specification for setting up the Whereto multi-service booking platform.

**Version:** 1.0.0
**Date:** February 4, 2026
**Status:** Ready for Implementation

---

## Table of Contents

1. [Project Structure](#1-project-structure)
2. [Tech Stack Details](#2-tech-stack-details)
3. [Environment Setup](#3-environment-setup)
4. [Code Conventions](#4-code-conventions)
5. [Database Setup](#5-database-setup)
6. [API Conventions](#6-api-conventions)
7. [Authentication Architecture](#7-authentication-architecture)
8. [Development Workflow](#8-development-workflow)
9. [Testing Strategy](#9-testing-strategy)
10. [Deployment Pipeline](#10-deployment-pipeline)

---

## 1. Project Structure

### 1.1 Monorepo Overview

We use a **Turborepo** monorepo structure to manage both frontend and backend in a single repository with shared configurations.

```
whereto/
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                    # Main CI pipeline
│   │   ├── deploy-staging.yml        # Staging deployment
│   │   ├── deploy-production.yml     # Production deployment
│   │   └── pr-checks.yml             # PR validation checks
│   ├── CODEOWNERS
│   └── pull_request_template.md
│
├── apps/
│   ├── web/                          # React PWA Frontend
│   │   ├── public/
│   │   │   ├── manifest.json
│   │   │   ├── sw.js
│   │   │   ├── icons/
│   │   │   └── favicon.ico
│   │   ├── src/
│   │   │   ├── app/                  # App-level setup
│   │   │   │   ├── App.tsx
│   │   │   │   ├── Router.tsx
│   │   │   │   └── Providers.tsx
│   │   │   ├── components/           # Reusable UI components
│   │   │   │   ├── ui/               # Primitives (Button, Input, etc.)
│   │   │   │   ├── layout/           # Layout components
│   │   │   │   └── common/           # Shared components
│   │   │   ├── features/             # Feature-based modules
│   │   │   │   ├── auth/
│   │   │   │   │   ├── components/
│   │   │   │   │   ├── hooks/
│   │   │   │   │   ├── api/
│   │   │   │   │   └── types.ts
│   │   │   │   ├── booking/
│   │   │   │   ├── search/
│   │   │   │   ├── provider/
│   │   │   │   ├── customer/
│   │   │   │   └── payment/
│   │   │   ├── hooks/                # Global custom hooks
│   │   │   ├── lib/                  # Utility libraries
│   │   │   │   ├── api-client.ts
│   │   │   │   ├── storage.ts
│   │   │   │   └── utils.ts
│   │   │   ├── stores/               # Zustand stores
│   │   │   │   ├── auth.store.ts
│   │   │   │   ├── booking.store.ts
│   │   │   │   └── ui.store.ts
│   │   │   ├── styles/
│   │   │   │   └── globals.css
│   │   │   ├── types/                # Global TypeScript types
│   │   │   └── main.tsx
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   ├── tailwind.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   └── api/                          # NestJS Backend
│       ├── src/
│       │   ├── main.ts
│       │   ├── app.module.ts
│       │   ├── common/               # Shared utilities
│       │   │   ├── decorators/
│       │   │   ├── filters/
│       │   │   │   └── http-exception.filter.ts
│       │   │   ├── guards/
│       │   │   │   └── jwt-auth.guard.ts
│       │   │   ├── interceptors/
│       │   │   │   └── transform.interceptor.ts
│       │   │   ├── pipes/
│       │   │   │   └── validation.pipe.ts
│       │   │   └── dto/
│       │   │       └── pagination.dto.ts
│       │   ├── config/               # Configuration
│       │   │   ├── configuration.ts
│       │   │   ├── database.config.ts
│       │   │   └── jwt.config.ts
│       │   ├── modules/              # Feature modules
│       │   │   ├── auth/
│       │   │   │   ├── auth.module.ts
│       │   │   │   ├── auth.controller.ts
│       │   │   │   ├── auth.service.ts
│       │   │   │   ├── dto/
│       │   │   │   ├── strategies/
│       │   │   │   │   ├── jwt.strategy.ts
│       │   │   │   │   └── local.strategy.ts
│       │   │   │   └── guards/
│       │   │   ├── users/
│       │   │   │   ├── users.module.ts
│       │   │   │   ├── users.controller.ts
│       │   │   │   ├── users.service.ts
│       │   │   │   ├── dto/
│       │   │   │   └── entities/
│       │   │   ├── providers/
│       │   │   ├── services/         # Service listings
│       │   │   ├── bookings/
│       │   │   ├── availability/
│       │   │   ├── payments/
│       │   │   ├── reviews/
│       │   │   └── notifications/
│       │   └── prisma/
│       │       └── prisma.service.ts
│       ├── prisma/
│       │   ├── schema.prisma
│       │   ├── migrations/
│       │   └── seed.ts
│       ├── test/
│       │   ├── app.e2e-spec.ts
│       │   └── jest-e2e.json
│       ├── nest-cli.json
│       ├── tsconfig.json
│       ├── tsconfig.build.json
│       └── package.json
│
├── packages/                         # Shared packages
│   ├── ui/                           # Shared UI component library
│   │   ├── src/
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── types/                        # Shared TypeScript types
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── user.types.ts
│   │   │   ├── booking.types.ts
│   │   │   ├── provider.types.ts
│   │   │   └── api.types.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── utils/                        # Shared utility functions
│   │   ├── src/
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── config/                       # Shared configurations
│       ├── eslint/
│       │   └── index.js
│       ├── typescript/
│       │   └── base.json
│       └── tailwind/
│           └── preset.js
│
├── docs/                             # Documentation
│   ├── api/                          # API documentation
│   ├── architecture/                 # Architecture decisions
│   └── guides/                       # Developer guides
│
├── scripts/                          # Development scripts
│   ├── setup.sh
│   ├── seed-db.ts
│   └── generate-types.ts
│
├── .env.example                      # Environment template
├── .gitignore
├── .prettierrc
├── .eslintrc.js
├── turbo.json                        # Turborepo configuration
├── pnpm-workspace.yaml               # pnpm workspace config
├── package.json                      # Root package.json
└── README.md
```

### 1.2 Root package.json

```json
{
  "name": "whereto",
  "version": "0.1.0",
  "private": true,
  "packageManager": "pnpm@8.15.4",
  "scripts": {
    "dev": "turbo dev",
    "build": "turbo build",
    "test": "turbo test",
    "test:e2e": "turbo test:e2e",
    "lint": "turbo lint",
    "lint:fix": "turbo lint:fix",
    "format": "prettier --write \"**/*.{ts,tsx,js,jsx,json,md}\"",
    "format:check": "prettier --check \"**/*.{ts,tsx,js,jsx,json,md}\"",
    "typecheck": "turbo typecheck",
    "clean": "turbo clean && rm -rf node_modules",
    "db:generate": "pnpm --filter api prisma generate",
    "db:migrate": "pnpm --filter api prisma migrate dev",
    "db:push": "pnpm --filter api prisma db push",
    "db:seed": "pnpm --filter api prisma db seed",
    "db:studio": "pnpm --filter api prisma studio",
    "prepare": "husky install"
  },
  "devDependencies": {
    "@commitlint/cli": "^19.0.0",
    "@commitlint/config-conventional": "^19.0.0",
    "husky": "^9.0.0",
    "lint-staged": "^15.2.0",
    "prettier": "^3.2.5",
    "turbo": "^2.0.0",
    "typescript": "^5.4.0"
  },
  "engines": {
    "node": ">=20.0.0",
    "pnpm": ">=8.0.0"
  }
}
```

### 1.3 turbo.json

```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalDependencies": [".env"],
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**", "!.next/cache/**"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    },
    "test": {
      "dependsOn": ["build"],
      "outputs": ["coverage/**"],
      "inputs": ["src/**/*.tsx", "src/**/*.ts", "test/**/*.ts"]
    },
    "test:e2e": {
      "dependsOn": ["build"],
      "outputs": []
    },
    "lint": {
      "outputs": []
    },
    "lint:fix": {
      "outputs": []
    },
    "typecheck": {
      "dependsOn": ["^build"],
      "outputs": []
    },
    "clean": {
      "cache": false
    }
  }
}
```

---

## 2. Tech Stack Details

### 2.1 Frontend Stack

| Package | Version | Purpose |
|---------|---------|---------|
| react | ^18.3.0 | UI library |
| react-dom | ^18.3.0 | React DOM renderer |
| react-router-dom | ^6.22.0 | Client-side routing |
| typescript | ^5.4.0 | Type safety |
| vite | ^5.1.0 | Build tool and dev server |
| @vitejs/plugin-react | ^4.2.0 | Vite React plugin |
| tailwindcss | ^3.4.0 | Utility-first CSS |
| @tanstack/react-query | ^5.24.0 | Server state management |
| zustand | ^4.5.0 | Client state management |
| zod | ^3.22.0 | Runtime validation |
| react-hook-form | ^7.51.0 | Form handling |
| @hookform/resolvers | ^3.3.0 | Form validation resolvers |
| date-fns | ^3.3.0 | Date utilities |
| lucide-react | ^0.344.0 | Icon library |
| clsx | ^2.1.0 | Conditional classnames |
| tailwind-merge | ^2.2.0 | Tailwind class merging |
| axios | ^1.6.0 | HTTP client |
| vite-plugin-pwa | ^0.19.0 | PWA support |

**Why these choices:**

- **React 18.3**: Latest stable with concurrent features, Suspense improvements
- **Vite 5**: Fastest dev server, native ESM, excellent HMR
- **Tailwind CSS 3.4**: JIT compiler, container queries, improved performance
- **TanStack Query 5**: Best-in-class server state, optimistic updates, infinite queries
- **Zustand 4**: Minimal boilerplate, TypeScript-first, no providers needed
- **React Hook Form 7**: Best performance for complex forms, minimal re-renders

### 2.2 Backend Stack

| Package | Version | Purpose |
|---------|---------|---------|
| @nestjs/core | ^10.3.0 | Framework core |
| @nestjs/common | ^10.3.0 | Common utilities |
| @nestjs/platform-express | ^10.3.0 | Express adapter |
| @nestjs/config | ^3.2.0 | Configuration management |
| @nestjs/jwt | ^10.2.0 | JWT utilities |
| @nestjs/passport | ^10.0.0 | Authentication |
| @nestjs/swagger | ^7.3.0 | API documentation |
| @nestjs/throttler | ^5.1.0 | Rate limiting |
| @nestjs/cache-manager | ^2.2.0 | Caching |
| @nestjs/schedule | ^4.0.0 | Task scheduling |
| @prisma/client | ^5.10.0 | Database ORM |
| prisma | ^5.10.0 | Prisma CLI |
| passport | ^0.7.0 | Authentication middleware |
| passport-jwt | ^4.0.1 | JWT strategy |
| passport-local | ^1.0.0 | Local strategy |
| bcrypt | ^5.1.1 | Password hashing |
| class-validator | ^0.14.1 | DTO validation |
| class-transformer | ^0.5.1 | Object transformation |
| stripe | ^14.18.0 | Payment processing |
| ioredis | ^5.3.2 | Redis client |
| bull | ^4.12.0 | Queue management |
| nodemailer | ^6.9.0 | Email sending |
| twilio | ^4.23.0 | SMS notifications |

**Why these choices:**

- **NestJS 10**: Enterprise-grade, modular architecture, excellent TypeScript support
- **Prisma 5**: Type-safe ORM, migrations, studio GUI, excellent DX
- **PostgreSQL**: ACID compliance, JSON support, full-text search, scalability
- **Redis**: Session storage, caching, real-time features, queue backend
- **Stripe**: Best-in-class payment API, Connect for marketplace, extensive docs

### 2.3 Infrastructure

| Service | Purpose | Environment |
|---------|---------|-------------|
| Vercel | Frontend hosting | Staging + Production |
| Railway | Backend hosting | Staging |
| Render | Backend hosting | Production |
| Neon | PostgreSQL database | All environments |
| Upstash | Redis cache | All environments |
| Cloudflare | CDN, DNS | Production |
| Resend | Transactional email | All environments |
| Twilio | SMS notifications | All environments |
| Stripe | Payments | All environments |

---

## 3. Environment Setup

### 3.1 Prerequisites

```bash
# Required software versions
Node.js >= 20.0.0 (LTS recommended: 20.11.0)
pnpm >= 8.15.0
Git >= 2.40.0
PostgreSQL >= 15.0 (for local development)
Redis >= 7.0 (for local development)

# Optional but recommended
Docker >= 24.0.0
Docker Compose >= 2.24.0
```

### 3.2 Local Development Setup

```bash
# 1. Clone the repository
git clone https://github.com/yourusername/whereto.git
cd whereto

# 2. Install pnpm if not installed
npm install -g pnpm@8.15.4

# 3. Install dependencies
pnpm install

# 4. Copy environment files
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env

# 5. Start local services (PostgreSQL + Redis)
docker-compose up -d postgres redis

# 6. Generate Prisma client
pnpm db:generate

# 7. Run database migrations
pnpm db:migrate

# 8. Seed the database (optional)
pnpm db:seed

# 9. Start development servers
pnpm dev
```

### 3.3 Environment Variables

#### Root `.env.example`

```bash
# ===================================
# WHERETO ENVIRONMENT CONFIGURATION
# ===================================
# Copy this file to .env and fill in your values
# NEVER commit .env files to version control

# Environment
NODE_ENV=development

# Database
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/whereto_dev?schema=public"

# Redis
REDIS_URL="redis://localhost:6379"
```

#### Frontend `apps/web/.env.example`

```bash
# ===================================
# FRONTEND ENVIRONMENT VARIABLES
# ===================================

# API Configuration
VITE_API_URL=http://localhost:3001
VITE_API_TIMEOUT=30000

# App Configuration
VITE_APP_NAME=Whereto
VITE_APP_URL=http://localhost:5173

# Feature Flags
VITE_ENABLE_PWA=true
VITE_ENABLE_ANALYTICS=false

# Third-Party Services (Public Keys Only)
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_xxxxx
VITE_GOOGLE_MAPS_API_KEY=xxxxx

# Sentry (Error Tracking)
VITE_SENTRY_DSN=

# Analytics
VITE_MIXPANEL_TOKEN=
```

#### Backend `apps/api/.env.example`

```bash
# ===================================
# BACKEND ENVIRONMENT VARIABLES
# ===================================

# App
NODE_ENV=development
PORT=3001
API_PREFIX=api/v1

# Database
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/whereto_dev?schema=public"

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# JWT Authentication
JWT_SECRET=your-super-secret-key-change-in-production
JWT_ACCESS_EXPIRATION=15m
JWT_REFRESH_SECRET=your-refresh-secret-key-change-in-production
JWT_REFRESH_EXPIRATION=7d

# Password Hashing
BCRYPT_ROUNDS=12

# Rate Limiting
THROTTLE_TTL=60
THROTTLE_LIMIT=100

# CORS
CORS_ORIGIN=http://localhost:5173

# Stripe
STRIPE_SECRET_KEY=sk_test_xxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxx
STRIPE_CONNECT_CLIENT_ID=ca_xxxxx

# Email (Resend)
RESEND_API_KEY=re_xxxxx
EMAIL_FROM=noreply@whereto.app

# SMS (Twilio)
TWILIO_ACCOUNT_SID=xxxxx
TWILIO_AUTH_TOKEN=xxxxx
TWILIO_PHONE_NUMBER=+1234567890

# Google Calendar API
GOOGLE_CLIENT_ID=xxxxx
GOOGLE_CLIENT_SECRET=xxxxx

# File Storage (S3 compatible)
S3_BUCKET=whereto-uploads
S3_REGION=us-east-1
S3_ACCESS_KEY_ID=xxxxx
S3_SECRET_ACCESS_KEY=xxxxx
S3_ENDPOINT=

# Sentry
SENTRY_DSN=

# Logging
LOG_LEVEL=debug
```

### 3.4 Docker Compose (Local Development)

```yaml
# docker-compose.yml
version: '3.8'

services:
  postgres:
    image: postgres:16-alpine
    container_name: whereto-postgres
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: whereto_dev
    ports:
      - '5432:5432'
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U postgres']
      interval: 5s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: whereto-redis
    ports:
      - '6379:6379'
    volumes:
      - redis_data:/data
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 5s
      timeout: 5s
      retries: 5

  # Optional: pgAdmin for database management
  pgadmin:
    image: dpage/pgadmin4:latest
    container_name: whereto-pgadmin
    environment:
      PGADMIN_DEFAULT_EMAIL: admin@whereto.local
      PGADMIN_DEFAULT_PASSWORD: admin
    ports:
      - '5050:80'
    depends_on:
      - postgres

volumes:
  postgres_data:
  redis_data:
```

---

## 4. Code Conventions

### 4.1 ESLint Configuration

#### Root `.eslintrc.js`

```javascript
module.exports = {
  root: true,
  env: {
    node: true,
    es2022: true,
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:@typescript-eslint/recommended-requiring-type-checking',
    'prettier',
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    project: ['./tsconfig.json', './apps/*/tsconfig.json', './packages/*/tsconfig.json'],
  },
  plugins: ['@typescript-eslint', 'import'],
  rules: {
    // TypeScript
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
    '@typescript-eslint/no-floating-promises': 'error',
    '@typescript-eslint/no-misused-promises': 'error',

    // Import ordering
    'import/order': [
      'error',
      {
        groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
        'newlines-between': 'always',
        alphabetize: { order: 'asc', caseInsensitive: true },
      },
    ],

    // General
    'no-console': ['warn', { allow: ['warn', 'error'] }],
    'prefer-const': 'error',
    'no-duplicate-imports': 'error',
  },
  ignorePatterns: ['node_modules', 'dist', 'build', '.turbo', 'coverage'],
};
```

#### Frontend-specific `.eslintrc.js` (`apps/web/.eslintrc.js`)

```javascript
module.exports = {
  extends: ['../../.eslintrc.js', 'plugin:react/recommended', 'plugin:react-hooks/recommended'],
  env: {
    browser: true,
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    'react/react-in-jsx-scope': 'off',
    'react/prop-types': 'off',
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
  },
};
```

#### Backend-specific `.eslintrc.js` (`apps/api/.eslintrc.js`)

```javascript
module.exports = {
  extends: ['../../.eslintrc.js'],
  env: {
    node: true,
    jest: true,
  },
  rules: {
    '@typescript-eslint/interface-name-prefix': 'off',
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
  },
};
```

### 4.2 Prettier Configuration

```json
// .prettierrc
{
  "semi": true,
  "singleQuote": true,
  "tabWidth": 2,
  "trailingComma": "es5",
  "printWidth": 100,
  "bracketSpacing": true,
  "arrowParens": "always",
  "endOfLine": "lf",
  "plugins": ["prettier-plugin-tailwindcss"]
}
```

### 4.3 Naming Conventions

#### Files and Directories

| Type | Convention | Example |
|------|------------|---------|
| Components | PascalCase | `BookingCard.tsx` |
| Hooks | camelCase with 'use' prefix | `useBooking.ts` |
| Utilities | camelCase | `formatDate.ts` |
| Types | camelCase with '.types' suffix | `booking.types.ts` |
| Constants | camelCase with '.constants' suffix | `api.constants.ts` |
| Stores | camelCase with '.store' suffix | `auth.store.ts` |
| API files | camelCase with '.api' suffix | `booking.api.ts` |
| Test files | Same name with '.test' or '.spec' suffix | `BookingCard.test.tsx` |
| NestJS modules | kebab-case directory | `booking-service/` |
| NestJS files | kebab-case with type suffix | `booking.controller.ts` |
| DTOs | kebab-case with '.dto' suffix | `create-booking.dto.ts` |
| Entities | kebab-case with '.entity' suffix | `booking.entity.ts` |

#### Code Naming

| Type | Convention | Example |
|------|------------|---------|
| Variables | camelCase | `bookingCount` |
| Constants | SCREAMING_SNAKE_CASE | `MAX_BOOKING_DAYS` |
| Functions | camelCase (verb prefix) | `getBookingById()` |
| Classes | PascalCase | `BookingService` |
| Interfaces | PascalCase (no 'I' prefix) | `Booking`, `User` |
| Type aliases | PascalCase | `BookingStatus` |
| Enums | PascalCase | `BookingStatus.CONFIRMED` |
| React components | PascalCase | `BookingCard` |
| Custom hooks | camelCase with 'use' prefix | `useBooking` |
| Event handlers | camelCase with 'handle' prefix | `handleSubmit` |
| Boolean vars | camelCase with is/has/can prefix | `isLoading`, `hasError` |

### 4.4 TypeScript Conventions

```typescript
// Use type imports
import type { User } from '@whereto/types';

// Define explicit return types for exported functions
export function calculateTotal(items: BookingItem[]): number {
  return items.reduce((sum, item) => sum + item.price, 0);
}

// Use readonly for immutable data
interface BookingConfig {
  readonly maxDaysAhead: number;
  readonly minNoticeHours: number;
}

// Use discriminated unions for state
type BookingState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: Booking }
  | { status: 'error'; error: Error };

// Use Zod for runtime validation
const bookingSchema = z.object({
  serviceId: z.string().uuid(),
  providerId: z.string().uuid(),
  startTime: z.string().datetime(),
  notes: z.string().max(500).optional(),
});

type CreateBookingInput = z.infer<typeof bookingSchema>;
```

### 4.5 React Component Structure

```tsx
// BookingCard.tsx

// 1. Imports (grouped and ordered)
import { useState, useCallback } from 'react';
import { format } from 'date-fns';
import { Calendar, Clock } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useBooking } from '@/features/booking/hooks/useBooking';

import type { Booking } from '@whereto/types';

// 2. Types/Interfaces
interface BookingCardProps {
  booking: Booking;
  onCancel?: (id: string) => void;
  className?: string;
}

// 3. Component
export function BookingCard({ booking, onCancel, className }: BookingCardProps) {
  // 3a. Hooks (state, context, custom hooks)
  const [isExpanded, setIsExpanded] = useState(false);
  const { cancelBooking, isLoading } = useBooking();

  // 3b. Derived values
  const formattedDate = format(new Date(booking.startTime), 'PPp');
  const canCancel = booking.status === 'confirmed' && !isLoading;

  // 3c. Callbacks
  const handleCancel = useCallback(async () => {
    await cancelBooking(booking.id);
    onCancel?.(booking.id);
  }, [booking.id, cancelBooking, onCancel]);

  const handleToggle = useCallback(() => {
    setIsExpanded((prev) => !prev);
  }, []);

  // 3d. Render
  return (
    <Card className={className}>
      <div className="flex items-center gap-4">
        <Calendar className="h-5 w-5 text-gray-500" />
        <span>{formattedDate}</span>
      </div>
      {canCancel && (
        <Button variant="destructive" onClick={handleCancel} disabled={isLoading}>
          Cancel Booking
        </Button>
      )}
    </Card>
  );
}
```

### 4.6 NestJS Service Structure

```typescript
// booking.service.ts

import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import type { Booking, BookingStatus } from '@prisma/client';

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateBookingDto): Promise<Booking> {
    // Validate availability
    const isAvailable = await this.checkAvailability(
      dto.providerId,
      dto.serviceId,
      dto.startTime
    );

    if (!isAvailable) {
      throw new BadRequestException('Time slot is not available');
    }

    return this.prisma.booking.create({
      data: {
        ...dto,
        customerId: userId,
        status: 'PENDING',
      },
      include: {
        service: true,
        provider: true,
      },
    });
  }

  async findOne(id: string): Promise<Booking> {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        service: true,
        provider: true,
        customer: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    return booking;
  }

  async update(id: string, dto: UpdateBookingDto): Promise<Booking> {
    await this.findOne(id); // Throws if not found

    return this.prisma.booking.update({
      where: { id },
      data: dto,
    });
  }

  async cancel(id: string, userId: string): Promise<Booking> {
    const booking = await this.findOne(id);

    if (booking.customerId !== userId) {
      throw new BadRequestException('You can only cancel your own bookings');
    }

    return this.prisma.booking.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
  }

  private async checkAvailability(
    providerId: string,
    serviceId: string,
    startTime: Date
  ): Promise<boolean> {
    // Implementation...
    return true;
  }
}
```

---

## 5. Database Setup

### 5.1 Prisma Schema

```prisma
// prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ============================================
// ENUMS
// ============================================

enum UserRole {
  CUSTOMER
  PROVIDER
  ADMIN
}

enum BookingStatus {
  PENDING
  CONFIRMED
  IN_PROGRESS
  COMPLETED
  CANCELLED
  NO_SHOW
}

enum PaymentStatus {
  PENDING
  AUTHORIZED
  CAPTURED
  FAILED
  REFUNDED
  PARTIALLY_REFUNDED
}

enum ProviderStatus {
  PENDING_APPROVAL
  ACTIVE
  SUSPENDED
  INACTIVE
}

enum ServiceCategory {
  HAIR
  NAILS
  SKIN
  MASSAGE
  MAKEUP
  OTHER
}

enum DayOfWeek {
  MONDAY
  TUESDAY
  WEDNESDAY
  THURSDAY
  FRIDAY
  SATURDAY
  SUNDAY
}

// ============================================
// USER & AUTHENTICATION
// ============================================

model User {
  id            String    @id @default(cuid())
  email         String    @unique
  passwordHash  String    @map("password_hash")
  firstName     String    @map("first_name")
  lastName      String    @map("last_name")
  phone         String?
  avatarUrl     String?   @map("avatar_url")
  role          UserRole  @default(CUSTOMER)
  emailVerified Boolean   @default(false) @map("email_verified")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  deletedAt     DateTime? @map("deleted_at")

  // Relations
  provider       Provider?
  bookings       Booking[]        @relation("CustomerBookings")
  reviews        Review[]
  notifications  Notification[]
  refreshTokens  RefreshToken[]
  favorites      Favorite[]

  @@index([email])
  @@index([role])
  @@map("users")
}

model RefreshToken {
  id        String   @id @default(cuid())
  token     String   @unique
  userId    String   @map("user_id")
  expiresAt DateTime @map("expires_at")
  createdAt DateTime @default(now()) @map("created_at")
  revokedAt DateTime? @map("revoked_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([token])
  @@map("refresh_tokens")
}

// ============================================
// PROVIDER & SERVICES
// ============================================

model Provider {
  id             String         @id @default(cuid())
  userId         String         @unique @map("user_id")
  businessName   String         @map("business_name")
  description    String?
  status         ProviderStatus @default(PENDING_APPROVAL)
  stripeAccountId String?       @map("stripe_account_id")
  stripeOnboarded Boolean       @default(false) @map("stripe_onboarded")
  rating         Float          @default(0)
  reviewCount    Int            @default(0) @map("review_count")
  createdAt      DateTime       @default(now()) @map("created_at")
  updatedAt      DateTime       @updatedAt @map("updated_at")

  // Relations
  user           User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  services       Service[]
  availability   Availability[]
  bookings       Booking[]        @relation("ProviderBookings")
  reviews        Review[]
  locations      ProviderLocation[]
  blockedTimes   BlockedTime[]
  favoritedBy    Favorite[]

  @@index([status])
  @@index([rating])
  @@map("providers")
}

model ProviderLocation {
  id          String   @id @default(cuid())
  providerId  String   @map("provider_id")
  name        String
  address     String
  city        String
  state       String
  zipCode     String   @map("zip_code")
  country     String   @default("US")
  latitude    Float?
  longitude   Float?
  isPrimary   Boolean  @default(false) @map("is_primary")
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")

  provider Provider  @relation(fields: [providerId], references: [id], onDelete: Cascade)
  bookings Booking[]

  @@index([providerId])
  @@index([city, state])
  @@map("provider_locations")
}

model Service {
  id           String          @id @default(cuid())
  providerId   String          @map("provider_id")
  name         String
  description  String?
  category     ServiceCategory
  duration     Int             // Duration in minutes
  price        Decimal         @db.Decimal(10, 2)
  currency     String          @default("USD")
  isActive     Boolean         @default(true) @map("is_active")
  createdAt    DateTime        @default(now()) @map("created_at")
  updatedAt    DateTime        @updatedAt @map("updated_at")

  provider Provider  @relation(fields: [providerId], references: [id], onDelete: Cascade)
  bookings Booking[]

  @@index([providerId])
  @@index([category])
  @@index([isActive])
  @@map("services")
}

// ============================================
// AVAILABILITY & SCHEDULING
// ============================================

model Availability {
  id         String    @id @default(cuid())
  providerId String    @map("provider_id")
  dayOfWeek  DayOfWeek @map("day_of_week")
  startTime  String    @map("start_time") // HH:mm format
  endTime    String    @map("end_time")   // HH:mm format
  isActive   Boolean   @default(true) @map("is_active")
  createdAt  DateTime  @default(now()) @map("created_at")
  updatedAt  DateTime  @updatedAt @map("updated_at")

  provider Provider @relation(fields: [providerId], references: [id], onDelete: Cascade)

  @@unique([providerId, dayOfWeek, startTime])
  @@index([providerId, dayOfWeek])
  @@map("availability")
}

model BlockedTime {
  id         String   @id @default(cuid())
  providerId String   @map("provider_id")
  startTime  DateTime @map("start_time")
  endTime    DateTime @map("end_time")
  reason     String?
  createdAt  DateTime @default(now()) @map("created_at")

  provider Provider @relation(fields: [providerId], references: [id], onDelete: Cascade)

  @@index([providerId, startTime, endTime])
  @@map("blocked_times")
}

// ============================================
// BOOKINGS
// ============================================

model Booking {
  id          String        @id @default(cuid())
  customerId  String        @map("customer_id")
  providerId  String        @map("provider_id")
  serviceId   String        @map("service_id")
  locationId  String?       @map("location_id")
  startTime   DateTime      @map("start_time")
  endTime     DateTime      @map("end_time")
  status      BookingStatus @default(PENDING)
  totalAmount Decimal       @db.Decimal(10, 2) @map("total_amount")
  currency    String        @default("USD")
  notes       String?
  cancelledAt DateTime?     @map("cancelled_at")
  cancelReason String?      @map("cancel_reason")
  createdAt   DateTime      @default(now()) @map("created_at")
  updatedAt   DateTime      @updatedAt @map("updated_at")

  // Relations
  customer   User              @relation("CustomerBookings", fields: [customerId], references: [id])
  provider   Provider          @relation("ProviderBookings", fields: [providerId], references: [id])
  service    Service           @relation(fields: [serviceId], references: [id])
  location   ProviderLocation? @relation(fields: [locationId], references: [id])
  payment    Payment?
  review     Review?
  reminders  BookingReminder[]

  @@index([customerId])
  @@index([providerId])
  @@index([status])
  @@index([startTime])
  @@map("bookings")
}

model BookingReminder {
  id        String   @id @default(cuid())
  bookingId String   @map("booking_id")
  type      String   // "24h", "2h", "review"
  sentAt    DateTime @map("sent_at")
  channel   String   // "email", "sms", "push"

  booking Booking @relation(fields: [bookingId], references: [id], onDelete: Cascade)

  @@index([bookingId])
  @@map("booking_reminders")
}

// ============================================
// PAYMENTS
// ============================================

model Payment {
  id                  String        @id @default(cuid())
  bookingId           String        @unique @map("booking_id")
  stripePaymentIntentId String?     @unique @map("stripe_payment_intent_id")
  amount              Decimal       @db.Decimal(10, 2)
  platformFee         Decimal       @db.Decimal(10, 2) @map("platform_fee")
  providerAmount      Decimal       @db.Decimal(10, 2) @map("provider_amount")
  currency            String        @default("USD")
  status              PaymentStatus @default(PENDING)
  refundedAmount      Decimal?      @db.Decimal(10, 2) @map("refunded_amount")
  metadata            Json?
  createdAt           DateTime      @default(now()) @map("created_at")
  updatedAt           DateTime      @updatedAt @map("updated_at")

  booking Booking @relation(fields: [bookingId], references: [id])

  @@index([status])
  @@map("payments")
}

// ============================================
// REVIEWS
// ============================================

model Review {
  id         String   @id @default(cuid())
  bookingId  String   @unique @map("booking_id")
  customerId String   @map("customer_id")
  providerId String   @map("provider_id")
  rating     Int      // 1-5
  comment    String?
  response   String?  // Provider's response
  respondedAt DateTime? @map("responded_at")
  isPublic   Boolean  @default(true) @map("is_public")
  createdAt  DateTime @default(now()) @map("created_at")
  updatedAt  DateTime @updatedAt @map("updated_at")

  booking  Booking  @relation(fields: [bookingId], references: [id])
  customer User     @relation(fields: [customerId], references: [id])
  provider Provider @relation(fields: [providerId], references: [id])

  @@index([providerId])
  @@index([customerId])
  @@index([rating])
  @@map("reviews")
}

// ============================================
// NOTIFICATIONS
// ============================================

model Notification {
  id        String   @id @default(cuid())
  userId    String   @map("user_id")
  type      String
  title     String
  body      String
  data      Json?
  readAt    DateTime? @map("read_at")
  createdAt DateTime @default(now()) @map("created_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, readAt])
  @@map("notifications")
}

// ============================================
// FAVORITES
// ============================================

model Favorite {
  id         String   @id @default(cuid())
  userId     String   @map("user_id")
  providerId String   @map("provider_id")
  createdAt  DateTime @default(now()) @map("created_at")

  user     User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  provider Provider @relation(fields: [providerId], references: [id], onDelete: Cascade)

  @@unique([userId, providerId])
  @@map("favorites")
}
```

### 5.2 Initial Migration

```bash
# Generate initial migration
pnpm db:migrate --name init

# This creates:
# prisma/migrations/
#   └── 20260204000000_init/
#       └── migration.sql
```

### 5.3 Database Seed Script

```typescript
// prisma/seed.ts

import { PrismaClient, UserRole, ServiceCategory, DayOfWeek } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Create admin user
  const adminPassword = await bcrypt.hash('admin123', 12);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@whereto.app' },
    update: {},
    create: {
      email: 'admin@whereto.app',
      passwordHash: adminPassword,
      firstName: 'Admin',
      lastName: 'User',
      role: UserRole.ADMIN,
      emailVerified: true,
    },
  });
  console.log('Created admin user:', admin.email);

  // Create test customer
  const customerPassword = await bcrypt.hash('customer123', 12);
  const customer = await prisma.user.upsert({
    where: { email: 'customer@test.com' },
    update: {},
    create: {
      email: 'customer@test.com',
      passwordHash: customerPassword,
      firstName: 'Test',
      lastName: 'Customer',
      role: UserRole.CUSTOMER,
      emailVerified: true,
    },
  });
  console.log('Created customer user:', customer.email);

  // Create test provider user
  const providerPassword = await bcrypt.hash('provider123', 12);
  const providerUser = await prisma.user.upsert({
    where: { email: 'provider@test.com' },
    update: {},
    create: {
      email: 'provider@test.com',
      passwordHash: providerPassword,
      firstName: 'Test',
      lastName: 'Provider',
      role: UserRole.PROVIDER,
      emailVerified: true,
    },
  });

  // Create provider profile
  const provider = await prisma.provider.upsert({
    where: { userId: providerUser.id },
    update: {},
    create: {
      userId: providerUser.id,
      businessName: 'Test Salon',
      description: 'A beautiful test salon for development',
      status: 'ACTIVE',
      rating: 4.5,
      reviewCount: 10,
    },
  });
  console.log('Created provider:', provider.businessName);

  // Create provider location
  const location = await prisma.providerLocation.create({
    data: {
      providerId: provider.id,
      name: 'Main Location',
      address: '123 Test Street',
      city: 'San Francisco',
      state: 'CA',
      zipCode: '94102',
      latitude: 37.7749,
      longitude: -122.4194,
      isPrimary: true,
    },
  });

  // Create services
  const services = await Promise.all([
    prisma.service.create({
      data: {
        providerId: provider.id,
        name: 'Haircut',
        description: 'Professional haircut service',
        category: ServiceCategory.HAIR,
        duration: 30,
        price: 35.0,
      },
    }),
    prisma.service.create({
      data: {
        providerId: provider.id,
        name: 'Hair Color',
        description: 'Full hair coloring service',
        category: ServiceCategory.HAIR,
        duration: 90,
        price: 120.0,
      },
    }),
    prisma.service.create({
      data: {
        providerId: provider.id,
        name: 'Manicure',
        description: 'Classic manicure',
        category: ServiceCategory.NAILS,
        duration: 45,
        price: 30.0,
      },
    }),
  ]);
  console.log('Created services:', services.length);

  // Create availability (Mon-Fri 9AM-5PM)
  const weekdays = [
    DayOfWeek.MONDAY,
    DayOfWeek.TUESDAY,
    DayOfWeek.WEDNESDAY,
    DayOfWeek.THURSDAY,
    DayOfWeek.FRIDAY,
  ];

  for (const day of weekdays) {
    await prisma.availability.create({
      data: {
        providerId: provider.id,
        dayOfWeek: day,
        startTime: '09:00',
        endTime: '17:00',
      },
    });
  }
  console.log('Created availability for weekdays');

  console.log('Seeding completed!');
}

main()
  .catch((e) => {
    console.error('Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

---

## 6. API Conventions

### 6.1 REST Endpoint Naming

| HTTP Method | Path Pattern | Purpose | Example |
|-------------|--------------|---------|---------|
| GET | `/resources` | List all | `GET /api/v1/bookings` |
| GET | `/resources/:id` | Get single | `GET /api/v1/bookings/abc123` |
| POST | `/resources` | Create new | `POST /api/v1/bookings` |
| PATCH | `/resources/:id` | Partial update | `PATCH /api/v1/bookings/abc123` |
| PUT | `/resources/:id` | Full replace | `PUT /api/v1/bookings/abc123` |
| DELETE | `/resources/:id` | Delete | `DELETE /api/v1/bookings/abc123` |
| POST | `/resources/:id/action` | Custom action | `POST /api/v1/bookings/abc123/cancel` |

### 6.2 Standard Response Format

#### Success Response

```typescript
// Single resource
{
  "success": true,
  "data": {
    "id": "abc123",
    "status": "confirmed",
    // ... resource fields
  },
  "meta": {
    "timestamp": "2026-02-04T12:00:00Z"
  }
}

// Collection with pagination
{
  "success": true,
  "data": [
    { "id": "abc123", ... },
    { "id": "def456", ... }
  ],
  "meta": {
    "timestamp": "2026-02-04T12:00:00Z",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 150,
      "totalPages": 8,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  }
}
```

#### Error Response

```typescript
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      {
        "field": "email",
        "message": "Invalid email format"
      },
      {
        "field": "startTime",
        "message": "Start time must be in the future"
      }
    ]
  },
  "meta": {
    "timestamp": "2026-02-04T12:00:00Z",
    "requestId": "req_abc123"
  }
}
```

### 6.3 Error Codes

| HTTP Status | Error Code | Description |
|-------------|------------|-------------|
| 400 | `BAD_REQUEST` | Malformed request |
| 400 | `VALIDATION_ERROR` | Input validation failed |
| 401 | `UNAUTHORIZED` | Authentication required |
| 401 | `INVALID_TOKEN` | Token expired or invalid |
| 403 | `FORBIDDEN` | Insufficient permissions |
| 404 | `NOT_FOUND` | Resource not found |
| 409 | `CONFLICT` | Resource conflict (e.g., duplicate) |
| 422 | `UNPROCESSABLE_ENTITY` | Business rule violation |
| 429 | `RATE_LIMIT_EXCEEDED` | Too many requests |
| 500 | `INTERNAL_ERROR` | Server error |
| 503 | `SERVICE_UNAVAILABLE` | Service temporarily unavailable |

### 6.4 Response Interceptor Implementation

```typescript
// src/common/interceptors/transform.interceptor.ts

import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta: {
    timestamp: string;
    pagination?: PaginationMeta;
  };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler): Observable<ApiResponse<T>> {
    return next.handle().pipe(
      map((data) => {
        // Handle paginated responses
        if (data?.items && data?.meta) {
          return {
            success: true,
            data: data.items,
            meta: {
              timestamp: new Date().toISOString(),
              pagination: data.meta,
            },
          };
        }

        return {
          success: true,
          data,
          meta: {
            timestamp: new Date().toISOString(),
          },
        };
      })
    );
  }
}
```

### 6.5 Exception Filter Implementation

```typescript
// src/common/filters/http-exception.filter.ts

import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: {
    timestamp: string;
    requestId: string;
    path: string;
  };
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId = uuidv4();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'object') {
        const resp = exceptionResponse as Record<string, unknown>;
        code = (resp.code as string) || this.getCodeFromStatus(status);
        message = (resp.message as string) || exception.message;
        details = resp.details || resp.errors;
      } else {
        message = exceptionResponse;
        code = this.getCodeFromStatus(status);
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      this.logger.error(`Unhandled error: ${exception.message}`, exception.stack);
    }

    const errorResponse: ErrorResponse = {
      success: false,
      error: {
        code,
        message,
        ...(details && { details }),
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId,
        path: request.url,
      },
    };

    response.status(status).json(errorResponse);
  }

  private getCodeFromStatus(status: number): string {
    const codeMap: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'RATE_LIMIT_EXCEEDED',
      500: 'INTERNAL_ERROR',
    };
    return codeMap[status] || 'UNKNOWN_ERROR';
  }
}
```

### 6.6 Pagination DTO

```typescript
// src/common/dto/pagination.dto.ts

import { IsOptional, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class PaginatedResponseDto<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };

  constructor(items: T[], total: number, page: number, limit: number) {
    const totalPages = Math.ceil(total / limit);
    this.items = items;
    this.meta = {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    };
  }
}
```

---

## 7. Authentication Architecture

### 7.1 JWT Strategy Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                     AUTHENTICATION FLOW                              │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  LOGIN                                                               │
│  ──────                                                              │
│  1. User submits email + password                                    │
│  2. Server validates credentials                                     │
│  3. Server generates:                                                │
│     - Access Token (15 min expiry, stored in memory)                │
│     - Refresh Token (7 days expiry, stored in httpOnly cookie)      │
│  4. Access token returned in response body                           │
│  5. Refresh token set as httpOnly cookie                             │
│                                                                      │
│  API REQUESTS                                                        │
│  ────────────                                                        │
│  1. Client sends: Authorization: Bearer <access_token>              │
│  2. Server validates JWT signature and expiry                        │
│  3. Server extracts user from token payload                          │
│  4. Request proceeds if valid                                        │
│                                                                      │
│  TOKEN REFRESH                                                       │
│  ─────────────                                                       │
│  1. Access token expires (401 response)                              │
│  2. Client calls /auth/refresh with refresh cookie                   │
│  3. Server validates refresh token in database                       │
│  4. Server issues new access token                                   │
│  5. Server rotates refresh token (one-time use)                      │
│                                                                      │
│  LOGOUT                                                              │
│  ──────                                                              │
│  1. Client calls /auth/logout                                        │
│  2. Server revokes refresh token in database                         │
│  3. Server clears refresh cookie                                     │
│  4. Client clears access token from memory                           │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

### 7.2 Token Configuration

```typescript
// Access Token
{
  secret: process.env.JWT_SECRET,
  expiresIn: '15m',
  algorithm: 'HS256'
}

// Payload structure
{
  sub: 'user_id',        // User ID
  email: 'user@email.com',
  role: 'CUSTOMER',       // UserRole enum
  iat: 1709561234,        // Issued at
  exp: 1709562134         // Expires at
}

// Refresh Token
{
  secret: process.env.JWT_REFRESH_SECRET,
  expiresIn: '7d'
}
```

### 7.3 Auth Module Implementation

```typescript
// src/modules/auth/auth.module.ts

import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    UsersModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>('JWT_ACCESS_EXPIRATION', '15m'),
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, LocalStrategy],
  exports: [AuthService],
})
export class AuthModule {}
```

### 7.4 JWT Strategy

```typescript
// src/modules/auth/strategies/jwt.strategy.ts

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { UsersService } from '../../users/users.service';

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.usersService.findById(payload.sub);

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('User not found or deactivated');
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
    };
  }
}
```

### 7.5 Auth Service

```typescript
// src/modules/auth/auth.service.ts

import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';

import { PrismaService } from '@/prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService
  ) {}

  async register(dto: RegisterDto) {
    const existingUser = await this.usersService.findByEmail(dto.email);
    if (existingUser) {
      throw new BadRequestException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(
      dto.password,
      this.configService.get<number>('BCRYPT_ROUNDS', 12)
    );

    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: dto.role || 'CUSTOMER',
      },
    });

    // TODO: Send verification email

    return this.generateTokens(user);
  }

  async login(dto: LoginDto) {
    const user = await this.validateUser(dto.email, dto.password);
    return this.generateTokens(user);
  }

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findByEmail(email.toLowerCase());

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.deletedAt) {
      throw new UnauthorizedException('Account has been deactivated');
    }

    return user;
  }

  async refreshTokens(refreshToken: string) {
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: true },
    });

    if (!storedToken || storedToken.revokedAt || storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Revoke old token (one-time use)
    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });

    return this.generateTokens(storedToken.user);
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: {
          userId,
          token: refreshToken,
        },
        data: { revokedAt: new Date() },
      });
    } else {
      // Revoke all refresh tokens for user
      await this.prisma.refreshToken.updateMany({
        where: { userId },
        data: { revokedAt: new Date() },
      });
    }
  }

  private async generateTokens(user: { id: string; email: string; role: string }) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = this.jwtService.sign(payload);

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRATION', '7d'),
    });

    // Store refresh token in database
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: {
        token: refreshToken,
        userId: user.id,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    };
  }
}
```

### 7.6 Auth Controller

```typescript
// src/modules/auth/auth.controller.ts

import {
  Controller,
  Post,
  Body,
  Res,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiResponse({ status: 201, description: 'User registered successfully' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response
  ) {
    const result = await this.authService.register(dto);
    this.setRefreshTokenCookie(res, result.refreshToken);

    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response
  ) {
    const result = await this.authService.login(dto);
    this.setRefreshTokenCookie(res, result.refreshToken);

    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token not found');
    }

    const result = await this.authService.refreshTokens(refreshToken);
    this.setRefreshTokenCookie(res, result.refreshToken);

    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Logout and invalidate tokens' })
  async logout(
    @CurrentUser() user: { id: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const refreshToken = req.cookies?.refreshToken;
    await this.authService.logout(user.id, refreshToken);

    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });

    return { message: 'Logged out successfully' };
  }

  private setRefreshTokenCookie(res: Response, token: string) {
    res.cookie('refreshToken', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });
  }
}
```

### 7.7 Frontend Auth Store

```typescript
// apps/web/src/stores/auth.store.ts

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

import { apiClient } from '@/lib/api-client';

interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'CUSTOMER' | 'PROVIDER' | 'ADMIN';
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  refreshToken: () => Promise<boolean>;
  setAccessToken: (token: string) => void;
  clearAuth: () => void;
}

interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role?: 'CUSTOMER' | 'PROVIDER';
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,

      login: async (email: string, password: string) => {
        set({ isLoading: true });
        try {
          const response = await apiClient.post('/auth/login', { email, password });
          const { accessToken, user } = response.data.data;

          set({
            user,
            accessToken,
            isAuthenticated: true,
            isLoading: false,
          });
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      register: async (data: RegisterData) => {
        set({ isLoading: true });
        try {
          const response = await apiClient.post('/auth/register', data);
          const { accessToken, user } = response.data.data;

          set({
            user,
            accessToken,
            isAuthenticated: true,
            isLoading: false,
          });
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      logout: async () => {
        try {
          await apiClient.post('/auth/logout');
        } finally {
          get().clearAuth();
        }
      },

      refreshToken: async () => {
        try {
          const response = await apiClient.post('/auth/refresh');
          const { accessToken, user } = response.data.data;

          set({ accessToken, user, isAuthenticated: true });
          return true;
        } catch {
          get().clearAuth();
          return false;
        }
      },

      setAccessToken: (token: string) => {
        set({ accessToken: token });
      },

      clearAuth: () => {
        set({
          user: null,
          accessToken: null,
          isAuthenticated: false,
        });
      },
    }),
    {
      name: 'whereto-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        // Only persist user info, not the token (security)
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
```

---

## 8. Development Workflow

### 8.1 Git Branch Naming

| Type | Pattern | Example |
|------|---------|---------|
| Feature | `feature/<ticket>-<description>` | `feature/WT-123-booking-flow` |
| Bug fix | `fix/<ticket>-<description>` | `fix/WT-456-payment-error` |
| Hotfix | `hotfix/<ticket>-<description>` | `hotfix/WT-789-urgent-fix` |
| Refactor | `refactor/<description>` | `refactor/auth-module` |
| Chore | `chore/<description>` | `chore/update-dependencies` |
| Docs | `docs/<description>` | `docs/api-reference` |

### 8.2 Commit Message Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body]

[optional footer(s)]
```

**Types:**

| Type | Description |
|------|-------------|
| `feat` | New feature |
| `fix` | Bug fix |
| `docs` | Documentation only |
| `style` | Formatting, missing semicolons, etc. |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf` | Performance improvement |
| `test` | Adding or updating tests |
| `chore` | Maintenance tasks |
| `ci` | CI/CD changes |

**Examples:**

```bash
feat(booking): add real-time availability checking
fix(auth): resolve token refresh race condition
docs(api): update endpoint documentation
refactor(payments): extract Stripe logic to separate service
test(booking): add unit tests for cancellation flow
chore(deps): update NestJS to v10.3.0
```

### 8.3 Commitlint Configuration

```javascript
// commitlint.config.js
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'chore', 'ci'],
    ],
    'scope-enum': [
      2,
      'always',
      ['auth', 'booking', 'payment', 'provider', 'search', 'review', 'notification', 'api', 'web', 'deps'],
    ],
    'subject-case': [2, 'always', 'lower-case'],
    'subject-max-length': [2, 'always', 72],
  },
};
```

### 8.4 Husky + Lint-Staged Configuration

```json
// package.json
{
  "lint-staged": {
    "*.{ts,tsx}": [
      "eslint --fix",
      "prettier --write"
    ],
    "*.{json,md}": [
      "prettier --write"
    ]
  }
}
```

```bash
# .husky/pre-commit
#!/usr/bin/env sh
. "$(dirname -- "$0")/_/husky.sh"

npx lint-staged
```

```bash
# .husky/commit-msg
#!/usr/bin/env sh
. "$(dirname -- "$0")/_/husky.sh"

npx --no -- commitlint --edit ${1}
```

### 8.5 Pull Request Process

#### PR Template (`.github/pull_request_template.md`)

```markdown
## Description

<!-- Describe your changes in detail -->

## Type of Change

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] New feature (non-breaking change that adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] Documentation update
- [ ] Refactoring (no functional changes)

## Related Issues

<!-- Link related issues: Closes #123, Fixes #456 -->

## Testing

- [ ] Unit tests pass (`pnpm test`)
- [ ] E2E tests pass (`pnpm test:e2e`)
- [ ] Tested locally
- [ ] Added new tests for changes

## Checklist

- [ ] Code follows project conventions
- [ ] Self-reviewed code
- [ ] Commented hard-to-understand areas
- [ ] Updated documentation if needed
- [ ] No new warnings generated
- [ ] Database migrations are reversible

## Screenshots (if applicable)

<!-- Add screenshots for UI changes -->
```

#### PR Review Requirements

1. **Minimum 1 approval** required for merge
2. **All CI checks must pass**
3. **No unresolved comments**
4. **Branch must be up to date with main**

### 8.6 CI/CD Pipeline

#### Main CI Pipeline (`.github/workflows/ci.yml`)

```yaml
name: CI

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

env:
  NODE_VERSION: '20'
  PNPM_VERSION: '8'

jobs:
  lint:
    name: Lint
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Run linter
        run: pnpm lint

      - name: Check formatting
        run: pnpm format:check

  typecheck:
    name: Type Check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Generate Prisma Client
        run: pnpm db:generate

      - name: Run type check
        run: pnpm typecheck

  test:
    name: Test
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: whereto_test
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

      redis:
        image: redis:7
        ports:
          - 6379:6379
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Generate Prisma Client
        run: pnpm db:generate

      - name: Run migrations
        run: pnpm db:migrate
        env:
          DATABASE_URL: postgresql://postgres:postgres@localhost:5432/whereto_test

      - name: Run unit tests
        run: pnpm test -- --coverage
        env:
          DATABASE_URL: postgresql://postgres:postgres@localhost:5432/whereto_test
          REDIS_URL: redis://localhost:6379

      - name: Upload coverage
        uses: codecov/codecov-action@v4
        with:
          token: ${{ secrets.CODECOV_TOKEN }}

  build:
    name: Build
    runs-on: ubuntu-latest
    needs: [lint, typecheck, test]
    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Generate Prisma Client
        run: pnpm db:generate

      - name: Build all packages
        run: pnpm build

      - name: Upload build artifacts
        uses: actions/upload-artifact@v4
        with:
          name: build
          path: |
            apps/web/dist
            apps/api/dist
```

---

## 9. Testing Strategy

### 9.1 Testing Pyramid

```
                    ┌──────────────┐
                    │     E2E      │  ~10%
                    │   (Cypress)  │
                    └──────────────┘
               ┌────────────────────────┐
               │      Integration       │  ~30%
               │  (Jest + Supertest)    │
               └────────────────────────┘
          ┌──────────────────────────────────┐
          │            Unit Tests            │  ~60%
          │    (Jest + React Testing Lib)    │
          └──────────────────────────────────┘
```

### 9.2 Testing Configuration

#### Backend Jest Config (`apps/api/jest.config.js`)

```javascript
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  collectCoverageFrom: ['**/*.(t|j)s', '!**/*.module.ts', '!main.ts'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/../test/setup.ts'],
};
```

#### Frontend Vitest Config (`apps/web/vitest.config.ts`)

```typescript
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'src/test/'],
    },
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
});
```

### 9.3 Unit Test Examples

#### Backend Service Test

```typescript
// src/modules/booking/booking.service.spec.ts

import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BookingService } from './booking.service';
import { PrismaService } from '@/prisma/prisma.service';

describe('BookingService', () => {
  let service: BookingService;
  let prisma: PrismaService;

  const mockPrismaService = {
    booking: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<BookingService>(BookingService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findOne', () => {
    it('should return a booking when found', async () => {
      const mockBooking = {
        id: 'booking-1',
        customerId: 'user-1',
        status: 'CONFIRMED',
      };

      mockPrismaService.booking.findUnique.mockResolvedValue(mockBooking);

      const result = await service.findOne('booking-1');

      expect(result).toEqual(mockBooking);
      expect(prisma.booking.findUnique).toHaveBeenCalledWith({
        where: { id: 'booking-1' },
        include: expect.any(Object),
      });
    });

    it('should throw NotFoundException when booking not found', async () => {
      mockPrismaService.booking.findUnique.mockResolvedValue(null);

      await expect(service.findOne('nonexistent')).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('cancel', () => {
    it('should cancel booking for owner', async () => {
      const mockBooking = {
        id: 'booking-1',
        customerId: 'user-1',
        status: 'CONFIRMED',
      };

      mockPrismaService.booking.findUnique.mockResolvedValue(mockBooking);
      mockPrismaService.booking.update.mockResolvedValue({
        ...mockBooking,
        status: 'CANCELLED',
      });

      const result = await service.cancel('booking-1', 'user-1');

      expect(result.status).toBe('CANCELLED');
    });

    it('should throw when non-owner tries to cancel', async () => {
      const mockBooking = {
        id: 'booking-1',
        customerId: 'user-1',
        status: 'CONFIRMED',
      };

      mockPrismaService.booking.findUnique.mockResolvedValue(mockBooking);

      await expect(service.cancel('booking-1', 'other-user')).rejects.toThrow(
        BadRequestException
      );
    });
  });
});
```

#### Frontend Component Test

```typescript
// src/features/booking/components/BookingCard.test.tsx

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BookingCard } from './BookingCard';

const mockBooking = {
  id: 'booking-1',
  status: 'CONFIRMED',
  startTime: '2026-02-10T10:00:00Z',
  service: {
    name: 'Haircut',
    duration: 30,
  },
  provider: {
    businessName: 'Test Salon',
  },
};

describe('BookingCard', () => {
  it('renders booking details correctly', () => {
    render(<BookingCard booking={mockBooking} />);

    expect(screen.getByText('Haircut')).toBeInTheDocument();
    expect(screen.getByText('Test Salon')).toBeInTheDocument();
  });

  it('shows cancel button for confirmed bookings', () => {
    render(<BookingCard booking={mockBooking} />);

    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
  });

  it('hides cancel button for cancelled bookings', () => {
    render(
      <BookingCard booking={{ ...mockBooking, status: 'CANCELLED' }} />
    );

    expect(
      screen.queryByRole('button', { name: /cancel/i })
    ).not.toBeInTheDocument();
  });

  it('calls onCancel when cancel button clicked', async () => {
    const onCancel = vi.fn();

    render(<BookingCard booking={mockBooking} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    await waitFor(() => {
      expect(onCancel).toHaveBeenCalledWith('booking-1');
    });
  });
});
```

### 9.4 Integration Test Example

```typescript
// apps/api/test/booking.e2e-spec.ts

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Booking (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let accessToken: string;
  let testUserId: string;
  let testProviderId: string;
  let testServiceId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));

    prisma = app.get<PrismaService>(PrismaService);

    await app.init();

    // Setup test data
    const testUser = await prisma.user.create({
      data: {
        email: 'test@example.com',
        passwordHash: 'hashed',
        firstName: 'Test',
        lastName: 'User',
      },
    });
    testUserId = testUser.id;

    // Login to get token
    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'test@example.com', password: 'password' });

    accessToken = loginResponse.body.data.accessToken;
  });

  afterAll(async () => {
    await prisma.booking.deleteMany();
    await prisma.user.deleteMany();
    await app.close();
  });

  describe('POST /bookings', () => {
    it('should create a booking', async () => {
      const bookingData = {
        serviceId: testServiceId,
        providerId: testProviderId,
        startTime: '2026-02-15T10:00:00Z',
        notes: 'Test booking',
      };

      const response = await request(app.getHttpServer())
        .post('/bookings')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bookingData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data.status).toBe('PENDING');
    });

    it('should return 401 without auth token', async () => {
      await request(app.getHttpServer())
        .post('/bookings')
        .send({})
        .expect(401);
    });

    it('should return 400 with invalid data', async () => {
      await request(app.getHttpServer())
        .post('/bookings')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ invalid: 'data' })
        .expect(400);
    });
  });

  describe('GET /bookings/:id', () => {
    it('should return booking by id', async () => {
      // Create booking first
      const booking = await prisma.booking.create({
        data: {
          customerId: testUserId,
          providerId: testProviderId,
          serviceId: testServiceId,
          startTime: new Date('2026-02-15T10:00:00Z'),
          endTime: new Date('2026-02-15T10:30:00Z'),
          totalAmount: 35.0,
        },
      });

      const response = await request(app.getHttpServer())
        .get(`/bookings/${booking.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.data.id).toBe(booking.id);
    });

    it('should return 404 for non-existent booking', async () => {
      await request(app.getHttpServer())
        .get('/bookings/nonexistent-id')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });
  });
});
```

### 9.5 E2E Test Configuration (Cypress)

```typescript
// cypress.config.ts

import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:5173',
    supportFile: 'cypress/support/e2e.ts',
    specPattern: 'cypress/e2e/**/*.cy.{js,jsx,ts,tsx}',
    viewportWidth: 1280,
    viewportHeight: 720,
    video: false,
    screenshotOnRunFailure: true,
    env: {
      API_URL: 'http://localhost:3001',
    },
  },
});
```

---

## 10. Deployment Pipeline

### 10.1 Environment Overview

| Environment | Purpose | URL | Deployment Trigger |
|-------------|---------|-----|-------------------|
| Development | Local testing | localhost | Manual |
| Staging | Pre-production testing | staging.whereto.app | Push to `develop` |
| Production | Live users | app.whereto.app | Push to `main` |

### 10.2 Infrastructure Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              PRODUCTION                                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   ┌──────────────┐          ┌──────────────┐          ┌──────────────┐      │
│   │   Cloudflare │──────────│    Vercel    │──────────│   React PWA  │      │
│   │     CDN      │          │   (Frontend) │          │  app.whereto │      │
│   └──────────────┘          └──────────────┘          └──────────────┘      │
│                                    │                                         │
│                                    │ API Calls                               │
│                                    ▼                                         │
│   ┌──────────────┐          ┌──────────────┐          ┌──────────────┐      │
│   │   Render     │──────────│   NestJS     │──────────│  api.whereto │      │
│   │  (Backend)   │          │    API       │          │    .app      │      │
│   └──────────────┘          └──────────────┘          └──────────────┘      │
│           │                        │                         │               │
│           │                        │                         │               │
│           ▼                        ▼                         ▼               │
│   ┌──────────────┐          ┌──────────────┐          ┌──────────────┐      │
│   │    Neon      │          │   Upstash    │          │    Stripe    │      │
│   │  PostgreSQL  │          │    Redis     │          │   Payments   │      │
│   └──────────────┘          └──────────────┘          └──────────────┘      │
│                                                                              │
│   External Services:                                                         │
│   ├── Resend (Email)                                                         │
│   ├── Twilio (SMS)                                                           │
│   ├── S3/R2 (File Storage)                                                   │
│   └── Sentry (Error Tracking)                                                │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 10.3 Staging Deployment (`.github/workflows/deploy-staging.yml`)

```yaml
name: Deploy Staging

on:
  push:
    branches: [develop]

env:
  NODE_VERSION: '20'
  PNPM_VERSION: '8'

jobs:
  deploy-frontend:
    name: Deploy Frontend to Vercel
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Build frontend
        run: pnpm --filter web build
        env:
          VITE_API_URL: ${{ secrets.STAGING_API_URL }}
          VITE_STRIPE_PUBLISHABLE_KEY: ${{ secrets.STAGING_STRIPE_PK }}

      - name: Deploy to Vercel
        uses: amondnet/vercel-action@v25
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          working-directory: apps/web
          alias-domains: staging.whereto.app

  deploy-backend:
    name: Deploy Backend to Railway
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Install Railway CLI
        run: npm install -g @railway/cli

      - name: Deploy to Railway
        run: railway up --service api --environment staging
        env:
          RAILWAY_TOKEN: ${{ secrets.RAILWAY_TOKEN }}

  run-migrations:
    name: Run Database Migrations
    runs-on: ubuntu-latest
    needs: [deploy-backend]
    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Run migrations
        run: pnpm db:migrate deploy
        env:
          DATABASE_URL: ${{ secrets.STAGING_DATABASE_URL }}

  notify:
    name: Notify Deployment
    runs-on: ubuntu-latest
    needs: [deploy-frontend, deploy-backend, run-migrations]
    if: always()
    steps:
      - name: Send Slack notification
        uses: 8398a7/action-slack@v3
        with:
          status: ${{ job.status }}
          fields: repo,message,commit,author,action,eventName,workflow
        env:
          SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK_URL }}
```

### 10.4 Production Deployment (`.github/workflows/deploy-production.yml`)

```yaml
name: Deploy Production

on:
  push:
    branches: [main]

env:
  NODE_VERSION: '20'
  PNPM_VERSION: '8'

jobs:
  # Run full test suite before production deployment
  test:
    name: Run Tests
    uses: ./.github/workflows/ci.yml

  deploy-frontend:
    name: Deploy Frontend to Vercel
    runs-on: ubuntu-latest
    needs: [test]
    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Build frontend
        run: pnpm --filter web build
        env:
          VITE_API_URL: ${{ secrets.PRODUCTION_API_URL }}
          VITE_STRIPE_PUBLISHABLE_KEY: ${{ secrets.PRODUCTION_STRIPE_PK }}

      - name: Deploy to Vercel (Production)
        uses: amondnet/vercel-action@v25
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          vercel-args: '--prod'
          working-directory: apps/web

  deploy-backend:
    name: Deploy Backend to Render
    runs-on: ubuntu-latest
    needs: [test]
    steps:
      - name: Trigger Render Deploy
        run: |
          curl -X POST "${{ secrets.RENDER_DEPLOY_HOOK_URL }}"

  run-migrations:
    name: Run Database Migrations
    runs-on: ubuntu-latest
    needs: [deploy-backend]
    steps:
      - uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Run migrations
        run: pnpm db:migrate deploy
        env:
          DATABASE_URL: ${{ secrets.PRODUCTION_DATABASE_URL }}

  create-release:
    name: Create GitHub Release
    runs-on: ubuntu-latest
    needs: [deploy-frontend, deploy-backend, run-migrations]
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Get version
        id: version
        run: echo "VERSION=$(node -p "require('./package.json').version")" >> $GITHUB_OUTPUT

      - name: Create Release
        uses: actions/create-release@v1
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          tag_name: v${{ steps.version.outputs.VERSION }}
          release_name: Release v${{ steps.version.outputs.VERSION }}
          draft: false
          prerelease: false

  notify:
    name: Notify Deployment
    runs-on: ubuntu-latest
    needs: [deploy-frontend, deploy-backend, run-migrations, create-release]
    if: always()
    steps:
      - name: Send Slack notification
        uses: 8398a7/action-slack@v3
        with:
          status: ${{ job.status }}
          fields: repo,message,commit,author,action,workflow
          text: 'Production deployment completed!'
        env:
          SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK_URL }}
```

### 10.5 Required Secrets

Configure these secrets in GitHub repository settings:

| Secret | Description | Environment |
|--------|-------------|-------------|
| `VERCEL_TOKEN` | Vercel API token | All |
| `VERCEL_ORG_ID` | Vercel organization ID | All |
| `VERCEL_PROJECT_ID` | Vercel project ID | All |
| `RAILWAY_TOKEN` | Railway API token | Staging |
| `RENDER_DEPLOY_HOOK_URL` | Render deploy webhook | Production |
| `STAGING_DATABASE_URL` | Staging PostgreSQL URL | Staging |
| `PRODUCTION_DATABASE_URL` | Production PostgreSQL URL | Production |
| `STAGING_API_URL` | Staging API URL | Staging |
| `PRODUCTION_API_URL` | Production API URL | Production |
| `STAGING_STRIPE_PK` | Staging Stripe public key | Staging |
| `PRODUCTION_STRIPE_PK` | Production Stripe public key | Production |
| `SLACK_WEBHOOK_URL` | Slack webhook for notifications | All |
| `CODECOV_TOKEN` | Codecov upload token | All |

### 10.6 Health Check Endpoints

```typescript
// apps/api/src/health/health.controller.ts

import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
  MemoryHealthIndicator,
  DiskHealthIndicator,
} from '@nestjs/terminus';
import { PrismaService } from '@/prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private prisma: PrismaHealthIndicator,
    private memory: MemoryHealthIndicator,
    private disk: DiskHealthIndicator,
    private prismaService: PrismaService
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.prisma.pingCheck('database', this.prismaService),
      () => this.memory.checkHeap('memory_heap', 150 * 1024 * 1024),
      () => this.memory.checkRSS('memory_rss', 300 * 1024 * 1024),
    ]);
  }

  @Get('ready')
  @HealthCheck()
  readiness() {
    return this.health.check([
      () => this.prisma.pingCheck('database', this.prismaService),
    ]);
  }

  @Get('live')
  liveness() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
```

---

## Quick Start Summary

```bash
# 1. Clone and setup
git clone https://github.com/yourusername/whereto.git
cd whereto
pnpm install

# 2. Setup environment
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env

# 3. Start services
docker-compose up -d postgres redis

# 4. Setup database
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# 5. Start development
pnpm dev

# Frontend: http://localhost:5173
# Backend: http://localhost:3001
# API Docs: http://localhost:3001/api/docs
```

---

## Next Steps

After completing this setup, proceed to:

1. **01-USER-AUTHENTICATION.md** - Detailed auth implementation
2. **02-PROVIDER-ONBOARDING.md** - Provider registration flow
3. **03-BOOKING-SYSTEM.md** - Core booking functionality
4. **04-PAYMENT-INTEGRATION.md** - Stripe Connect setup
5. **05-SEARCH-DISCOVERY.md** - Search and filtering

---

*Document version: 1.0.0 | Last updated: February 4, 2026*
