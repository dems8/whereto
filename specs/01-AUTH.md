# AUTH Domain Technical Specification

> Implementation-ready specification for Whereto authentication and authorization system.

**Version:** 1.0
**Date:** February 4, 2026
**Status:** Ready for Implementation

---

## Table of Contents

1. [Overview](#1-overview)
2. [Database Schema](#2-database-schema)
3. [API Endpoints](#3-api-endpoints)
4. [Frontend Components](#4-frontend-components)
5. [State Management](#5-state-management)
6. [Security Requirements](#6-security-requirements)
7. [Acceptance Criteria](#7-acceptance-criteria)

---

## 1. Overview

### 1.1 Purpose

The AUTH domain handles all authentication and authorization for the Whereto platform, supporting two distinct user types:

- **Consumers**: Book services from local providers
- **Providers**: Offer and manage services

### 1.2 Key Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Token Storage | httpOnly cookies | XSS protection, automatic sending |
| Access Token Lifetime | 15 minutes | Short-lived for security |
| Refresh Token Lifetime | 7 days | Balance UX and security |
| Password Hashing | bcrypt (12 rounds) | Industry standard, configurable cost |
| Session Strategy | Stateless JWT + DB refresh tokens | Scalable with revocation capability |

### 1.3 Architecture Overview

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Frontend      │────▶│   API Gateway   │────▶│   Auth Service  │
│   (React PWA)   │     │   (rate limit)  │     │   (NestJS)      │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                                        │
                                                        ▼
                                               ┌─────────────────┐
                                               │   PostgreSQL    │
                                               │   + Redis       │
                                               └─────────────────┘
```

---

## 2. Database Schema

### 2.1 Prisma Schema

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
  CONSUMER
  PROVIDER
  ADMIN
}

enum UserStatus {
  PENDING_VERIFICATION
  ACTIVE
  SUSPENDED
  DEACTIVATED
}

enum ProviderStatus {
  PENDING_APPROVAL
  APPROVED
  REJECTED
  SUSPENDED
}

// ============================================
// USER (Shared base table)
// ============================================

model User {
  id                String      @id @default(cuid())
  email             String      @unique
  passwordHash      String      @map("password_hash")
  role              UserRole
  status            UserStatus  @default(PENDING_VERIFICATION)

  // Profile basics (shared)
  firstName         String      @map("first_name")
  lastName          String      @map("last_name")
  phone             String?
  avatarUrl         String?     @map("avatar_url")

  // Timestamps
  createdAt         DateTime    @default(now()) @map("created_at")
  updatedAt         DateTime    @updatedAt @map("updated_at")
  lastLoginAt       DateTime?   @map("last_login_at")
  emailVerifiedAt   DateTime?   @map("email_verified_at")

  // Relations
  consumerProfile   ConsumerProfile?
  providerProfile   ProviderProfile?
  refreshTokens     RefreshToken[]
  passwordResets    PasswordReset[]
  emailVerifications EmailVerification[]

  @@map("users")
  @@index([email])
  @@index([status])
}

// ============================================
// CONSUMER PROFILE
// ============================================

model ConsumerProfile {
  id                String    @id @default(cuid())
  userId            String    @unique @map("user_id")
  user              User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  // Consumer-specific fields
  defaultAddressId  String?   @map("default_address_id")
  preferredCategories String[] @map("preferred_categories")
  marketingOptIn    Boolean   @default(false) @map("marketing_opt_in")
  smsNotifications  Boolean   @default(true) @map("sms_notifications")
  pushNotifications Boolean   @default(true) @map("push_notifications")

  // Loyalty
  loyaltyPoints     Int       @default(0) @map("loyalty_points")
  loyaltyTier       String    @default("BRONZE") @map("loyalty_tier")

  // Timestamps
  createdAt         DateTime  @default(now()) @map("created_at")
  updatedAt         DateTime  @updatedAt @map("updated_at")

  @@map("consumer_profiles")
}

// ============================================
// PROVIDER PROFILE
// ============================================

model ProviderProfile {
  id                  String         @id @default(cuid())
  userId              String         @unique @map("user_id")
  user                User           @relation(fields: [userId], references: [id], onDelete: Cascade)

  // Business info
  businessName        String         @map("business_name")
  businessDescription String?        @map("business_description") @db.Text
  businessPhone       String?        @map("business_phone")
  businessEmail       String?        @map("business_email")
  websiteUrl          String?        @map("website_url")

  // Verification & Status
  status              ProviderStatus @default(PENDING_APPROVAL)
  verifiedAt          DateTime?      @map("verified_at")
  verificationNotes   String?        @map("verification_notes") @db.Text

  // Business details
  taxId               String?        @map("tax_id")
  businessLicenseUrl  String?        @map("business_license_url")
  insuranceUrl        String?        @map("insurance_url")

  // Service categories (e.g., ["BEAUTY", "WELLNESS"])
  categories          String[]

  // Payment info (Stripe Connect)
  stripeAccountId     String?        @unique @map("stripe_account_id")
  stripeOnboarded     Boolean        @default(false) @map("stripe_onboarded")

  // Settings
  autoAcceptBookings  Boolean        @default(false) @map("auto_accept_bookings")
  cancellationPolicy  String?        @map("cancellation_policy") @db.Text

  // Timestamps
  createdAt           DateTime       @default(now()) @map("created_at")
  updatedAt           DateTime       @updatedAt @map("updated_at")

  @@map("provider_profiles")
  @@index([status])
  @@index([categories])
}

// ============================================
// REFRESH TOKEN
// ============================================

model RefreshToken {
  id          String    @id @default(cuid())
  userId      String    @map("user_id")
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  token       String    @unique
  family      String    // Token family for rotation detection

  // Device/session info
  userAgent   String?   @map("user_agent")
  ipAddress   String?   @map("ip_address")
  deviceId    String?   @map("device_id")

  // Timestamps
  createdAt   DateTime  @default(now()) @map("created_at")
  expiresAt   DateTime  @map("expires_at")
  revokedAt   DateTime? @map("revoked_at")

  @@map("refresh_tokens")
  @@index([userId])
  @@index([token])
  @@index([family])
  @@index([expiresAt])
}

// ============================================
// PASSWORD RESET
// ============================================

model PasswordReset {
  id          String    @id @default(cuid())
  userId      String    @map("user_id")
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  token       String    @unique

  // Timestamps
  createdAt   DateTime  @default(now()) @map("created_at")
  expiresAt   DateTime  @map("expires_at")
  usedAt      DateTime? @map("used_at")

  @@map("password_resets")
  @@index([token])
  @@index([userId])
  @@index([expiresAt])
}

// ============================================
// EMAIL VERIFICATION
// ============================================

model EmailVerification {
  id          String    @id @default(cuid())
  userId      String    @map("user_id")
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  email       String    // Email being verified (allows email change verification)
  token       String    @unique

  // Timestamps
  createdAt   DateTime  @default(now()) @map("created_at")
  expiresAt   DateTime  @map("expires_at")
  verifiedAt  DateTime? @map("verified_at")

  @@map("email_verifications")
  @@index([token])
  @@index([userId])
  @@index([expiresAt])
}
```

### 2.2 Database Indexes (Additional)

```sql
-- Performance indexes for common queries
CREATE INDEX CONCURRENTLY idx_users_email_lower ON users (LOWER(email));
CREATE INDEX CONCURRENTLY idx_refresh_tokens_cleanup ON refresh_tokens (expires_at) WHERE revoked_at IS NULL;
CREATE INDEX CONCURRENTLY idx_password_resets_cleanup ON password_resets (expires_at) WHERE used_at IS NULL;
```

---

## 3. API Endpoints

### 3.1 Base Configuration

```
Base URL: /api/v1/auth
Content-Type: application/json
```

### 3.2 Endpoint Reference

---

#### POST /auth/register/consumer

Register a new consumer account.

**Request Body:**

```typescript
interface RegisterConsumerRequest {
  email: string;          // Required, valid email format
  password: string;       // Required, min 8 chars, 1 uppercase, 1 number, 1 special
  firstName: string;      // Required, 2-50 chars
  lastName: string;       // Required, 2-50 chars
  phone?: string;         // Optional, E.164 format (+1234567890)
  marketingOptIn?: boolean; // Optional, default false
}
```

**Validation Rules:**

| Field | Rules |
|-------|-------|
| email | Required, valid email, unique, max 255 chars, lowercase normalized |
| password | Required, min 8, max 72, must contain: 1 uppercase, 1 lowercase, 1 number, 1 special char |
| firstName | Required, 2-50 chars, letters and spaces only |
| lastName | Required, 2-50 chars, letters and spaces only |
| phone | Optional, E.164 format, validated via libphonenumber |

**Response (201 Created):**

```typescript
interface RegisterConsumerResponse {
  success: true;
  message: "Registration successful. Please check your email to verify your account.";
  data: {
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      role: "CONSUMER";
      status: "PENDING_VERIFICATION";
      createdAt: string; // ISO 8601
    };
  };
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 400 | VALIDATION_ERROR | Invalid input data |
| 409 | EMAIL_ALREADY_EXISTS | Email already registered |
| 429 | RATE_LIMIT_EXCEEDED | Too many registration attempts |
| 500 | INTERNAL_ERROR | Server error |

**Error Response Format:**

```typescript
interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, string[]>; // Field-level errors
  };
}
```

---

#### POST /auth/register/provider

Register a new provider account.

**Request Body:**

```typescript
interface RegisterProviderRequest {
  // User fields
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;           // Required for providers

  // Business fields
  businessName: string;    // Required, 2-100 chars
  businessDescription?: string; // Optional, max 2000 chars
  businessPhone?: string;  // Optional, E.164 format
  businessEmail?: string;  // Optional, valid email
  websiteUrl?: string;     // Optional, valid URL
  categories: string[];    // Required, min 1, valid category codes
}
```

**Validation Rules:**

| Field | Rules |
|-------|-------|
| businessName | Required, 2-100 chars |
| categories | Required, 1-10 items, must be valid category codes |
| businessEmail | Optional, valid email format |
| websiteUrl | Optional, valid HTTPS URL |

**Valid Category Codes:**

```typescript
const VALID_CATEGORIES = [
  "BEAUTY",      // Hair, nails, makeup
  "WELLNESS",    // Spa, massage, meditation
  "FITNESS",     // Personal training, yoga, pilates
  "AUTO",        // Car repair, car wash, detailing
  "HOME",        // Cleaning, repairs, landscaping
  "PETS",        // Grooming, walking, boarding
  "HEALTH",      // Medical, dental, therapy
  "EDUCATION",   // Tutoring, lessons
  "EVENTS",      // Photography, catering, DJ
  "OTHER"
] as const;
```

**Response (201 Created):**

```typescript
interface RegisterProviderResponse {
  success: true;
  message: "Registration successful. Please verify your email. Your provider account is pending approval.";
  data: {
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      role: "PROVIDER";
      status: "PENDING_VERIFICATION";
      createdAt: string;
    };
    provider: {
      id: string;
      businessName: string;
      status: "PENDING_APPROVAL";
      categories: string[];
    };
  };
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 400 | VALIDATION_ERROR | Invalid input data |
| 400 | INVALID_CATEGORY | Invalid category code |
| 409 | EMAIL_ALREADY_EXISTS | Email already registered |
| 429 | RATE_LIMIT_EXCEEDED | Too many registration attempts |

---

#### POST /auth/login

Authenticate user and return tokens.

**Request Body:**

```typescript
interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;    // Optional, extends refresh token to 30 days
  deviceId?: string;       // Optional, for device management
}
```

**Response (200 OK):**

```typescript
interface LoginResponse {
  success: true;
  data: {
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      role: "CONSUMER" | "PROVIDER" | "ADMIN";
      status: string;
      avatarUrl: string | null;
      emailVerifiedAt: string | null;
    };
    // Consumer-specific (if role === "CONSUMER")
    consumerProfile?: {
      loyaltyPoints: number;
      loyaltyTier: string;
    };
    // Provider-specific (if role === "PROVIDER")
    providerProfile?: {
      businessName: string;
      status: string;
      stripeOnboarded: boolean;
    };
  };
}

// Tokens set via httpOnly cookies:
// - access_token (15 min expiry)
// - refresh_token (7 days, or 30 days if rememberMe)
```

**Cookie Configuration:**

```typescript
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  // access_token
  accessToken: {
    maxAge: 15 * 60 * 1000, // 15 minutes
  },
  // refresh_token
  refreshToken: {
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days (or 30 if rememberMe)
    path: '/api/v1/auth', // Only sent to auth endpoints
  },
};
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 400 | VALIDATION_ERROR | Invalid input format |
| 401 | INVALID_CREDENTIALS | Email or password incorrect |
| 401 | EMAIL_NOT_VERIFIED | Email verification required |
| 403 | ACCOUNT_SUSPENDED | Account is suspended |
| 403 | ACCOUNT_DEACTIVATED | Account is deactivated |
| 429 | RATE_LIMIT_EXCEEDED | Too many login attempts (5/15min) |

---

#### POST /auth/logout

Revoke current session tokens.

**Request:** No body required. Uses refresh_token cookie.

**Response (200 OK):**

```typescript
interface LogoutResponse {
  success: true;
  message: "Logged out successfully";
}
```

**Side Effects:**
- Clears access_token cookie
- Clears refresh_token cookie
- Revokes refresh token in database
- Invalidates entire token family (prevents stolen token reuse)

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 401 | UNAUTHORIZED | No valid session |

---

#### POST /auth/refresh

Refresh access token using refresh token.

**Request:** No body required. Uses refresh_token cookie.

**Response (200 OK):**

```typescript
interface RefreshResponse {
  success: true;
  data: {
    user: {
      id: string;
      email: string;
      role: string;
      status: string;
    };
  };
}

// New tokens set via httpOnly cookies
```

**Token Rotation:**
- Old refresh token is revoked
- New refresh token with same family is issued
- If stolen token detected (family reuse), entire family is revoked

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 401 | INVALID_REFRESH_TOKEN | Token invalid or expired |
| 401 | TOKEN_REUSE_DETECTED | Security alert: possible token theft |
| 403 | ACCOUNT_SUSPENDED | Account is suspended |

---

#### POST /auth/forgot-password

Initiate password reset flow.

**Request Body:**

```typescript
interface ForgotPasswordRequest {
  email: string;
}
```

**Response (200 OK):**

```typescript
interface ForgotPasswordResponse {
  success: true;
  message: "If an account exists with this email, you will receive a password reset link.";
}
```

**Important:** Always returns 200 to prevent email enumeration.

**Side Effects:**
- Generates secure random token (32 bytes, hex encoded)
- Creates PasswordReset record (expires in 1 hour)
- Sends email with reset link
- Invalidates any existing reset tokens for user

**Rate Limiting:** 3 requests per email per hour.

---

#### POST /auth/reset-password

Complete password reset with token.

**Request Body:**

```typescript
interface ResetPasswordRequest {
  token: string;           // From email link
  newPassword: string;     // Same validation as registration
}
```

**Response (200 OK):**

```typescript
interface ResetPasswordResponse {
  success: true;
  message: "Password reset successfully. Please log in with your new password.";
}
```

**Side Effects:**
- Updates user password hash
- Marks token as used
- Revokes all existing refresh tokens (forces re-login on all devices)
- Sends confirmation email

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 400 | VALIDATION_ERROR | Invalid password format |
| 400 | INVALID_TOKEN | Token invalid or expired |
| 400 | TOKEN_ALREADY_USED | Token has already been used |

---

#### POST /auth/verify-email

Verify email address with token.

**Request Body:**

```typescript
interface VerifyEmailRequest {
  token: string;           // From email link
}
```

**Response (200 OK):**

```typescript
interface VerifyEmailResponse {
  success: true;
  message: "Email verified successfully.";
  data: {
    user: {
      id: string;
      email: string;
      status: "ACTIVE";
      emailVerifiedAt: string;
    };
  };
}
```

**Side Effects:**
- Updates user.emailVerifiedAt
- Updates user.status to ACTIVE (if was PENDING_VERIFICATION)
- Marks verification token as used
- Sends welcome email

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 400 | INVALID_TOKEN | Token invalid or expired |
| 400 | EMAIL_ALREADY_VERIFIED | Email is already verified |

---

#### POST /auth/resend-verification

Resend email verification link.

**Request Body:**

```typescript
interface ResendVerificationRequest {
  email: string;
}
```

**Response (200 OK):**

```typescript
interface ResendVerificationResponse {
  success: true;
  message: "If an unverified account exists with this email, a new verification link has been sent.";
}
```

**Rate Limiting:** 3 requests per email per hour.

---

#### GET /auth/me

Get current authenticated user's profile.

**Request:** No body. Uses access_token cookie.

**Response (200 OK):**

```typescript
interface GetMeResponse {
  success: true;
  data: {
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      phone: string | null;
      avatarUrl: string | null;
      role: "CONSUMER" | "PROVIDER" | "ADMIN";
      status: string;
      createdAt: string;
      lastLoginAt: string | null;
      emailVerifiedAt: string | null;
    };
    // Consumer-specific
    consumerProfile?: {
      id: string;
      preferredCategories: string[];
      marketingOptIn: boolean;
      smsNotifications: boolean;
      pushNotifications: boolean;
      loyaltyPoints: number;
      loyaltyTier: string;
    };
    // Provider-specific
    providerProfile?: {
      id: string;
      businessName: string;
      businessDescription: string | null;
      businessPhone: string | null;
      businessEmail: string | null;
      websiteUrl: string | null;
      status: string;
      categories: string[];
      stripeOnboarded: boolean;
      autoAcceptBookings: boolean;
    };
  };
}
```

**Error Responses:**

| Status | Code | Description |
|--------|------|-------------|
| 401 | UNAUTHORIZED | Not authenticated |
| 401 | TOKEN_EXPIRED | Access token expired (client should refresh) |

---

### 3.3 API Implementation Examples

#### NestJS Controller

```typescript
// src/auth/auth.controller.ts

import {
  Controller,
  Post,
  Get,
  Body,
  Res,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import {
  RegisterConsumerDto,
  RegisterProviderDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register/consumer')
  @Throttle({ default: { limit: 5, ttl: 60000 } }) // 5 per minute
  async registerConsumer(
    @Body() dto: RegisterConsumerDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.registerConsumer(dto);
    return {
      success: true,
      message: 'Registration successful. Please check your email to verify your account.',
      data: result,
    };
  }

  @Public()
  @Post('register/provider')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async registerProvider(
    @Body() dto: RegisterProviderDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.registerProvider(dto);
    return {
      success: true,
      message: 'Registration successful. Please verify your email. Your provider account is pending approval.',
      data: result,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 900000 } }) // 5 per 15 minutes
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, accessToken, refreshToken } = await this.authService.login(
      dto,
      req.headers['user-agent'],
      req.ip,
    );

    // Set httpOnly cookies
    this.setAuthCookies(res, accessToken, refreshToken, dto.rememberMe);

    return {
      success: true,
      data: { user },
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies['refresh_token'];
    if (refreshToken) {
      await this.authService.logout(refreshToken);
    }

    this.clearAuthCookies(res);

    return {
      success: true,
      message: 'Logged out successfully',
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const oldRefreshToken = req.cookies['refresh_token'];

    const { user, accessToken, refreshToken } = await this.authService.refresh(
      oldRefreshToken,
      req.headers['user-agent'],
      req.ip,
    );

    this.setAuthCookies(res, accessToken, refreshToken);

    return {
      success: true,
      data: { user },
    };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 3600000 } }) // 3 per hour
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto.email);

    // Always return success to prevent email enumeration
    return {
      success: true,
      message: 'If an account exists with this email, you will receive a password reset link.',
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.authService.resetPassword(dto.token, dto.newPassword);

    return {
      success: true,
      message: 'Password reset successfully. Please log in with your new password.',
    };
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    const user = await this.authService.verifyEmail(dto.token);

    return {
      success: true,
      message: 'Email verified successfully.',
      data: { user },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getMe(@CurrentUser() userId: string) {
    const data = await this.authService.getMe(userId);

    return {
      success: true,
      data,
    };
  }

  // Helper methods for cookie management
  private setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
    rememberMe = false,
  ) {
    const isProduction = process.env.NODE_ENV === 'production';

    res.cookie('access_token', accessToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      maxAge: 15 * 60 * 1000, // 15 minutes
      path: '/',
    });

    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      maxAge: rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
  }

  private clearAuthCookies(res: Response) {
    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/api/v1/auth' });
  }
}
```

#### Validation DTOs

```typescript
// src/auth/dto/register-consumer.dto.ts

import {
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  Matches,
  IsOptional,
  IsBoolean,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class RegisterConsumerDto {
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @MaxLength(255)
  @Transform(({ value }) => value?.toLowerCase().trim())
  email: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  @MaxLength(72, { message: 'Password must be at most 72 characters' })
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
    {
      message:
        'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character',
    },
  )
  password: string;

  @IsString()
  @MinLength(2, { message: 'First name must be at least 2 characters' })
  @MaxLength(50, { message: 'First name must be at most 50 characters' })
  @Matches(/^[a-zA-Z\s]+$/, { message: 'First name can only contain letters and spaces' })
  @Transform(({ value }) => value?.trim())
  firstName: string;

  @IsString()
  @MinLength(2, { message: 'Last name must be at least 2 characters' })
  @MaxLength(50, { message: 'Last name must be at most 50 characters' })
  @Matches(/^[a-zA-Z\s]+$/, { message: 'Last name can only contain letters and spaces' })
  @Transform(({ value }) => value?.trim())
  lastName: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+[1-9]\d{1,14}$/, { message: 'Phone must be in E.164 format (e.g., +12025551234)' })
  phone?: string;

  @IsOptional()
  @IsBoolean()
  marketingOptIn?: boolean;
}
```

---

## 4. Frontend Components

### 4.1 Component Structure

```
src/
├── features/
│   └── auth/
│       ├── components/
│       │   ├── LoginForm.tsx
│       │   ├── RegisterConsumerForm.tsx
│       │   ├── RegisterProviderForm.tsx
│       │   ├── ForgotPasswordForm.tsx
│       │   ├── ResetPasswordForm.tsx
│       │   ├── EmailVerificationStatus.tsx
│       │   └── PasswordStrengthIndicator.tsx
│       ├── pages/
│       │   ├── LoginPage.tsx
│       │   ├── RegisterPage.tsx
│       │   ├── ForgotPasswordPage.tsx
│       │   ├── ResetPasswordPage.tsx
│       │   └── EmailVerificationPage.tsx
│       ├── hooks/
│       │   ├── useAuth.ts
│       │   ├── useLogin.ts
│       │   ├── useRegister.ts
│       │   └── usePasswordReset.ts
│       ├── context/
│       │   └── AuthContext.tsx
│       ├── guards/
│       │   ├── ProtectedRoute.tsx
│       │   ├── PublicOnlyRoute.tsx
│       │   └── RoleGuard.tsx
│       ├── api/
│       │   └── authApi.ts
│       ├── types/
│       │   └── auth.types.ts
│       └── utils/
│           └── validation.ts
```

### 4.2 Type Definitions

```typescript
// src/features/auth/types/auth.types.ts

export type UserRole = 'CONSUMER' | 'PROVIDER' | 'ADMIN';
export type UserStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
export type ProviderStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
  emailVerifiedAt: string | null;
}

export interface ConsumerProfile {
  id: string;
  preferredCategories: string[];
  marketingOptIn: boolean;
  smsNotifications: boolean;
  pushNotifications: boolean;
  loyaltyPoints: number;
  loyaltyTier: string;
}

export interface ProviderProfile {
  id: string;
  businessName: string;
  businessDescription: string | null;
  businessPhone: string | null;
  businessEmail: string | null;
  websiteUrl: string | null;
  status: ProviderStatus;
  categories: string[];
  stripeOnboarded: boolean;
  autoAcceptBookings: boolean;
}

export interface AuthState {
  user: User | null;
  consumerProfile: ConsumerProfile | null;
  providerProfile: ProviderProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
}

export interface AuthContextValue extends AuthState {
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}
```

### 4.3 AuthContext Provider

```typescript
// src/features/auth/context/AuthContext.tsx

import React, { createContext, useContext, useEffect, useReducer, useCallback } from 'react';
import { authApi } from '../api/authApi';
import type { AuthState, AuthContextValue, User, ConsumerProfile, ProviderProfile } from '../types/auth.types';

// Action types
type AuthAction =
  | { type: 'INITIALIZE'; payload: { user: User | null; consumerProfile?: ConsumerProfile | null; providerProfile?: ProviderProfile | null } }
  | { type: 'LOGIN_SUCCESS'; payload: { user: User; consumerProfile?: ConsumerProfile; providerProfile?: ProviderProfile } }
  | { type: 'LOGOUT' }
  | { type: 'SET_LOADING'; payload: boolean }
  | { type: 'UPDATE_USER'; payload: Partial<User> };

// Initial state
const initialState: AuthState = {
  user: null,
  consumerProfile: null,
  providerProfile: null,
  isAuthenticated: false,
  isLoading: true,
  isInitialized: false,
};

// Reducer
function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case 'INITIALIZE':
      return {
        ...state,
        user: action.payload.user,
        consumerProfile: action.payload.consumerProfile ?? null,
        providerProfile: action.payload.providerProfile ?? null,
        isAuthenticated: !!action.payload.user,
        isLoading: false,
        isInitialized: true,
      };
    case 'LOGIN_SUCCESS':
      return {
        ...state,
        user: action.payload.user,
        consumerProfile: action.payload.consumerProfile ?? null,
        providerProfile: action.payload.providerProfile ?? null,
        isAuthenticated: true,
        isLoading: false,
      };
    case 'LOGOUT':
      return {
        ...state,
        user: null,
        consumerProfile: null,
        providerProfile: null,
        isAuthenticated: false,
        isLoading: false,
      };
    case 'SET_LOADING':
      return { ...state, isLoading: action.payload };
    case 'UPDATE_USER':
      return {
        ...state,
        user: state.user ? { ...state.user, ...action.payload } : null,
      };
    default:
      return state;
  }
}

// Context
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Provider component
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialState);

  // Initialize auth state on mount
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        const response = await authApi.getMe();
        dispatch({
          type: 'INITIALIZE',
          payload: {
            user: response.data.user,
            consumerProfile: response.data.consumerProfile,
            providerProfile: response.data.providerProfile,
          },
        });
      } catch (error) {
        // Not authenticated or token expired
        dispatch({ type: 'INITIALIZE', payload: { user: null } });
      }
    };

    initializeAuth();
  }, []);

  // Login
  const login = useCallback(async (email: string, password: string, rememberMe = false) => {
    dispatch({ type: 'SET_LOADING', payload: true });
    try {
      const response = await authApi.login({ email, password, rememberMe });
      dispatch({
        type: 'LOGIN_SUCCESS',
        payload: {
          user: response.data.user,
          consumerProfile: response.data.consumerProfile,
          providerProfile: response.data.providerProfile,
        },
      });
    } catch (error) {
      dispatch({ type: 'SET_LOADING', payload: false });
      throw error;
    }
  }, []);

  // Logout
  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (error) {
      // Even if API fails, clear local state
      console.error('Logout error:', error);
    } finally {
      dispatch({ type: 'LOGOUT' });
    }
  }, []);

  // Refresh user data
  const refreshUser = useCallback(async () => {
    try {
      const response = await authApi.getMe();
      dispatch({
        type: 'LOGIN_SUCCESS',
        payload: {
          user: response.data.user,
          consumerProfile: response.data.consumerProfile,
          providerProfile: response.data.providerProfile,
        },
      });
    } catch (error) {
      dispatch({ type: 'LOGOUT' });
      throw error;
    }
  }, []);

  const value: AuthContextValue = {
    ...state,
    login,
    logout,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Hook to use auth context
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
```

### 4.4 Protected Route Component

```typescript
// src/features/auth/guards/ProtectedRoute.tsx

import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/auth.types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  requireEmailVerification?: boolean;
}

export function ProtectedRoute({
  children,
  allowedRoles,
  requireEmailVerification = true,
}: ProtectedRouteProps) {
  const { isAuthenticated, isInitialized, isLoading, user } = useAuth();
  const location = useLocation();

  // Show loading state while initializing
  if (!isInitialized || isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
      </div>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Check email verification
  if (requireEmailVerification && !user.emailVerifiedAt) {
    return <Navigate to="/verify-email-required" state={{ from: location }} replace />;
  }

  // Check role authorization
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}

// Role-specific guards for convenience
export function ConsumerRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['CONSUMER', 'ADMIN']}>
      {children}
    </ProtectedRoute>
  );
}

export function ProviderRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['PROVIDER', 'ADMIN']}>
      {children}
    </ProtectedRoute>
  );
}

export function AdminRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      {children}
    </ProtectedRoute>
  );
}
```

### 4.5 Login Page

```typescript
// src/features/auth/pages/LoginPage.tsx

import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isApiError } from '@/lib/api/errors';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: Location })?.from?.pathname || '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      await login(email, password, rememberMe);
      navigate(from, { replace: true });
    } catch (err) {
      if (isApiError(err)) {
        switch (err.code) {
          case 'INVALID_CREDENTIALS':
            setError('Invalid email or password');
            break;
          case 'EMAIL_NOT_VERIFIED':
            setError('Please verify your email before logging in');
            break;
          case 'ACCOUNT_SUSPENDED':
            setError('Your account has been suspended. Please contact support.');
            break;
          case 'RATE_LIMIT_EXCEEDED':
            setError('Too many login attempts. Please try again later.');
            break;
          default:
            setError(err.message);
        }
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            Sign in to your account
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            Or{' '}
            <Link to="/register" className="font-medium text-primary-600 hover:text-primary-500">
              create a new account
            </Link>
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && (
            <div className="rounded-md bg-red-50 p-4">
              <div className="flex">
                <div className="text-sm text-red-700">{error}</div>
              </div>
            </div>
          )}

          <div className="rounded-md shadow-sm -space-y-px">
            <div>
              <label htmlFor="email" className="sr-only">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-t-md focus:outline-none focus:ring-primary-500 focus:border-primary-500 focus:z-10 sm:text-sm"
                placeholder="Email address"
              />
            </div>
            <div>
              <label htmlFor="password" className="sr-only">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-b-md focus:outline-none focus:ring-primary-500 focus:border-primary-500 focus:z-10 sm:text-sm"
                placeholder="Password"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <input
                id="remember-me"
                name="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
              />
              <label htmlFor="remember-me" className="ml-2 block text-sm text-gray-900">
                Remember me
              </label>
            </div>

            <div className="text-sm">
              <Link
                to="/forgot-password"
                className="font-medium text-primary-600 hover:text-primary-500"
              >
                Forgot your password?
              </Link>
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

### 4.6 Register Consumer Page

```typescript
// src/features/auth/pages/RegisterConsumerPage.tsx

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../api/authApi';
import { PasswordStrengthIndicator } from '../components/PasswordStrengthIndicator';
import { isApiError } from '@/lib/api/errors';

interface FormData {
  email: string;
  password: string;
  confirmPassword: string;
  firstName: string;
  lastName: string;
  phone: string;
  marketingOptIn: boolean;
}

interface FormErrors {
  email?: string;
  password?: string;
  confirmPassword?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  general?: string;
}

export function RegisterConsumerPage() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<FormData>({
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    phone: '',
    marketingOptIn: false,
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    // Email validation
    if (!formData.email) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    // Password validation
    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    } else if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/.test(formData.password)) {
      newErrors.password = 'Password must contain uppercase, lowercase, number, and special character';
    }

    // Confirm password
    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    // Name validation
    if (!formData.firstName || formData.firstName.length < 2) {
      newErrors.firstName = 'First name must be at least 2 characters';
    }
    if (!formData.lastName || formData.lastName.length < 2) {
      newErrors.lastName = 'Last name must be at least 2 characters';
    }

    // Phone validation (optional but if provided, must be valid)
    if (formData.phone && !/^\+[1-9]\d{1,14}$/.test(formData.phone)) {
      newErrors.phone = 'Phone must be in international format (e.g., +12025551234)';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    // Clear error when field is edited
    if (errors[name as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      await authApi.registerConsumer({
        email: formData.email,
        password: formData.password,
        firstName: formData.firstName,
        lastName: formData.lastName,
        phone: formData.phone || undefined,
        marketingOptIn: formData.marketingOptIn,
      });

      navigate('/registration-success', {
        state: { email: formData.email },
      });
    } catch (err) {
      if (isApiError(err)) {
        if (err.code === 'EMAIL_ALREADY_EXISTS') {
          setErrors({ email: 'An account with this email already exists' });
        } else if (err.code === 'VALIDATION_ERROR' && err.details) {
          setErrors(err.details as FormErrors);
        } else {
          setErrors({ general: err.message });
        }
      } else {
        setErrors({ general: 'An unexpected error occurred. Please try again.' });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            Create your account
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-primary-600 hover:text-primary-500">
              Sign in
            </Link>
          </p>
        </div>

        <div className="flex justify-center space-x-4 text-sm">
          <span className="text-primary-600 font-medium">Book Services</span>
          <span className="text-gray-400">|</span>
          <Link to="/register/provider" className="text-gray-600 hover:text-primary-600">
            Offer Services
          </Link>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {errors.general && (
            <div className="rounded-md bg-red-50 p-4">
              <p className="text-sm text-red-700">{errors.general}</p>
            </div>
          )}

          <div className="space-y-4">
            {/* Name fields */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="firstName" className="block text-sm font-medium text-gray-700">
                  First name
                </label>
                <input
                  id="firstName"
                  name="firstName"
                  type="text"
                  required
                  value={formData.firstName}
                  onChange={handleChange}
                  className={`mt-1 block w-full px-3 py-2 border ${
                    errors.firstName ? 'border-red-300' : 'border-gray-300'
                  } rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm`}
                />
                {errors.firstName && (
                  <p className="mt-1 text-sm text-red-600">{errors.firstName}</p>
                )}
              </div>
              <div>
                <label htmlFor="lastName" className="block text-sm font-medium text-gray-700">
                  Last name
                </label>
                <input
                  id="lastName"
                  name="lastName"
                  type="text"
                  required
                  value={formData.lastName}
                  onChange={handleChange}
                  className={`mt-1 block w-full px-3 py-2 border ${
                    errors.lastName ? 'border-red-300' : 'border-gray-300'
                  } rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm`}
                />
                {errors.lastName && (
                  <p className="mt-1 text-sm text-red-600">{errors.lastName}</p>
                )}
              </div>
            </div>

            {/* Email */}
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={formData.email}
                onChange={handleChange}
                className={`mt-1 block w-full px-3 py-2 border ${
                  errors.email ? 'border-red-300' : 'border-gray-300'
                } rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm`}
              />
              {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email}</p>}
            </div>

            {/* Password */}
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                value={formData.password}
                onChange={handleChange}
                className={`mt-1 block w-full px-3 py-2 border ${
                  errors.password ? 'border-red-300' : 'border-gray-300'
                } rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm`}
              />
              <PasswordStrengthIndicator password={formData.password} />
              {errors.password && <p className="mt-1 text-sm text-red-600">{errors.password}</p>}
            </div>

            {/* Confirm Password */}
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700">
                Confirm password
              </label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                value={formData.confirmPassword}
                onChange={handleChange}
                className={`mt-1 block w-full px-3 py-2 border ${
                  errors.confirmPassword ? 'border-red-300' : 'border-gray-300'
                } rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm`}
              />
              {errors.confirmPassword && (
                <p className="mt-1 text-sm text-red-600">{errors.confirmPassword}</p>
              )}
            </div>

            {/* Phone (optional) */}
            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-gray-700">
                Phone number <span className="text-gray-400">(optional)</span>
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+12025551234"
                className={`mt-1 block w-full px-3 py-2 border ${
                  errors.phone ? 'border-red-300' : 'border-gray-300'
                } rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm`}
              />
              {errors.phone && <p className="mt-1 text-sm text-red-600">{errors.phone}</p>}
            </div>

            {/* Marketing opt-in */}
            <div className="flex items-center">
              <input
                id="marketingOptIn"
                name="marketingOptIn"
                type="checkbox"
                checked={formData.marketingOptIn}
                onChange={handleChange}
                className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
              />
              <label htmlFor="marketingOptIn" className="ml-2 block text-sm text-gray-900">
                Send me updates about deals and new services
              </label>
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Creating account...' : 'Create account'}
            </button>
          </div>

          <p className="text-xs text-center text-gray-500">
            By creating an account, you agree to our{' '}
            <Link to="/terms" className="text-primary-600 hover:text-primary-500">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link to="/privacy" className="text-primary-600 hover:text-primary-500">
              Privacy Policy
            </Link>
            .
          </p>
        </form>
      </div>
    </div>
  );
}
```

### 4.7 Password Strength Indicator

```typescript
// src/features/auth/components/PasswordStrengthIndicator.tsx

interface PasswordStrengthIndicatorProps {
  password: string;
}

export function PasswordStrengthIndicator({ password }: PasswordStrengthIndicatorProps) {
  const getStrength = (): { score: number; label: string; color: string } => {
    if (!password) return { score: 0, label: '', color: 'bg-gray-200' };

    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[a-z]/.test(password)) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/\d/.test(password)) score++;
    if (/[@$!%*?&]/.test(password)) score++;

    if (score <= 2) return { score, label: 'Weak', color: 'bg-red-500' };
    if (score <= 4) return { score, label: 'Fair', color: 'bg-yellow-500' };
    if (score <= 5) return { score, label: 'Good', color: 'bg-blue-500' };
    return { score, label: 'Strong', color: 'bg-green-500' };
  };

  const strength = getStrength();

  if (!password) return null;

  return (
    <div className="mt-2">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-colors ${
              strength.score >= i * 1.5 ? strength.color : 'bg-gray-200'
            }`}
          />
        ))}
      </div>
      <p className={`text-xs mt-1 ${strength.color.replace('bg-', 'text-')}`}>
        {strength.label}
      </p>
    </div>
  );
}
```

### 4.8 API Client

```typescript
// src/features/auth/api/authApi.ts

import { apiClient } from '@/lib/api/client';
import type {
  User,
  ConsumerProfile,
  ProviderProfile,
} from '../types/auth.types';

interface RegisterConsumerRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  marketingOptIn?: boolean;
}

interface RegisterProviderRequest extends RegisterConsumerRequest {
  businessName: string;
  businessDescription?: string;
  businessPhone?: string;
  businessEmail?: string;
  websiteUrl?: string;
  categories: string[];
}

interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
  deviceId?: string;
}

interface AuthResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

interface LoginResponseData {
  user: User;
  consumerProfile?: ConsumerProfile;
  providerProfile?: ProviderProfile;
}

interface GetMeResponseData {
  user: User;
  consumerProfile?: ConsumerProfile;
  providerProfile?: ProviderProfile;
}

export const authApi = {
  registerConsumer: (data: RegisterConsumerRequest) =>
    apiClient.post<AuthResponse<{ user: User }>>('/auth/register/consumer', data),

  registerProvider: (data: RegisterProviderRequest) =>
    apiClient.post<AuthResponse<{ user: User; provider: { id: string; businessName: string; status: string } }>>('/auth/register/provider', data),

  login: (data: LoginRequest) =>
    apiClient.post<AuthResponse<LoginResponseData>>('/auth/login', data),

  logout: () =>
    apiClient.post<AuthResponse<null>>('/auth/logout'),

  refresh: () =>
    apiClient.post<AuthResponse<{ user: User }>>('/auth/refresh'),

  forgotPassword: (email: string) =>
    apiClient.post<AuthResponse<null>>('/auth/forgot-password', { email }),

  resetPassword: (token: string, newPassword: string) =>
    apiClient.post<AuthResponse<null>>('/auth/reset-password', { token, newPassword }),

  verifyEmail: (token: string) =>
    apiClient.post<AuthResponse<{ user: User }>>('/auth/verify-email', { token }),

  resendVerification: (email: string) =>
    apiClient.post<AuthResponse<null>>('/auth/resend-verification', { email }),

  getMe: () =>
    apiClient.get<AuthResponse<GetMeResponseData>>('/auth/me'),
};
```

---

## 5. State Management

### 5.1 Auth State Shape

```typescript
// Global auth state (stored in AuthContext)
interface AuthState {
  // User data
  user: User | null;
  consumerProfile: ConsumerProfile | null;
  providerProfile: ProviderProfile | null;

  // Status flags
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
}

// Initial state
const initialState: AuthState = {
  user: null,
  consumerProfile: null,
  providerProfile: null,
  isAuthenticated: false,
  isLoading: true,      // True until initialization complete
  isInitialized: false, // True after first auth check
};
```

### 5.2 Token Storage Strategy

**Decision: httpOnly Cookies**

| Approach | XSS Protection | CSRF Protection | Implementation |
|----------|----------------|-----------------|----------------|
| localStorage | None | Automatic | Simple |
| httpOnly Cookie | Full | Needs CSRF token | Recommended |
| Memory | Full | Automatic | Complex (lost on refresh) |

**Implementation:**

```typescript
// Backend sets cookies with these options
const cookieConfig = {
  // Access token - short-lived, sent with all requests
  accessToken: {
    name: 'access_token',
    httpOnly: true,
    secure: true,              // HTTPS only in production
    sameSite: 'strict',        // CSRF protection
    maxAge: 15 * 60 * 1000,    // 15 minutes
    path: '/',                 // Sent with all API requests
  },

  // Refresh token - long-lived, only sent to /auth endpoints
  refreshToken: {
    name: 'refresh_token',
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days (30 if rememberMe)
    path: '/api/v1/auth',            // Only sent to auth endpoints
  },
};
```

### 5.3 Auto-Refresh Logic

```typescript
// src/lib/api/client.ts

import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

// Queue for requests waiting for token refresh
let isRefreshing = false;
let refreshSubscribers: ((success: boolean) => void)[] = [];

function subscribeToRefresh(callback: (success: boolean) => void) {
  refreshSubscribers.push(callback);
}

function notifySubscribers(success: boolean) {
  refreshSubscribers.forEach((callback) => callback(success));
  refreshSubscribers = [];
}

// Create axios instance
export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // Send cookies with requests
  headers: {
    'Content-Type': 'application/json',
  },
});

// Response interceptor for token refresh
apiClient.interceptors.response.use(
  (response) => response.data, // Unwrap response data
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // If 401 and not already retrying
    if (error.response?.status === 401 && !originalRequest._retry) {
      // If already refreshing, wait for it
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          subscribeToRefresh((success) => {
            if (success) {
              resolve(apiClient(originalRequest));
            } else {
              reject(error);
            }
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        // Attempt to refresh token
        await axios.post(
          `${API_BASE_URL}/auth/refresh`,
          {},
          { withCredentials: true }
        );

        isRefreshing = false;
        notifySubscribers(true);

        // Retry original request
        return apiClient(originalRequest);
      } catch (refreshError) {
        isRefreshing = false;
        notifySubscribers(false);

        // Refresh failed - redirect to login
        window.dispatchEvent(new CustomEvent('auth:logout'));

        return Promise.reject(refreshError);
      }
    }

    // Transform error to standard format
    const apiError = {
      code: error.response?.data?.error?.code || 'UNKNOWN_ERROR',
      message: error.response?.data?.error?.message || 'An unexpected error occurred',
      details: error.response?.data?.error?.details,
      status: error.response?.status,
    };

    return Promise.reject(apiError);
  }
);
```

### 5.4 Logout Event Handler

```typescript
// src/features/auth/context/AuthContext.tsx

// In AuthProvider component
useEffect(() => {
  const handleForceLogout = () => {
    dispatch({ type: 'LOGOUT' });
    // Optionally redirect to login
    window.location.href = '/login?session=expired';
  };

  window.addEventListener('auth:logout', handleForceLogout);
  return () => {
    window.removeEventListener('auth:logout', handleForceLogout);
  };
}, []);
```

---

## 6. Security Requirements

### 6.1 Password Security

| Requirement | Value | Rationale |
|-------------|-------|-----------|
| Minimum length | 8 characters | NIST recommendation |
| Maximum length | 72 characters | bcrypt limit |
| Complexity | 1 upper, 1 lower, 1 number, 1 special | Reduce brute force risk |
| Hashing algorithm | bcrypt | Industry standard |
| Cost factor | 12 rounds | ~250ms hash time |
| Password history | Last 5 passwords | Prevent reuse |

**bcrypt Implementation:**

```typescript
// src/auth/auth.service.ts

import * as bcrypt from 'bcrypt';

const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
```

### 6.2 JWT Configuration

| Setting | Value | Rationale |
|---------|-------|-----------|
| Access token expiry | 15 minutes | Minimize exposure window |
| Refresh token expiry | 7 days (30 if rememberMe) | Balance UX and security |
| Algorithm | RS256 | Asymmetric for microservices |
| Issuer | `whereto.app` | Validate token origin |
| Audience | `whereto-api` | Validate intended recipient |

**JWT Payload:**

```typescript
interface JwtAccessPayload {
  sub: string;        // User ID
  email: string;
  role: UserRole;
  iat: number;        // Issued at
  exp: number;        // Expiration
  iss: string;        // Issuer
  aud: string;        // Audience
}

interface JwtRefreshPayload {
  sub: string;        // User ID
  family: string;     // Token family for rotation
  iat: number;
  exp: number;
}
```

### 6.3 Rate Limiting

| Endpoint | Limit | Window | Rationale |
|----------|-------|--------|-----------|
| POST /auth/login | 5 requests | 15 minutes | Prevent brute force |
| POST /auth/register/* | 5 requests | 1 minute | Prevent spam signups |
| POST /auth/forgot-password | 3 requests | 1 hour | Prevent email spam |
| POST /auth/resend-verification | 3 requests | 1 hour | Prevent email spam |
| POST /auth/refresh | 30 requests | 1 minute | Allow reasonable refresh |
| GET /auth/me | 60 requests | 1 minute | Allow frequent polling |

**Implementation (NestJS):**

```typescript
// src/auth/auth.module.ts

import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1000,     // 1 second
        limit: 3,      // 3 requests
      },
      {
        name: 'medium',
        ttl: 60000,    // 1 minute
        limit: 60,     // 60 requests
      },
      {
        name: 'long',
        ttl: 3600000,  // 1 hour
        limit: 100,    // 100 requests
      },
    ]),
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AuthModule {}
```

### 6.4 CSRF Protection

Since using httpOnly cookies with `sameSite: 'strict'`:

1. **Primary Protection:** `sameSite: 'strict'` prevents cross-origin cookie sending
2. **Secondary Protection:** Origin header validation
3. **Additional Measure:** Custom header requirement for mutations

```typescript
// Validate origin header for state-changing requests
const validateOrigin = (req: Request): boolean => {
  const origin = req.headers.origin;
  const allowedOrigins = [
    'https://whereto.app',
    'https://www.whereto.app',
    process.env.NODE_ENV === 'development' && 'http://localhost:5173',
  ].filter(Boolean);

  return allowedOrigins.includes(origin);
};
```

### 6.5 Security Headers

```typescript
// Helmet middleware configuration
import helmet from 'helmet';

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'https://api.whereto.app'],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));
```

### 6.6 Token Rotation (Refresh Token)

Prevents refresh token theft:

```typescript
// When refresh token is used:
// 1. Check if token exists and is not revoked
// 2. Check if token family has been compromised (reuse detection)
// 3. Issue new refresh token with same family
// 4. Revoke old refresh token
// 5. If reuse detected, revoke entire family

async refresh(oldToken: string): Promise<TokenPair> {
  const storedToken = await this.findRefreshToken(oldToken);

  if (!storedToken) {
    throw new UnauthorizedException('Invalid refresh token');
  }

  if (storedToken.revokedAt) {
    // Token reuse detected - revoke entire family
    await this.revokeTokenFamily(storedToken.family);
    throw new UnauthorizedException('Token reuse detected');
  }

  // Revoke current token
  await this.revokeToken(storedToken.id);

  // Issue new tokens
  return this.issueTokens(storedToken.userId, storedToken.family);
}
```

---

## 7. Acceptance Criteria

### 7.1 Consumer Registration

| ID | Criterion | Test |
|----|-----------|------|
| CR-1 | User can register with valid email, password, and name | Submit form with valid data, verify 201 response and email sent |
| CR-2 | Registration fails with duplicate email | Submit with existing email, verify 409 EMAIL_ALREADY_EXISTS |
| CR-3 | Registration fails with weak password | Submit with "password1", verify 400 VALIDATION_ERROR |
| CR-4 | Registration fails with invalid email format | Submit with "notanemail", verify 400 VALIDATION_ERROR |
| CR-5 | User receives verification email within 60 seconds | Register, check email delivery time |
| CR-6 | Phone number validation enforces E.164 format | Submit with "5551234", verify validation error |
| CR-7 | Rate limiting blocks after 5 registrations per minute | Submit 6 registrations, verify 429 on 6th |

### 7.2 Provider Registration

| ID | Criterion | Test |
|----|-----------|------|
| PR-1 | Provider can register with business information | Submit with business fields, verify provider profile created |
| PR-2 | Provider status is PENDING_APPROVAL after registration | Register, verify providerProfile.status === 'PENDING_APPROVAL' |
| PR-3 | At least one category must be selected | Submit without categories, verify 400 VALIDATION_ERROR |
| PR-4 | Invalid category codes are rejected | Submit with category "INVALID", verify 400 INVALID_CATEGORY |
| PR-5 | Business name is required and 2-100 chars | Submit without businessName, verify validation error |

### 7.3 Login

| ID | Criterion | Test |
|----|-----------|------|
| LG-1 | Valid credentials return user data and set cookies | Login with valid creds, verify response and cookies |
| LG-2 | Invalid password returns 401 INVALID_CREDENTIALS | Login with wrong password, verify 401 |
| LG-3 | Non-existent email returns 401 INVALID_CREDENTIALS | Login with unknown email, verify 401 (same error for security) |
| LG-4 | Unverified email returns 401 EMAIL_NOT_VERIFIED | Create user without verifying, login, verify 401 |
| LG-5 | Suspended account returns 403 ACCOUNT_SUSPENDED | Suspend user, attempt login, verify 403 |
| LG-6 | Rate limiting blocks after 5 attempts in 15 minutes | Make 6 login attempts, verify 429 on 6th |
| LG-7 | Remember me extends refresh token to 30 days | Login with rememberMe=true, verify cookie maxAge |
| LG-8 | Last login timestamp is updated | Login, verify lastLoginAt is updated |

### 7.4 Token Refresh

| ID | Criterion | Test |
|----|-----------|------|
| TR-1 | Valid refresh token issues new token pair | Call /refresh with valid token, verify new cookies set |
| TR-2 | Expired refresh token returns 401 | Wait for expiry or mock, verify 401 |
| TR-3 | Revoked refresh token returns 401 | Logout, try to use old token, verify 401 |
| TR-4 | Token reuse revokes entire family | Use same refresh token twice, verify both fail |
| TR-5 | Old refresh token is invalidated after use | Refresh, try old token, verify 401 |

### 7.5 Logout

| ID | Criterion | Test |
|----|-----------|------|
| LO-1 | Logout clears auth cookies | Logout, verify cookies cleared |
| LO-2 | Refresh token is revoked in database | Logout, verify token marked as revoked |
| LO-3 | Subsequent API calls fail with 401 | Logout, call /me, verify 401 |

### 7.6 Password Reset

| ID | Criterion | Test |
|----|-----------|------|
| PW-1 | Forgot password sends email for valid address | Submit valid email, verify email sent |
| PW-2 | Forgot password returns 200 for non-existent email | Submit unknown email, verify 200 (no enumeration) |
| PW-3 | Reset token expires after 1 hour | Create token, wait 1 hour, verify token invalid |
| PW-4 | Valid reset token allows password change | Use valid token, verify password updated |
| PW-5 | Used reset token cannot be reused | Reset password, try same token again, verify 400 |
| PW-6 | Password reset revokes all sessions | Reset password, verify all refresh tokens revoked |
| PW-7 | Rate limiting blocks after 3 requests per hour | Submit 4 forgot-password requests, verify 429 on 4th |

### 7.7 Email Verification

| ID | Criterion | Test |
|----|-----------|------|
| EV-1 | Valid verification token activates account | Click link, verify user.status === 'ACTIVE' |
| EV-2 | Expired verification token returns 400 | Wait for expiry, verify 400 INVALID_TOKEN |
| EV-3 | Already verified email returns 400 | Try to verify again, verify 400 EMAIL_ALREADY_VERIFIED |
| EV-4 | User can request new verification email | Call /resend-verification, verify new email sent |
| EV-5 | Resend verification rate limited to 3 per hour | Send 4 requests, verify 429 on 4th |

### 7.8 Frontend Components

| ID | Criterion | Test |
|----|-----------|------|
| FE-1 | Login form shows validation errors | Submit empty form, verify error messages shown |
| FE-2 | Password strength indicator updates in real-time | Type password, verify indicator changes |
| FE-3 | Protected routes redirect to login | Access /dashboard without auth, verify redirect |
| FE-4 | Auth state persists across page refresh | Login, refresh page, verify still authenticated |
| FE-5 | Auto-refresh happens before token expiry | Wait 14 minutes, verify new token issued |
| FE-6 | Role-based routes restrict access | Consumer accesses provider route, verify redirect |
| FE-7 | Logout clears state and redirects | Click logout, verify redirect to login |

### 7.9 Security

| ID | Criterion | Test |
|----|-----------|------|
| SE-1 | Passwords are hashed with bcrypt (12 rounds) | Check database, verify hash format |
| SE-2 | Cookies are httpOnly and secure | Inspect cookies, verify flags |
| SE-3 | CORS only allows whitelisted origins | Request from unauthorized origin, verify blocked |
| SE-4 | SQL injection is prevented | Attempt SQL injection in email field, verify escaped |
| SE-5 | XSS is prevented | Attempt script injection, verify sanitized |
| SE-6 | Timing attacks are mitigated | Compare response times for valid vs invalid emails, verify similar |

---

## Appendix A: Environment Variables

```bash
# .env.example

# Database
DATABASE_URL="postgresql://user:password@localhost:5432/whereto?schema=public"

# JWT
JWT_ACCESS_SECRET="generate-secure-random-secret-at-least-32-chars"
JWT_REFRESH_SECRET="generate-different-secure-random-secret"
JWT_ACCESS_EXPIRES_IN="15m"
JWT_REFRESH_EXPIRES_IN="7d"

# Application
NODE_ENV="development"
API_URL="http://localhost:3000"
FRONTEND_URL="http://localhost:5173"

# Email (SendGrid)
SENDGRID_API_KEY="SG.xxxxx"
EMAIL_FROM="noreply@whereto.app"

# Rate Limiting (Redis)
REDIS_URL="redis://localhost:6379"
```

---

## Appendix B: Database Migrations

```bash
# Generate migration
npx prisma migrate dev --name init_auth

# Apply migration to production
npx prisma migrate deploy

# Generate Prisma client
npx prisma generate
```

---

## Appendix C: Testing Checklist

```markdown
## Manual Testing Checklist

### Registration
- [ ] Consumer registration with all fields
- [ ] Consumer registration with minimum fields
- [ ] Provider registration with all fields
- [ ] Duplicate email rejection
- [ ] Weak password rejection
- [ ] Invalid phone format rejection
- [ ] Rate limiting enforcement

### Login
- [ ] Successful login (consumer)
- [ ] Successful login (provider)
- [ ] Wrong password
- [ ] Non-existent email
- [ ] Unverified email
- [ ] Suspended account
- [ ] Remember me functionality
- [ ] Rate limiting enforcement

### Password Reset
- [ ] Request reset email
- [ ] Reset with valid token
- [ ] Reset with expired token
- [ ] Reset with used token
- [ ] Session invalidation after reset

### Email Verification
- [ ] Verify with valid token
- [ ] Verify with expired token
- [ ] Resend verification email
- [ ] Rate limiting on resend

### Session Management
- [ ] Token refresh before expiry
- [ ] Logout clears cookies
- [ ] Protected route access
- [ ] Role-based access control
```

---

*Specification Version: 1.0*
*Last Updated: February 4, 2026*
*Author: Claude (Opus 4.5)*
