# Whereto - Notifications Domain Technical Specification

> Implementation-ready specification for the notification system powering booking confirmations, reminders, and engagement communications.

**Version:** 1.0
**Date:** February 4, 2026
**Status:** Implementation Ready

---

## Table of Contents

1. [Overview](#overview)
2. [Database Schema](#database-schema)
3. [Notification Types](#notification-types)
4. [API Endpoints](#api-endpoints)
5. [SMS Implementation (Twilio)](#sms-implementation-twilio)
6. [Email Implementation (Resend)](#email-implementation-resend)
7. [Push Notifications (Web Push)](#push-notifications-web-push)
8. [Scheduling System](#scheduling-system)
9. [Frontend Components](#frontend-components)
10. [Message Templates](#message-templates)
11. [Acceptance Criteria](#acceptance-criteria)
12. [Implementation Checklist](#implementation-checklist)

---

## Overview

### Why Notifications Matter

- **SMS reminders reduce no-shows by 38%** (industry benchmark)
- **90%+ SMS open rate** within 3 minutes
- **Push notifications retain 46% more users** beyond 11 sessions
- **Email provides audit trail** and detailed information

### Design Principles

1. **Multi-channel delivery** - SMS for urgency, email for detail, push for engagement
2. **User preferences respected** - Granular opt-in/opt-out controls
3. **Reliable delivery** - Retry logic, fallback channels, delivery tracking
4. **Cost-conscious** - Batch processing, template optimization, channel selection

### Notification Flow

```
Trigger Event (booking, time-based, etc.)
    |
    v
+-------------------+
| Notification      |
| Service           |
+-------------------+
    |
    +---> Check user preferences
    |
    +---> Select channels (SMS, Email, Push)
    |
    +---> Queue jobs per channel
    |
    v
+-------------------+     +-------------------+
| Job Queue         |---->| Worker Processes  |
| (BullMQ + Redis)  |     | (per channel)     |
+-------------------+     +-------------------+
    |
    +---> Twilio (SMS)
    +---> Resend (Email)
    +---> Web Push (PWA)
    |
    v
+-------------------+
| Delivery Webhooks |
| Status Updates    |
+-------------------+
    |
    v
+-------------------+
| NotificationLog   |
| (audit trail)     |
+-------------------+
```

---

## Database Schema

### Prisma Schema

```prisma
// ============================================
// NOTIFICATION DOMAIN
// ============================================

enum NotificationType {
  // Booking lifecycle
  BOOKING_CONFIRMED
  BOOKING_CANCELLED
  BOOKING_RESCHEDULED
  REMINDER_24H
  REMINDER_1H

  // Provider notifications
  NEW_BOOKING
  BOOKING_CANCELLED_PROVIDER
  PAYMENT_RECEIVED

  // Engagement
  REVIEW_REQUEST
  WELCOME
  PROMOTIONAL

  // System
  PASSWORD_RESET
  EMAIL_VERIFICATION
  ACCOUNT_UPDATE
}

enum NotificationChannel {
  SMS
  EMAIL
  PUSH
  IN_APP
}

enum NotificationStatus {
  PENDING
  QUEUED
  SENT
  DELIVERED
  FAILED
  BOUNCED
  UNSUBSCRIBED
}

enum NotificationPriority {
  LOW       // Promotional, can be batched
  NORMAL    // Standard notifications
  HIGH      // Reminders, confirmations
  CRITICAL  // Password reset, security
}

// Main notification record
model Notification {
  id            String               @id @default(cuid())

  // Recipient
  userId        String
  user          User                 @relation(fields: [userId], references: [id], onDelete: Cascade)

  // Content
  type          NotificationType
  title         String
  body          String
  data          Json?                // Additional payload (bookingId, etc.)

  // Delivery
  channels      NotificationChannel[]
  priority      NotificationPriority @default(NORMAL)

  // Scheduling
  scheduledFor  DateTime?            // null = send immediately
  expiresAt     DateTime?            // Don't send after this time

  // Status
  status        NotificationStatus   @default(PENDING)
  readAt        DateTime?

  // Relations
  logs          NotificationLog[]
  booking       Booking?             @relation(fields: [bookingId], references: [id])
  bookingId     String?

  // Timestamps
  createdAt     DateTime             @default(now())
  updatedAt     DateTime             @updatedAt

  @@index([userId, status])
  @@index([userId, createdAt])
  @@index([scheduledFor])
  @@index([type])
  @@index([bookingId])
}

// Delivery attempt tracking
model NotificationLog {
  id              String             @id @default(cuid())

  notificationId  String
  notification    Notification       @relation(fields: [notificationId], references: [id], onDelete: Cascade)

  // Delivery details
  channel         NotificationChannel
  status          NotificationStatus

  // Provider response
  providerId      String?            // Twilio SID, Resend ID, etc.
  providerStatus  String?            // Provider-specific status

  // Error handling
  errorCode       String?
  errorMessage    String?

  // Metadata
  sentAt          DateTime?
  deliveredAt     DateTime?

  // Cost tracking (for SMS)
  costInCents     Int?

  createdAt       DateTime           @default(now())

  @@index([notificationId])
  @@index([channel, status])
  @@index([createdAt])
}

// User notification preferences
model NotificationPreference {
  id              String              @id @default(cuid())

  userId          String              @unique
  user            User                @relation(fields: [userId], references: [id], onDelete: Cascade)

  // Channel preferences
  smsEnabled      Boolean             @default(true)
  emailEnabled    Boolean             @default(true)
  pushEnabled     Boolean             @default(true)

  // Type preferences (opt-out list)
  disabledTypes   NotificationType[]  @default([])

  // Quiet hours
  quietHoursStart String?             // "22:00" (local time)
  quietHoursEnd   String?             // "08:00" (local time)
  timezone        String              @default("America/New_York")

  // Contact preferences
  preferredPhone  String?             // Override user.phone for SMS
  preferredEmail  String?             // Override user.email for Email

  // Frequency limits
  maxSmsPerDay    Int                 @default(10)
  maxPushPerDay   Int                 @default(20)

  createdAt       DateTime            @default(now())
  updatedAt       DateTime            @updatedAt
}

// Push subscription storage (Web Push)
model PushSubscription {
  id              String   @id @default(cuid())

  userId          String
  user            User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  // Web Push subscription object
  endpoint        String   @unique
  p256dh          String   // Public key
  auth            String   // Auth secret

  // Device info
  userAgent       String?
  deviceType      String?  // "mobile", "desktop", "tablet"

  // Status
  isActive        Boolean  @default(true)
  lastUsed        DateTime @default(now())
  failureCount    Int      @default(0)

  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@index([userId])
  @@index([isActive])
}

// Scheduled job tracking (for reminder jobs)
model ScheduledNotificationJob {
  id              String            @id @default(cuid())

  // Job identification
  jobId           String            @unique  // BullMQ job ID
  jobType         NotificationType

  // Related entities
  bookingId       String?
  booking         Booking?          @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  userId          String
  user            User              @relation(fields: [userId], references: [id], onDelete: Cascade)

  // Scheduling
  scheduledFor    DateTime

  // Status
  status          String            @default("scheduled") // scheduled, completed, cancelled
  completedAt     DateTime?
  cancelledAt     DateTime?

  createdAt       DateTime          @default(now())

  @@index([bookingId])
  @@index([userId])
  @@index([scheduledFor])
  @@index([status])
}

// Add relations to User model
model User {
  // ... existing fields ...

  notifications           Notification[]
  notificationPreference  NotificationPreference?
  pushSubscriptions       PushSubscription[]
  scheduledJobs           ScheduledNotificationJob[]
}

// Add relation to Booking model
model Booking {
  // ... existing fields ...

  notifications    Notification[]
  scheduledJobs    ScheduledNotificationJob[]
}
```

### Database Indexes for Performance

```sql
-- Composite index for fetching user's unread notifications
CREATE INDEX idx_notification_user_unread
ON "Notification" ("userId", "status", "createdAt" DESC)
WHERE "readAt" IS NULL;

-- Index for scheduled job processing
CREATE INDEX idx_notification_scheduled
ON "Notification" ("scheduledFor", "status")
WHERE "status" = 'PENDING' AND "scheduledFor" IS NOT NULL;

-- Index for delivery log aggregation
CREATE INDEX idx_notification_log_daily
ON "NotificationLog" (DATE("createdAt"), "channel", "status");
```

---

## Notification Types

### Complete Notification Matrix

| Type | Trigger | Channels | Consumer | Provider | Delay |
|------|---------|----------|----------|----------|-------|
| `BOOKING_CONFIRMED` | Booking created | SMS, Email | Yes | No | Immediate |
| `NEW_BOOKING` | Booking created | SMS, Push | No | Yes | Immediate |
| `REMINDER_24H` | 24h before booking | SMS | Yes | No | Scheduled |
| `REMINDER_1H` | 1h before booking | SMS, Push | Yes | No | Scheduled |
| `BOOKING_CANCELLED` | Booking cancelled | SMS, Email | Yes | Yes | Immediate |
| `BOOKING_RESCHEDULED` | Booking rescheduled | SMS, Email | Yes | Yes | Immediate |
| `REVIEW_REQUEST` | 2h after service ends | Email, Push | Yes | No | Scheduled |
| `PAYMENT_RECEIVED` | Payment confirmed | Email | No | Yes | Immediate |
| `WELCOME` | User registration | Email | Yes | No | Immediate |
| `PASSWORD_RESET` | Reset requested | Email | Yes | No | Immediate |

### Notification Priority Rules

```typescript
const PRIORITY_MAP: Record<NotificationType, NotificationPriority> = {
  // Critical - Always send, bypass quiet hours
  PASSWORD_RESET: 'CRITICAL',
  EMAIL_VERIFICATION: 'CRITICAL',

  // High - Important, respect quiet hours
  BOOKING_CONFIRMED: 'HIGH',
  BOOKING_CANCELLED: 'HIGH',
  BOOKING_RESCHEDULED: 'HIGH',
  NEW_BOOKING: 'HIGH',
  REMINDER_1H: 'HIGH',

  // Normal - Standard delivery
  REMINDER_24H: 'NORMAL',
  PAYMENT_RECEIVED: 'NORMAL',
  REVIEW_REQUEST: 'NORMAL',
  WELCOME: 'NORMAL',

  // Low - Can be batched/delayed
  PROMOTIONAL: 'LOW',
  ACCOUNT_UPDATE: 'LOW',
};
```

---

## API Endpoints

### Notification Endpoints

```typescript
// ============================================
// NOTIFICATION ROUTES
// ============================================

// GET /api/notifications
// Get user's notifications with pagination and filtering
interface GetNotificationsRequest {
  query: {
    page?: number;         // Default: 1
    limit?: number;        // Default: 20, Max: 100
    status?: 'unread' | 'read' | 'all';  // Default: 'all'
    type?: NotificationType;
  };
}

interface GetNotificationsResponse {
  notifications: {
    id: string;
    type: NotificationType;
    title: string;
    body: string;
    data: Record<string, any> | null;
    readAt: string | null;
    createdAt: string;
  }[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  unreadCount: number;
}

// PUT /api/notifications/:id/read
// Mark a single notification as read
interface MarkReadResponse {
  success: boolean;
  notification: {
    id: string;
    readAt: string;
  };
}

// PUT /api/notifications/read-all
// Mark all notifications as read
interface MarkAllReadResponse {
  success: boolean;
  updatedCount: number;
}

// DELETE /api/notifications/:id
// Delete a notification (soft delete or hide)
interface DeleteNotificationResponse {
  success: boolean;
}
```

### Notification Preferences Endpoints

```typescript
// GET /api/notification-preferences
// Get user's notification preferences
interface GetPreferencesResponse {
  smsEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  disabledTypes: NotificationType[];
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  timezone: string;
}

// PUT /api/notification-preferences
// Update notification preferences
interface UpdatePreferencesRequest {
  body: {
    smsEnabled?: boolean;
    emailEnabled?: boolean;
    pushEnabled?: boolean;
    disabledTypes?: NotificationType[];
    quietHoursStart?: string | null;
    quietHoursEnd?: string | null;
    timezone?: string;
  };
}

interface UpdatePreferencesResponse {
  success: boolean;
  preferences: GetPreferencesResponse;
}
```

### Push Subscription Endpoints

```typescript
// POST /api/push-subscriptions
// Register a push subscription
interface RegisterPushRequest {
  body: {
    subscription: {
      endpoint: string;
      keys: {
        p256dh: string;
        auth: string;
      };
    };
    deviceType?: 'mobile' | 'desktop' | 'tablet';
  };
}

interface RegisterPushResponse {
  success: boolean;
  subscriptionId: string;
}

// DELETE /api/push-subscriptions/:id
// Unregister a push subscription
interface UnregisterPushResponse {
  success: boolean;
}
```

### Admin Endpoints

```typescript
// POST /api/admin/notifications/test-sms
// Test SMS delivery (admin only)
interface TestSmsRequest {
  body: {
    phoneNumber: string;
    message: string;
  };
}

interface TestSmsResponse {
  success: boolean;
  messageId: string;
  status: string;
}

// GET /api/admin/notifications/stats
// Get notification statistics
interface NotificationStatsResponse {
  period: string; // "last_7_days", "last_30_days"
  totals: {
    sent: number;
    delivered: number;
    failed: number;
  };
  byChannel: {
    sms: { sent: number; delivered: number; failed: number; cost: number };
    email: { sent: number; delivered: number; failed: number };
    push: { sent: number; delivered: number; failed: number };
  };
  byType: Record<NotificationType, number>;
}
```

### API Route Implementation

```typescript
// src/routes/notifications.ts
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';

const router = Router();

// Get notifications with pagination
router.get(
  '/',
  requireAuth,
  validateRequest({
    query: z.object({
      page: z.coerce.number().int().positive().default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      status: z.enum(['unread', 'read', 'all']).default('all'),
      type: z.nativeEnum(NotificationType).optional(),
    }),
  }),
  async (req, res) => {
    const { page, limit, status, type } = req.query;
    const userId = req.user.id;

    const where: any = { userId };

    if (status === 'unread') {
      where.readAt = null;
    } else if (status === 'read') {
      where.readAt = { not: null };
    }

    if (type) {
      where.type = type;
    }

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          data: true,
          readAt: true,
          createdAt: true,
        },
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({
        where: { userId, readAt: null },
      }),
    ]);

    res.json({
      notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      unreadCount,
    });
  }
);

// Mark single notification as read
router.put(
  '/:id/read',
  requireAuth,
  async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    const notification = await prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });

    if (notification.count === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    res.json({
      success: true,
      notification: { id, readAt: new Date().toISOString() },
    });
  }
);

// Mark all as read
router.put(
  '/read-all',
  requireAuth,
  async (req, res) => {
    const userId = req.user.id;

    const result = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });

    res.json({
      success: true,
      updatedCount: result.count,
    });
  }
);

export default router;
```

---

## SMS Implementation (Twilio)

### Twilio Configuration

```typescript
// src/config/twilio.ts
import twilio from 'twilio';

export const twilioConfig = {
  accountSid: process.env.TWILIO_ACCOUNT_SID!,
  authToken: process.env.TWILIO_AUTH_TOKEN!,
  fromNumber: process.env.TWILIO_PHONE_NUMBER!, // e.g., "+14155551234"
  messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID, // Optional
  statusCallbackUrl: `${process.env.API_URL}/webhooks/twilio/status`,
};

export const twilioClient = twilio(
  twilioConfig.accountSid,
  twilioConfig.authToken
);

// Pricing estimates (US)
export const SMS_COST_ESTIMATE = {
  US: 0.0079, // $0.0079 per segment
  CA: 0.0085,
  UK: 0.0420,
  DEFAULT: 0.05,
};
```

### SMS Service Implementation

```typescript
// src/services/sms.service.ts
import { twilioClient, twilioConfig, SMS_COST_ESTIMATE } from '../config/twilio';
import { prisma } from '../lib/prisma';
import { parsePhoneNumber, isValidPhoneNumber } from 'libphonenumber-js';
import { logger } from '../lib/logger';

interface SendSmsParams {
  to: string;
  body: string;
  notificationId: string;
}

interface SmsResult {
  success: boolean;
  messageId?: string;
  error?: string;
  segments?: number;
  estimatedCost?: number;
}

export class SmsService {
  /**
   * Format and validate phone number to E.164
   */
  static formatPhoneNumber(phone: string, defaultCountry: string = 'US'): string | null {
    try {
      if (!isValidPhoneNumber(phone, defaultCountry as any)) {
        return null;
      }

      const parsed = parsePhoneNumber(phone, defaultCountry as any);
      return parsed.format('E.164'); // e.g., "+14155551234"
    } catch (error) {
      logger.error('Phone number parsing error', { phone, error });
      return null;
    }
  }

  /**
   * Calculate SMS segments (160 chars for GSM-7, 70 for Unicode)
   */
  static calculateSegments(message: string): number {
    // Check if message contains non-GSM characters
    const gsm7Regex = /^[\x00-\x7F\u00A3\u00A5\u00E8\u00E9\u00F9\u00EC\u00F2\u00C7\u00D8\u00F8\u00C5\u00E5\u0394\u03A6\u0393\u039B\u03A9\u03A0\u03A8\u03A3\u0398\u039E\u00C6\u00E6\u00DF\u00C9\u00A4\u00A1\u00C4\u00D6\u00D1\u00DC\u00A7\u00BF\u00E4\u00F6\u00F1\u00FC\u00E0]*$/;
    const isGsm7 = gsm7Regex.test(message);

    const charsPerSegment = isGsm7 ? 160 : 70;
    const multipartCharsPerSegment = isGsm7 ? 153 : 67;

    if (message.length <= charsPerSegment) {
      return 1;
    }

    return Math.ceil(message.length / multipartCharsPerSegment);
  }

  /**
   * Send SMS via Twilio
   */
  static async send(params: SendSmsParams): Promise<SmsResult> {
    const { to, body, notificationId } = params;

    // Format phone number
    const formattedPhone = this.formatPhoneNumber(to);
    if (!formattedPhone) {
      return {
        success: false,
        error: 'Invalid phone number format',
      };
    }

    // Calculate segments for cost estimation
    const segments = this.calculateSegments(body);
    const estimatedCost = Math.round(segments * SMS_COST_ESTIMATE.US * 100); // cents

    try {
      const message = await twilioClient.messages.create({
        to: formattedPhone,
        from: twilioConfig.fromNumber,
        body,
        statusCallback: `${twilioConfig.statusCallbackUrl}?notificationId=${notificationId}`,
      });

      logger.info('SMS sent', {
        notificationId,
        messageId: message.sid,
        to: formattedPhone,
        segments,
      });

      return {
        success: true,
        messageId: message.sid,
        segments,
        estimatedCost,
      };
    } catch (error: any) {
      logger.error('SMS send failed', {
        notificationId,
        to: formattedPhone,
        error: error.message,
        code: error.code,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Handle Twilio status webhook
   */
  static async handleStatusCallback(
    messageSid: string,
    status: string,
    notificationId: string,
    errorCode?: string,
    errorMessage?: string
  ): Promise<void> {
    // Map Twilio status to our status
    const statusMap: Record<string, string> = {
      queued: 'QUEUED',
      sent: 'SENT',
      delivered: 'DELIVERED',
      undelivered: 'FAILED',
      failed: 'FAILED',
    };

    const mappedStatus = statusMap[status] || 'PENDING';

    await prisma.notificationLog.updateMany({
      where: {
        providerId: messageSid,
      },
      data: {
        status: mappedStatus as any,
        providerStatus: status,
        deliveredAt: status === 'delivered' ? new Date() : undefined,
        errorCode,
        errorMessage,
      },
    });

    // Update main notification if delivered or failed
    if (status === 'delivered' || status === 'failed' || status === 'undelivered') {
      await prisma.notification.update({
        where: { id: notificationId },
        data: {
          status: mappedStatus as any,
        },
      });
    }

    logger.info('SMS status updated', { messageSid, status, notificationId });
  }
}
```

### Twilio Webhook Handler

```typescript
// src/routes/webhooks/twilio.ts
import { Router } from 'express';
import twilio from 'twilio';
import { SmsService } from '../../services/sms.service';
import { logger } from '../../lib/logger';

const router = Router();

// Validate Twilio signature
const validateTwilioRequest = (req: any, res: any, next: any) => {
  const signature = req.headers['x-twilio-signature'];
  const url = `${process.env.API_URL}${req.originalUrl}`;

  const isValid = twilio.validateRequest(
    process.env.TWILIO_AUTH_TOKEN!,
    signature as string,
    url,
    req.body
  );

  if (!isValid) {
    logger.warn('Invalid Twilio signature', { url });
    return res.status(403).send('Forbidden');
  }

  next();
};

router.post(
  '/status',
  validateTwilioRequest,
  async (req, res) => {
    const {
      MessageSid,
      MessageStatus,
      ErrorCode,
      ErrorMessage,
    } = req.body;

    const notificationId = req.query.notificationId as string;

    await SmsService.handleStatusCallback(
      MessageSid,
      MessageStatus,
      notificationId,
      ErrorCode,
      ErrorMessage
    );

    res.status(200).send('OK');
  }
);

export default router;
```

### Cost Estimation Helper

```typescript
// src/utils/sms-cost.ts

interface SmsCostEstimate {
  segments: number;
  costPerSegment: number;
  totalCost: number;
  currency: string;
}

export function estimateSmsCost(
  message: string,
  country: string = 'US',
  quantity: number = 1
): SmsCostEstimate {
  const segments = SmsService.calculateSegments(message);

  const rates: Record<string, number> = {
    US: 0.0079,
    CA: 0.0085,
    GB: 0.0420,
    AU: 0.0600,
    DEFAULT: 0.0500,
  };

  const costPerSegment = rates[country] || rates.DEFAULT;

  return {
    segments,
    costPerSegment,
    totalCost: segments * costPerSegment * quantity,
    currency: 'USD',
  };
}

// Monthly cost estimation
export function estimateMonthlyCost(bookingsPerMonth: number): number {
  // Assume 3 SMS per booking (confirmation, 24h reminder, 1h reminder)
  const smsPerBooking = 3;
  const avgSegments = 1.2; // Most messages fit in 1-2 segments
  const costPerSegment = 0.0079;

  return bookingsPerMonth * smsPerBooking * avgSegments * costPerSegment;
}
```

---

## Email Implementation (Resend)

### Resend Configuration

```typescript
// src/config/resend.ts
import { Resend } from 'resend';

export const resendConfig = {
  apiKey: process.env.RESEND_API_KEY!,
  fromEmail: process.env.EMAIL_FROM || 'Whereto <notifications@whereto.app>',
  replyTo: process.env.EMAIL_REPLY_TO || 'support@whereto.app',
};

export const resend = new Resend(resendConfig.apiKey);
```

### Email Service Implementation

```typescript
// src/services/email.service.ts
import { resend, resendConfig } from '../config/resend';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { renderEmailTemplate, EmailTemplate } from '../templates/email';

interface SendEmailParams {
  to: string;
  subject: string;
  template: EmailTemplate;
  variables: Record<string, any>;
  notificationId: string;
  tags?: string[];
}

interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export class EmailService {
  /**
   * Send email via Resend
   */
  static async send(params: SendEmailParams): Promise<EmailResult> {
    const { to, subject, template, variables, notificationId, tags } = params;

    try {
      // Render HTML template
      const html = renderEmailTemplate(template, variables);

      const result = await resend.emails.send({
        from: resendConfig.fromEmail,
        to,
        subject,
        html,
        reply_to: resendConfig.replyTo,
        tags: tags?.map(name => ({ name, value: 'true' })),
        headers: {
          'X-Notification-Id': notificationId,
        },
      });

      if (result.error) {
        throw new Error(result.error.message);
      }

      logger.info('Email sent', {
        notificationId,
        messageId: result.data?.id,
        to,
        template,
      });

      return {
        success: true,
        messageId: result.data?.id,
      };
    } catch (error: any) {
      logger.error('Email send failed', {
        notificationId,
        to,
        template,
        error: error.message,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Handle Resend webhook
   */
  static async handleWebhook(event: any): Promise<void> {
    const { type, data } = event;

    const statusMap: Record<string, string> = {
      'email.sent': 'SENT',
      'email.delivered': 'DELIVERED',
      'email.bounced': 'BOUNCED',
      'email.complained': 'UNSUBSCRIBED',
    };

    const status = statusMap[type];
    if (!status) return;

    const notificationId = data.headers?.['X-Notification-Id'];
    if (!notificationId) return;

    await prisma.notificationLog.updateMany({
      where: {
        providerId: data.email_id,
      },
      data: {
        status: status as any,
        providerStatus: type,
        deliveredAt: type === 'email.delivered' ? new Date() : undefined,
      },
    });

    logger.info('Email status updated', { emailId: data.email_id, type });
  }
}
```

### Email Templates

```typescript
// src/templates/email/index.ts
import { readFileSync } from 'fs';
import { join } from 'path';
import Handlebars from 'handlebars';

export type EmailTemplate =
  | 'booking-confirmed'
  | 'booking-cancelled'
  | 'booking-rescheduled'
  | 'review-request'
  | 'payment-received'
  | 'welcome'
  | 'password-reset';

// Pre-compile templates
const templates: Record<EmailTemplate, HandlebarsTemplateDelegate> = {} as any;

const templateNames: EmailTemplate[] = [
  'booking-confirmed',
  'booking-cancelled',
  'booking-rescheduled',
  'review-request',
  'payment-received',
  'welcome',
  'password-reset',
];

// Load and compile templates on startup
templateNames.forEach(name => {
  const path = join(__dirname, `${name}.hbs`);
  const source = readFileSync(path, 'utf-8');
  templates[name] = Handlebars.compile(source);
});

// Register common helpers
Handlebars.registerHelper('formatDate', (date: Date | string) => {
  return new Date(date).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
});

Handlebars.registerHelper('formatTime', (date: Date | string) => {
  return new Date(date).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
});

Handlebars.registerHelper('formatCurrency', (amount: number) => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount);
});

export function renderEmailTemplate(
  template: EmailTemplate,
  variables: Record<string, any>
): string {
  const compiledTemplate = templates[template];
  if (!compiledTemplate) {
    throw new Error(`Template not found: ${template}`);
  }

  return compiledTemplate({
    ...variables,
    year: new Date().getFullYear(),
    appUrl: process.env.APP_URL,
    supportEmail: 'support@whereto.app',
  });
}
```

### Sample Email Template (Booking Confirmed)

```handlebars
{{!-- src/templates/email/booking-confirmed.hbs --}}
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Booking Confirmed</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
    }
    .header {
      text-align: center;
      padding: 20px 0;
      border-bottom: 2px solid #10B981;
    }
    .logo {
      font-size: 28px;
      font-weight: bold;
      color: #10B981;
    }
    .confirmation-badge {
      background: #10B981;
      color: white;
      padding: 8px 16px;
      border-radius: 20px;
      display: inline-block;
      margin: 20px 0;
    }
    .booking-details {
      background: #f8f9fa;
      border-radius: 12px;
      padding: 24px;
      margin: 20px 0;
    }
    .detail-row {
      display: flex;
      justify-content: space-between;
      padding: 12px 0;
      border-bottom: 1px solid #e5e7eb;
    }
    .detail-row:last-child {
      border-bottom: none;
    }
    .detail-label {
      color: #6b7280;
      font-size: 14px;
    }
    .detail-value {
      font-weight: 600;
      text-align: right;
    }
    .cta-button {
      display: inline-block;
      background: #10B981;
      color: white;
      padding: 14px 28px;
      border-radius: 8px;
      text-decoration: none;
      font-weight: 600;
      margin: 20px 0;
    }
    .provider-info {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 16px;
      background: white;
      border-radius: 8px;
      margin-top: 16px;
    }
    .provider-avatar {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      object-fit: cover;
    }
    .footer {
      text-align: center;
      padding: 20px;
      color: #6b7280;
      font-size: 14px;
    }
    .add-to-calendar {
      margin: 20px 0;
    }
    .calendar-links a {
      margin: 0 8px;
      color: #10B981;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="logo">Whereto</div>
    <div class="confirmation-badge">Booking Confirmed</div>
  </div>

  <h1>Hi {{customerFirstName}},</h1>
  <p>Great news! Your booking has been confirmed. Here are the details:</p>

  <div class="booking-details">
    <div class="detail-row">
      <span class="detail-label">Service</span>
      <span class="detail-value">{{serviceName}}</span>
    </div>
    <div class="detail-row">
      <span class="detail-label">Date</span>
      <span class="detail-value">{{formatDate appointmentDate}}</span>
    </div>
    <div class="detail-row">
      <span class="detail-label">Time</span>
      <span class="detail-value">{{formatTime appointmentDate}}</span>
    </div>
    <div class="detail-row">
      <span class="detail-label">Duration</span>
      <span class="detail-value">{{duration}} minutes</span>
    </div>
    <div class="detail-row">
      <span class="detail-label">Price</span>
      <span class="detail-value">{{formatCurrency price}}</span>
    </div>

    <div class="provider-info">
      {{#if providerAvatar}}
      <img src="{{providerAvatar}}" alt="{{providerName}}" class="provider-avatar">
      {{/if}}
      <div>
        <div style="font-weight: 600;">{{providerName}}</div>
        <div style="color: #6b7280; font-size: 14px;">{{businessName}}</div>
      </div>
    </div>
  </div>

  {{#if address}}
  <div style="margin: 20px 0;">
    <strong>Location:</strong><br>
    {{address}}<br>
    <a href="https://maps.google.com/?q={{encodeURIComponent address}}" style="color: #10B981;">Get directions</a>
  </div>
  {{/if}}

  <div class="add-to-calendar">
    <p><strong>Add to your calendar:</strong></p>
    <div class="calendar-links">
      <a href="{{googleCalendarUrl}}">Google Calendar</a> |
      <a href="{{appleCalendarUrl}}">Apple Calendar</a> |
      <a href="{{outlookCalendarUrl}}">Outlook</a>
    </div>
  </div>

  <div style="text-align: center;">
    <a href="{{appUrl}}/bookings/{{bookingId}}" class="cta-button">
      View Booking Details
    </a>
  </div>

  <p style="color: #6b7280; font-size: 14px;">
    Need to make changes? You can reschedule or cancel your booking up to 24 hours before your appointment.
  </p>

  <div class="footer">
    <p>
      Questions? Reply to this email or contact us at
      <a href="mailto:{{supportEmail}}">{{supportEmail}}</a>
    </p>
    <p style="font-size: 12px;">
      {{year}} Whereto. All rights reserved.<br>
      <a href="{{appUrl}}/unsubscribe?token={{unsubscribeToken}}" style="color: #6b7280;">Unsubscribe</a>
    </p>
  </div>
</body>
</html>
```

---

## Push Notifications (Web Push)

### Web Push Configuration

```typescript
// src/config/webpush.ts
import webpush from 'web-push';

export const webPushConfig = {
  publicKey: process.env.VAPID_PUBLIC_KEY!,
  privateKey: process.env.VAPID_PRIVATE_KEY!,
  subject: process.env.VAPID_SUBJECT || 'mailto:support@whereto.app',
};

webpush.setVapidDetails(
  webPushConfig.subject,
  webPushConfig.publicKey,
  webPushConfig.privateKey
);

export { webpush };

// Generate VAPID keys (run once):
// npx web-push generate-vapid-keys
```

### Push Notification Service

```typescript
// src/services/push.service.ts
import { webpush } from '../config/webpush';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';

interface PushPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  data?: Record<string, any>;
  actions?: Array<{
    action: string;
    title: string;
    icon?: string;
  }>;
  tag?: string;
  renotify?: boolean;
  requireInteraction?: boolean;
}

interface SendPushParams {
  userId: string;
  payload: PushPayload;
  notificationId: string;
}

interface PushResult {
  success: boolean;
  sent: number;
  failed: number;
  errors?: string[];
}

export class PushService {
  /**
   * Send push notification to all user's subscriptions
   */
  static async send(params: SendPushParams): Promise<PushResult> {
    const { userId, payload, notificationId } = params;

    // Get active subscriptions
    const subscriptions = await prisma.pushSubscription.findMany({
      where: {
        userId,
        isActive: true,
        failureCount: { lt: 3 }, // Skip subscriptions that failed 3+ times
      },
    });

    if (subscriptions.length === 0) {
      logger.info('No active push subscriptions', { userId });
      return { success: true, sent: 0, failed: 0 };
    }

    const results = await Promise.allSettled(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: {
                p256dh: subscription.p256dh,
                auth: subscription.auth,
              },
            },
            JSON.stringify(payload),
            {
              TTL: 60 * 60, // 1 hour TTL
              urgency: 'high',
            }
          );

          // Update last used timestamp
          await prisma.pushSubscription.update({
            where: { id: subscription.id },
            data: { lastUsed: new Date(), failureCount: 0 },
          });

          return { success: true, subscriptionId: subscription.id };
        } catch (error: any) {
          // Handle subscription expiration (410 Gone)
          if (error.statusCode === 410) {
            await prisma.pushSubscription.update({
              where: { id: subscription.id },
              data: { isActive: false },
            });
            logger.info('Push subscription expired', { subscriptionId: subscription.id });
          } else {
            // Increment failure count
            await prisma.pushSubscription.update({
              where: { id: subscription.id },
              data: { failureCount: { increment: 1 } },
            });
          }

          throw error;
        }
      })
    );

    const sent = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;
    const errors = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map(r => r.reason?.message);

    logger.info('Push notifications sent', {
      notificationId,
      userId,
      sent,
      failed,
    });

    return {
      success: sent > 0,
      sent,
      failed,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  /**
   * Register a push subscription
   */
  static async registerSubscription(
    userId: string,
    subscription: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
    },
    deviceInfo?: { userAgent?: string; deviceType?: string }
  ): Promise<string> {
    // Upsert subscription (endpoint is unique)
    const result = await prisma.pushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      update: {
        userId,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        isActive: true,
        failureCount: 0,
        lastUsed: new Date(),
        userAgent: deviceInfo?.userAgent,
        deviceType: deviceInfo?.deviceType,
      },
      create: {
        userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        userAgent: deviceInfo?.userAgent,
        deviceType: deviceInfo?.deviceType,
      },
    });

    return result.id;
  }

  /**
   * Unregister a push subscription
   */
  static async unregisterSubscription(endpoint: string): Promise<void> {
    await prisma.pushSubscription.updateMany({
      where: { endpoint },
      data: { isActive: false },
    });
  }
}
```

### Service Worker for PWA

```javascript
// public/sw.js (Service Worker)

// Push notification event handler
self.addEventListener('push', (event) => {
  if (!event.data) return;

  const payload = event.data.json();

  const options = {
    body: payload.body,
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/badge-72x72.png',
    data: payload.data,
    actions: payload.actions,
    tag: payload.tag,
    renotify: payload.renotify ?? true,
    requireInteraction: payload.requireInteraction ?? false,
    vibrate: [200, 100, 200],
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, options)
  );
});

// Notification click handler
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  let url = '/';

  // Route based on notification type
  if (data.bookingId) {
    url = `/bookings/${data.bookingId}`;
  } else if (data.url) {
    url = data.url;
  }

  // Handle action buttons
  if (event.action === 'view') {
    url = data.viewUrl || url;
  } else if (event.action === 'reschedule') {
    url = `/bookings/${data.bookingId}/reschedule`;
  }

  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((windowClients) => {
      // Focus existing window if available
      for (const client of windowClients) {
        if (client.url === url && 'focus' in client) {
          return client.focus();
        }
      }
      // Open new window
      if (clients.openWindow) {
        return clients.openWindow(url);
      }
    })
  );
});
```

### Frontend Push Subscription Hook

```typescript
// src/hooks/usePushNotifications.ts
import { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';

interface UsePushNotificationsReturn {
  isSupported: boolean;
  isSubscribed: boolean;
  permission: NotificationPermission;
  subscribe: () => Promise<boolean>;
  unsubscribe: () => Promise<boolean>;
}

export function usePushNotifications(): UsePushNotificationsReturn {
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    // Check browser support
    const supported = 'serviceWorker' in navigator && 'PushManager' in window;
    setIsSupported(supported);

    if (supported) {
      setPermission(Notification.permission);
      checkSubscription();
    }
  }, []);

  const checkSubscription = async () => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      setIsSubscribed(!!subscription);
    } catch (error) {
      console.error('Error checking subscription:', error);
    }
  };

  const subscribe = useCallback(async (): Promise<boolean> => {
    try {
      // Request permission
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result !== 'granted') {
        return false;
      }

      // Get service worker registration
      const registration = await navigator.serviceWorker.ready;

      // Subscribe to push
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!
        ),
      });

      // Send subscription to server
      await api.post('/push-subscriptions', {
        subscription: subscription.toJSON(),
        deviceType: getDeviceType(),
      });

      setIsSubscribed(true);
      return true;
    } catch (error) {
      console.error('Error subscribing to push:', error);
      return false;
    }
  }, []);

  const unsubscribe = useCallback(async (): Promise<boolean> => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        await subscription.unsubscribe();
        await api.delete(`/push-subscriptions`, {
          data: { endpoint: subscription.endpoint },
        });
      }

      setIsSubscribed(false);
      return true;
    } catch (error) {
      console.error('Error unsubscribing:', error);
      return false;
    }
  }, []);

  return {
    isSupported,
    isSubscribed,
    permission,
    subscribe,
    unsubscribe,
  };
}

// Helper functions
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function getDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  const ua = navigator.userAgent;
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
    return 'tablet';
  }
  if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}
```

---

## Scheduling System

### BullMQ Configuration

```typescript
// src/config/queue.ts
import { Queue, Worker, QueueScheduler } from 'bullmq';
import Redis from 'ioredis';

export const redisConnection = new Redis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: null, // Required by BullMQ
});

// Queue definitions
export const notificationQueue = new Queue('notifications', {
  connection: redisConnection,
  defaultJobOptions: {
    removeOnComplete: 1000, // Keep last 1000 completed jobs
    removeOnFail: 5000,     // Keep last 5000 failed jobs
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
  },
});

// Scheduler for delayed jobs
export const notificationScheduler = new QueueScheduler('notifications', {
  connection: redisConnection,
});
```

### Notification Job Types

```typescript
// src/jobs/notification.types.ts
import { NotificationType, NotificationChannel } from '@prisma/client';

export interface BaseNotificationJob {
  type: NotificationType;
  userId: string;
  channels: NotificationChannel[];
  data: Record<string, any>;
}

export interface BookingConfirmedJob extends BaseNotificationJob {
  type: 'BOOKING_CONFIRMED';
  data: {
    bookingId: string;
    serviceName: string;
    providerName: string;
    businessName: string;
    appointmentDate: string;
    duration: number;
    price: number;
    address?: string;
    customerFirstName: string;
    customerEmail: string;
    customerPhone: string;
  };
}

export interface ReminderJob extends BaseNotificationJob {
  type: 'REMINDER_24H' | 'REMINDER_1H';
  data: {
    bookingId: string;
    serviceName: string;
    providerName: string;
    appointmentDate: string;
    address?: string;
    customerFirstName: string;
    customerPhone: string;
  };
}

export interface NewBookingJob extends BaseNotificationJob {
  type: 'NEW_BOOKING';
  data: {
    bookingId: string;
    serviceName: string;
    customerName: string;
    appointmentDate: string;
    duration: number;
    price: number;
    providerPhone: string;
  };
}

export interface ReviewRequestJob extends BaseNotificationJob {
  type: 'REVIEW_REQUEST';
  data: {
    bookingId: string;
    serviceName: string;
    providerName: string;
    businessName: string;
    customerFirstName: string;
    customerEmail: string;
    reviewUrl: string;
  };
}

export type NotificationJob =
  | BookingConfirmedJob
  | ReminderJob
  | NewBookingJob
  | ReviewRequestJob;
```

### Notification Worker

```typescript
// src/workers/notification.worker.ts
import { Worker, Job } from 'bullmq';
import { redisConnection } from '../config/queue';
import { prisma } from '../lib/prisma';
import { SmsService } from '../services/sms.service';
import { EmailService } from '../services/email.service';
import { PushService } from '../services/push.service';
import { NotificationJob } from '../jobs/notification.types';
import { logger } from '../lib/logger';
import { getNotificationContent } from '../templates';

export const notificationWorker = new Worker<NotificationJob>(
  'notifications',
  async (job: Job<NotificationJob>) => {
    const { type, userId, channels, data } = job.data;

    logger.info('Processing notification job', {
      jobId: job.id,
      type,
      userId,
      channels,
    });

    // Check user preferences
    const preferences = await prisma.notificationPreference.findUnique({
      where: { userId },
    });

    // Filter channels based on preferences
    const enabledChannels = channels.filter(channel => {
      if (preferences?.disabledTypes.includes(type)) return false;

      switch (channel) {
        case 'SMS':
          return preferences?.smsEnabled ?? true;
        case 'EMAIL':
          return preferences?.emailEnabled ?? true;
        case 'PUSH':
          return preferences?.pushEnabled ?? true;
        default:
          return true;
      }
    });

    if (enabledChannels.length === 0) {
      logger.info('All channels disabled for notification', { jobId: job.id, type });
      return { skipped: true, reason: 'All channels disabled' };
    }

    // Get notification content
    const content = getNotificationContent(type, data);

    // Create notification record
    const notification = await prisma.notification.create({
      data: {
        userId,
        type,
        title: content.title,
        body: content.body,
        data,
        channels: enabledChannels,
        status: 'QUEUED',
      },
    });

    // Send through each enabled channel
    const results = await Promise.allSettled(
      enabledChannels.map(async (channel) => {
        const logEntry = await prisma.notificationLog.create({
          data: {
            notificationId: notification.id,
            channel,
            status: 'PENDING',
          },
        });

        let result;

        switch (channel) {
          case 'SMS':
            result = await SmsService.send({
              to: data.customerPhone || data.providerPhone,
              body: content.sms,
              notificationId: notification.id,
            });
            break;

          case 'EMAIL':
            result = await EmailService.send({
              to: data.customerEmail || data.providerEmail,
              subject: content.emailSubject,
              template: content.emailTemplate,
              variables: data,
              notificationId: notification.id,
            });
            break;

          case 'PUSH':
            result = await PushService.send({
              userId,
              payload: {
                title: content.pushTitle,
                body: content.pushBody,
                data: { bookingId: data.bookingId, url: content.pushUrl },
                actions: content.pushActions,
              },
              notificationId: notification.id,
            });
            break;
        }

        // Update log with result
        await prisma.notificationLog.update({
          where: { id: logEntry.id },
          data: {
            status: result?.success ? 'SENT' : 'FAILED',
            providerId: result?.messageId,
            errorMessage: result?.error,
            sentAt: result?.success ? new Date() : undefined,
            costInCents: result?.estimatedCost,
          },
        });

        return { channel, result };
      })
    );

    // Update notification status
    const anySuccess = results.some(
      r => r.status === 'fulfilled' && r.value.result?.success
    );

    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: anySuccess ? 'SENT' : 'FAILED',
      },
    });

    return {
      notificationId: notification.id,
      results: results.map(r =>
        r.status === 'fulfilled' ? r.value : { error: r.reason }
      ),
    };
  },
  {
    connection: redisConnection,
    concurrency: 10, // Process 10 jobs concurrently
  }
);

// Error handling
notificationWorker.on('failed', (job, error) => {
  logger.error('Notification job failed', {
    jobId: job?.id,
    type: job?.data.type,
    error: error.message,
  });
});

notificationWorker.on('completed', (job) => {
  logger.info('Notification job completed', {
    jobId: job.id,
    type: job.data.type,
  });
});
```

### Booking Event Handlers

```typescript
// src/services/booking-notifications.service.ts
import { notificationQueue } from '../config/queue';
import { prisma } from '../lib/prisma';
import { addHours, subHours, differenceInMilliseconds } from 'date-fns';

export class BookingNotificationService {
  /**
   * Schedule all notifications when a booking is created
   */
  static async onBookingCreated(bookingId: string): Promise<void> {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        service: true,
        provider: { include: { user: true, business: true } },
        customer: true,
      },
    });

    if (!booking) throw new Error('Booking not found');

    const appointmentDate = new Date(booking.startTime);
    const now = new Date();

    // 1. Send immediate confirmation to customer
    await notificationQueue.add(
      'booking-confirmed',
      {
        type: 'BOOKING_CONFIRMED',
        userId: booking.customerId,
        channels: ['SMS', 'EMAIL'],
        data: {
          bookingId: booking.id,
          serviceName: booking.service.name,
          providerName: booking.provider.user.name,
          businessName: booking.provider.business?.name,
          appointmentDate: booking.startTime.toISOString(),
          duration: booking.service.duration,
          price: booking.totalPrice,
          address: booking.provider.business?.address,
          customerFirstName: booking.customer.firstName,
          customerEmail: booking.customer.email,
          customerPhone: booking.customer.phone,
        },
      },
      { priority: 1 } // High priority for immediate send
    );

    // 2. Send immediate notification to provider
    await notificationQueue.add(
      'new-booking',
      {
        type: 'NEW_BOOKING',
        userId: booking.provider.userId,
        channels: ['SMS', 'PUSH'],
        data: {
          bookingId: booking.id,
          serviceName: booking.service.name,
          customerName: `${booking.customer.firstName} ${booking.customer.lastName}`,
          appointmentDate: booking.startTime.toISOString(),
          duration: booking.service.duration,
          price: booking.totalPrice,
          providerPhone: booking.provider.user.phone,
        },
      },
      { priority: 1 }
    );

    // 3. Schedule 24-hour reminder (if appointment is more than 24h away)
    const reminder24hTime = subHours(appointmentDate, 24);
    if (reminder24hTime > now) {
      const job24h = await notificationQueue.add(
        'reminder-24h',
        {
          type: 'REMINDER_24H',
          userId: booking.customerId,
          channels: ['SMS'],
          data: {
            bookingId: booking.id,
            serviceName: booking.service.name,
            providerName: booking.provider.user.name,
            appointmentDate: booking.startTime.toISOString(),
            address: booking.provider.business?.address,
            customerFirstName: booking.customer.firstName,
            customerPhone: booking.customer.phone,
          },
        },
        { delay: differenceInMilliseconds(reminder24hTime, now) }
      );

      // Track scheduled job
      await prisma.scheduledNotificationJob.create({
        data: {
          jobId: job24h.id!,
          jobType: 'REMINDER_24H',
          bookingId: booking.id,
          userId: booking.customerId,
          scheduledFor: reminder24hTime,
        },
      });
    }

    // 4. Schedule 1-hour reminder (if appointment is more than 1h away)
    const reminder1hTime = subHours(appointmentDate, 1);
    if (reminder1hTime > now) {
      const job1h = await notificationQueue.add(
        'reminder-1h',
        {
          type: 'REMINDER_1H',
          userId: booking.customerId,
          channels: ['SMS', 'PUSH'],
          data: {
            bookingId: booking.id,
            serviceName: booking.service.name,
            providerName: booking.provider.user.name,
            appointmentDate: booking.startTime.toISOString(),
            address: booking.provider.business?.address,
            customerFirstName: booking.customer.firstName,
            customerPhone: booking.customer.phone,
          },
        },
        { delay: differenceInMilliseconds(reminder1hTime, now) }
      );

      await prisma.scheduledNotificationJob.create({
        data: {
          jobId: job1h.id!,
          jobType: 'REMINDER_1H',
          bookingId: booking.id,
          userId: booking.customerId,
          scheduledFor: reminder1hTime,
        },
      });
    }

    // 5. Schedule review request (2 hours after service ends)
    const serviceEndTime = addHours(appointmentDate, booking.service.duration / 60);
    const reviewRequestTime = addHours(serviceEndTime, 2);

    const jobReview = await notificationQueue.add(
      'review-request',
      {
        type: 'REVIEW_REQUEST',
        userId: booking.customerId,
        channels: ['EMAIL', 'PUSH'],
        data: {
          bookingId: booking.id,
          serviceName: booking.service.name,
          providerName: booking.provider.user.name,
          businessName: booking.provider.business?.name,
          customerFirstName: booking.customer.firstName,
          customerEmail: booking.customer.email,
          reviewUrl: `${process.env.APP_URL}/bookings/${booking.id}/review`,
        },
      },
      { delay: differenceInMilliseconds(reviewRequestTime, now) }
    );

    await prisma.scheduledNotificationJob.create({
      data: {
        jobId: jobReview.id!,
        jobType: 'REVIEW_REQUEST',
        bookingId: booking.id,
        userId: booking.customerId,
        scheduledFor: reviewRequestTime,
      },
    });
  }

  /**
   * Cancel scheduled notifications when a booking is cancelled
   */
  static async onBookingCancelled(bookingId: string): Promise<void> {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        service: true,
        provider: { include: { user: true, business: true } },
        customer: true,
        scheduledJobs: true,
      },
    });

    if (!booking) throw new Error('Booking not found');

    // 1. Cancel all scheduled jobs for this booking
    for (const scheduledJob of booking.scheduledJobs) {
      if (scheduledJob.status === 'scheduled') {
        try {
          const job = await notificationQueue.getJob(scheduledJob.jobId);
          if (job) {
            await job.remove();
          }
        } catch (error) {
          // Job may already be processed or removed
        }

        await prisma.scheduledNotificationJob.update({
          where: { id: scheduledJob.id },
          data: { status: 'cancelled', cancelledAt: new Date() },
        });
      }
    }

    // 2. Send cancellation notification to customer
    await notificationQueue.add(
      'booking-cancelled',
      {
        type: 'BOOKING_CANCELLED',
        userId: booking.customerId,
        channels: ['SMS', 'EMAIL'],
        data: {
          bookingId: booking.id,
          serviceName: booking.service.name,
          providerName: booking.provider.user.name,
          appointmentDate: booking.startTime.toISOString(),
          customerFirstName: booking.customer.firstName,
          customerEmail: booking.customer.email,
          customerPhone: booking.customer.phone,
          refundAmount: booking.totalPrice, // Adjust based on cancellation policy
        },
      },
      { priority: 1 }
    );

    // 3. Send cancellation notification to provider
    await notificationQueue.add(
      'booking-cancelled-provider',
      {
        type: 'BOOKING_CANCELLED_PROVIDER',
        userId: booking.provider.userId,
        channels: ['SMS', 'EMAIL'],
        data: {
          bookingId: booking.id,
          serviceName: booking.service.name,
          customerName: `${booking.customer.firstName} ${booking.customer.lastName}`,
          appointmentDate: booking.startTime.toISOString(),
          providerEmail: booking.provider.user.email,
          providerPhone: booking.provider.user.phone,
        },
      },
      { priority: 1 }
    );
  }

  /**
   * Handle booking rescheduled
   */
  static async onBookingRescheduled(
    bookingId: string,
    oldDate: Date,
    newDate: Date
  ): Promise<void> {
    // Cancel existing scheduled jobs and create new ones
    await this.onBookingCancelled(bookingId);

    // Update booking and reschedule notifications
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        service: true,
        provider: { include: { user: true, business: true } },
        customer: true,
      },
    });

    if (!booking) throw new Error('Booking not found');

    // Send reschedule notification
    await notificationQueue.add(
      'booking-rescheduled',
      {
        type: 'BOOKING_RESCHEDULED',
        userId: booking.customerId,
        channels: ['SMS', 'EMAIL'],
        data: {
          bookingId: booking.id,
          serviceName: booking.service.name,
          providerName: booking.provider.user.name,
          oldDate: oldDate.toISOString(),
          newDate: newDate.toISOString(),
          customerFirstName: booking.customer.firstName,
          customerEmail: booking.customer.email,
          customerPhone: booking.customer.phone,
        },
      },
      { priority: 1 }
    );

    // Schedule new reminders
    await this.onBookingCreated(bookingId);
  }
}
```

---

## Frontend Components

### NotificationBell Component

```tsx
// src/components/NotificationBell.tsx
import { useState, useEffect, useRef } from 'react';
import { Bell } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { NotificationDropdown } from './NotificationDropdown';

export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();

  // Fetch unread count
  const { data } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: async () => {
      const response = await api.get('/notifications?status=unread&limit=1');
      return response.data.unreadCount;
    },
    refetchInterval: 30000, // Poll every 30 seconds
  });

  const unreadCount = data ?? 0;

  // Mark all as read mutation
  const markAllRead = useMutation({
    mutationFn: () => api.put('/notifications/read-all'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={bellRef as any}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 rounded-full hover:bg-gray-100 transition-colors"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
      >
        <Bell className="w-6 h-6 text-gray-600" />

        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[20px] h-5 px-1 text-xs font-bold text-white bg-red-500 rounded-full">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <NotificationDropdown
          onClose={() => setIsOpen(false)}
          onMarkAllRead={() => markAllRead.mutate()}
        />
      )}
    </div>
  );
}
```

### NotificationDropdown Component

```tsx
// src/components/NotificationDropdown.tsx
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Check, CheckCheck, Calendar, Star, X, CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { cn } from '../lib/utils';

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, any> | null;
  readAt: string | null;
  createdAt: string;
}

interface NotificationDropdownProps {
  onClose: () => void;
  onMarkAllRead: () => void;
}

const NOTIFICATION_ICONS: Record<string, React.ReactNode> = {
  BOOKING_CONFIRMED: <Calendar className="w-5 h-5 text-green-500" />,
  REMINDER_24H: <Calendar className="w-5 h-5 text-blue-500" />,
  REMINDER_1H: <Calendar className="w-5 h-5 text-orange-500" />,
  BOOKING_CANCELLED: <X className="w-5 h-5 text-red-500" />,
  REVIEW_REQUEST: <Star className="w-5 h-5 text-yellow-500" />,
  PAYMENT_RECEIVED: <CreditCard className="w-5 h-5 text-green-500" />,
};

export function NotificationDropdown({ onClose, onMarkAllRead }: NotificationDropdownProps) {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', 'dropdown'],
    queryFn: async () => {
      const response = await api.get('/notifications?limit=10');
      return response.data;
    },
  });

  const markRead = useMutation({
    mutationFn: (id: string) => api.put(`/notifications/${id}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const notifications: Notification[] = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  const getNotificationUrl = (notification: Notification): string => {
    const data = notification.data;
    if (data?.bookingId) {
      if (notification.type === 'REVIEW_REQUEST') {
        return `/bookings/${data.bookingId}/review`;
      }
      return `/bookings/${data.bookingId}`;
    }
    return '/notifications';
  };

  return (
    <div className="absolute right-0 top-full mt-2 w-96 bg-white rounded-xl shadow-xl border border-gray-200 overflow-hidden z-50">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <h3 className="font-semibold text-gray-900">Notifications</h3>
        {unreadCount > 0 && (
          <button
            onClick={onMarkAllRead}
            className="text-sm text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-1"
          >
            <CheckCheck className="w-4 h-4" />
            Mark all read
          </button>
        )}
      </div>

      {/* Notification list */}
      <div className="max-h-[400px] overflow-y-auto">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">Loading...</div>
        ) : notifications.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <Bell className="w-12 h-12 mx-auto mb-2 text-gray-300" />
            <p>No notifications yet</p>
          </div>
        ) : (
          notifications.map((notification) => (
            <Link
              key={notification.id}
              to={getNotificationUrl(notification)}
              onClick={() => {
                if (!notification.readAt) {
                  markRead.mutate(notification.id);
                }
                onClose();
              }}
              className={cn(
                'flex items-start gap-3 px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-b-0',
                !notification.readAt && 'bg-emerald-50/50'
              )}
            >
              <div className="flex-shrink-0 mt-1">
                {NOTIFICATION_ICONS[notification.type] || <Bell className="w-5 h-5 text-gray-400" />}
              </div>

              <div className="flex-1 min-w-0">
                <p className={cn(
                  'text-sm text-gray-900',
                  !notification.readAt && 'font-medium'
                )}>
                  {notification.title}
                </p>
                <p className="text-sm text-gray-600 truncate mt-0.5">
                  {notification.body}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
                </p>
              </div>

              {!notification.readAt && (
                <div className="flex-shrink-0">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full" />
                </div>
              )}
            </Link>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-gray-100">
        <Link
          to="/notifications"
          onClick={onClose}
          className="block px-4 py-3 text-center text-sm text-emerald-600 hover:bg-gray-50 font-medium"
        >
          View all notifications
        </Link>
      </div>
    </div>
  );
}
```

### NotificationPreferencesPage Component

```tsx
// src/pages/NotificationPreferencesPage.tsx
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Mail, MessageSquare, Smartphone, Moon, Clock } from 'lucide-react';
import { api } from '../lib/api';
import { Switch } from '../components/ui/Switch';
import { Select } from '../components/ui/Select';
import { usePushNotifications } from '../hooks/usePushNotifications';

const NOTIFICATION_TYPE_LABELS: Record<string, { label: string; description: string }> = {
  BOOKING_CONFIRMED: {
    label: 'Booking confirmations',
    description: 'When a booking is confirmed',
  },
  REMINDER_24H: {
    label: '24-hour reminders',
    description: 'Reminder 24 hours before your appointment',
  },
  REMINDER_1H: {
    label: '1-hour reminders',
    description: 'Reminder 1 hour before your appointment',
  },
  BOOKING_CANCELLED: {
    label: 'Cancellation notices',
    description: 'When a booking is cancelled',
  },
  BOOKING_RESCHEDULED: {
    label: 'Reschedule notices',
    description: 'When a booking is rescheduled',
  },
  REVIEW_REQUEST: {
    label: 'Review requests',
    description: 'After your appointment, asking for feedback',
  },
  PROMOTIONAL: {
    label: 'Promotional messages',
    description: 'Special offers and discounts',
  },
};

const TIMEZONES = [
  { value: 'America/New_York', label: 'Eastern Time (ET)' },
  { value: 'America/Chicago', label: 'Central Time (CT)' },
  { value: 'America/Denver', label: 'Mountain Time (MT)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)' },
  { value: 'America/Phoenix', label: 'Arizona (no DST)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time' },
  { value: 'America/Anchorage', label: 'Alaska Time' },
];

export function NotificationPreferencesPage() {
  const queryClient = useQueryClient();
  const { isSupported, isSubscribed, permission, subscribe, unsubscribe } = usePushNotifications();

  const { data: preferences, isLoading } = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: async () => {
      const response = await api.get('/notification-preferences');
      return response.data;
    },
  });

  const updatePreferences = useMutation({
    mutationFn: (data: any) => api.put('/notification-preferences', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-preferences'] });
    },
  });

  const handleToggle = (key: string, value: boolean) => {
    updatePreferences.mutate({ [key]: value });
  };

  const handleTypeToggle = (type: string, enabled: boolean) => {
    const currentDisabled = preferences?.disabledTypes || [];
    const newDisabled = enabled
      ? currentDisabled.filter((t: string) => t !== type)
      : [...currentDisabled, type];
    updatePreferences.mutate({ disabledTypes: newDisabled });
  };

  if (isLoading) {
    return <div className="p-8 text-center">Loading...</div>;
  }

  return (
    <div className="max-w-2xl mx-auto p-6">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Notification Preferences</h1>

      {/* Channel Settings */}
      <section className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Bell className="w-5 h-5" />
          Notification Channels
        </h2>

        <div className="space-y-4">
          {/* SMS */}
          <div className="flex items-center justify-between py-3 border-b border-gray-100">
            <div className="flex items-center gap-3">
              <MessageSquare className="w-5 h-5 text-gray-400" />
              <div>
                <p className="font-medium text-gray-900">SMS</p>
                <p className="text-sm text-gray-500">Receive text messages</p>
              </div>
            </div>
            <Switch
              checked={preferences?.smsEnabled ?? true}
              onCheckedChange={(checked) => handleToggle('smsEnabled', checked)}
            />
          </div>

          {/* Email */}
          <div className="flex items-center justify-between py-3 border-b border-gray-100">
            <div className="flex items-center gap-3">
              <Mail className="w-5 h-5 text-gray-400" />
              <div>
                <p className="font-medium text-gray-900">Email</p>
                <p className="text-sm text-gray-500">Receive email notifications</p>
              </div>
            </div>
            <Switch
              checked={preferences?.emailEnabled ?? true}
              onCheckedChange={(checked) => handleToggle('emailEnabled', checked)}
            />
          </div>

          {/* Push Notifications */}
          <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-3">
              <Smartphone className="w-5 h-5 text-gray-400" />
              <div>
                <p className="font-medium text-gray-900">Push Notifications</p>
                <p className="text-sm text-gray-500">
                  {!isSupported
                    ? 'Not supported in this browser'
                    : permission === 'denied'
                    ? 'Blocked - enable in browser settings'
                    : 'Receive push notifications'}
                </p>
              </div>
            </div>
            <Switch
              checked={isSubscribed}
              onCheckedChange={async (checked) => {
                if (checked) {
                  await subscribe();
                } else {
                  await unsubscribe();
                }
              }}
              disabled={!isSupported || permission === 'denied'}
            />
          </div>
        </div>
      </section>

      {/* Notification Types */}
      <section className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Notification Types
        </h2>

        <div className="space-y-4">
          {Object.entries(NOTIFICATION_TYPE_LABELS).map(([type, { label, description }]) => (
            <div key={type} className="flex items-center justify-between py-3 border-b border-gray-100 last:border-b-0">
              <div>
                <p className="font-medium text-gray-900">{label}</p>
                <p className="text-sm text-gray-500">{description}</p>
              </div>
              <Switch
                checked={!preferences?.disabledTypes?.includes(type)}
                onCheckedChange={(checked) => handleTypeToggle(type, checked)}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Quiet Hours */}
      <section className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Moon className="w-5 h-5" />
          Quiet Hours
        </h2>
        <p className="text-sm text-gray-500 mb-4">
          We won't send non-urgent notifications during these hours.
        </p>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Start time
            </label>
            <Select
              value={preferences?.quietHoursStart || ''}
              onChange={(value) => updatePreferences.mutate({ quietHoursStart: value || null })}
              options={[
                { value: '', label: 'Not set' },
                { value: '20:00', label: '8:00 PM' },
                { value: '21:00', label: '9:00 PM' },
                { value: '22:00', label: '10:00 PM' },
                { value: '23:00', label: '11:00 PM' },
              ]}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              End time
            </label>
            <Select
              value={preferences?.quietHoursEnd || ''}
              onChange={(value) => updatePreferences.mutate({ quietHoursEnd: value || null })}
              options={[
                { value: '', label: 'Not set' },
                { value: '06:00', label: '6:00 AM' },
                { value: '07:00', label: '7:00 AM' },
                { value: '08:00', label: '8:00 AM' },
                { value: '09:00', label: '9:00 AM' },
              ]}
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1">
            <Clock className="w-4 h-4" />
            Timezone
          </label>
          <Select
            value={preferences?.timezone || 'America/New_York'}
            onChange={(value) => updatePreferences.mutate({ timezone: value })}
            options={TIMEZONES}
          />
        </div>
      </section>
    </div>
  );
}
```

### PushPermissionPrompt Component

```tsx
// src/components/PushPermissionPrompt.tsx
import { useState, useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import { usePushNotifications } from '../hooks/usePushNotifications';

export function PushPermissionPrompt() {
  const [dismissed, setDismissed] = useState(false);
  const [visible, setVisible] = useState(false);
  const { isSupported, isSubscribed, permission, subscribe } = usePushNotifications();

  useEffect(() => {
    // Show prompt after a delay if conditions are met
    if (
      isSupported &&
      !isSubscribed &&
      permission === 'default' &&
      !localStorage.getItem('push-prompt-dismissed')
    ) {
      const timer = setTimeout(() => setVisible(true), 5000); // Show after 5 seconds
      return () => clearTimeout(timer);
    }
  }, [isSupported, isSubscribed, permission]);

  const handleDismiss = () => {
    setDismissed(true);
    setVisible(false);
    localStorage.setItem('push-prompt-dismissed', 'true');
  };

  const handleEnable = async () => {
    const success = await subscribe();
    if (success) {
      setVisible(false);
    }
  };

  if (!visible || dismissed) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-96 bg-white rounded-xl shadow-xl border border-gray-200 p-4 z-50 animate-slide-up">
      <button
        onClick={handleDismiss}
        className="absolute top-2 right-2 p-1 text-gray-400 hover:text-gray-600"
        aria-label="Dismiss"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 w-10 h-10 bg-emerald-100 rounded-full flex items-center justify-center">
          <Bell className="w-5 h-5 text-emerald-600" />
        </div>

        <div className="flex-1">
          <h3 className="font-semibold text-gray-900">Enable notifications</h3>
          <p className="text-sm text-gray-600 mt-1">
            Get reminders before your appointments and updates on your bookings.
          </p>

          <div className="flex gap-2 mt-3">
            <button
              onClick={handleEnable}
              className="px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 transition-colors"
            >
              Enable
            </button>
            <button
              onClick={handleDismiss}
              className="px-4 py-2 text-gray-600 text-sm font-medium hover:text-gray-800 transition-colors"
            >
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
```

### ToastNotification Component

```tsx
// src/components/ToastNotification.tsx
import { useEffect } from 'react';
import { X, CheckCircle, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { cn } from '../lib/utils';

export interface Toast {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
  duration?: number;
}

interface ToastNotificationProps {
  toast: Toast;
  onDismiss: (id: string) => void;
}

const ICONS = {
  success: <CheckCircle className="w-5 h-5 text-green-500" />,
  error: <AlertCircle className="w-5 h-5 text-red-500" />,
  info: <Info className="w-5 h-5 text-blue-500" />,
  warning: <AlertTriangle className="w-5 h-5 text-yellow-500" />,
};

const STYLES = {
  success: 'border-green-200 bg-green-50',
  error: 'border-red-200 bg-red-50',
  info: 'border-blue-200 bg-blue-50',
  warning: 'border-yellow-200 bg-yellow-50',
};

export function ToastNotification({ toast, onDismiss }: ToastNotificationProps) {
  const { id, type, title, message, duration = 5000 } = toast;

  useEffect(() => {
    if (duration > 0) {
      const timer = setTimeout(() => onDismiss(id), duration);
      return () => clearTimeout(timer);
    }
  }, [id, duration, onDismiss]);

  return (
    <div
      className={cn(
        'flex items-start gap-3 p-4 rounded-lg border shadow-lg animate-slide-in',
        STYLES[type]
      )}
      role="alert"
    >
      <div className="flex-shrink-0">{ICONS[type]}</div>

      <div className="flex-1 min-w-0">
        <p className="font-medium text-gray-900">{title}</p>
        {message && <p className="text-sm text-gray-600 mt-1">{message}</p>}
      </div>

      <button
        onClick={() => onDismiss(id)}
        className="flex-shrink-0 p-1 text-gray-400 hover:text-gray-600 transition-colors"
        aria-label="Dismiss notification"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

// Toast container component
export function ToastContainer({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: string) => void }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md">
      {toasts.map((toast) => (
        <ToastNotification key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
```

---

## Message Templates

### SMS Templates (160 character limit consideration)

```typescript
// src/templates/sms.ts

export const SMS_TEMPLATES = {
  BOOKING_CONFIRMED: (data: any) =>
    `Whereto: Booking confirmed! ${data.serviceName} with ${data.providerName} on ${formatDate(data.appointmentDate)} at ${formatTime(data.appointmentDate)}. Details: ${data.appUrl}/b/${data.bookingId.slice(0, 8)}`,

  REMINDER_24H: (data: any) =>
    `Whereto Reminder: ${data.serviceName} tomorrow at ${formatTime(data.appointmentDate)} with ${data.providerName}. Need to change? ${data.appUrl}/b/${data.bookingId.slice(0, 8)}`,

  REMINDER_1H: (data: any) =>
    `Whereto: Your ${data.serviceName} is in 1 hour at ${formatTime(data.appointmentDate)}. ${data.address ? `Location: ${data.address.slice(0, 40)}` : ''}`,

  BOOKING_CANCELLED: (data: any) =>
    `Whereto: Your ${data.serviceName} on ${formatDate(data.appointmentDate)} has been cancelled. ${data.refundAmount ? `Refund: $${data.refundAmount}` : ''} Rebook: ${data.appUrl}`,

  BOOKING_RESCHEDULED: (data: any) =>
    `Whereto: Your ${data.serviceName} has been rescheduled to ${formatDate(data.newDate)} at ${formatTime(data.newDate)}. Details: ${data.appUrl}/b/${data.bookingId.slice(0, 8)}`,

  NEW_BOOKING: (data: any) =>
    `Whereto: New booking! ${data.customerName} booked ${data.serviceName} for ${formatDate(data.appointmentDate)} at ${formatTime(data.appointmentDate)}. View: ${data.appUrl}/provider/bookings`,

  BOOKING_CANCELLED_PROVIDER: (data: any) =>
    `Whereto: ${data.customerName} cancelled their ${data.serviceName} on ${formatDate(data.appointmentDate)}. Your calendar has been updated.`,
};

// Helper functions
function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatTime(date: string | Date): string {
  return new Date(date).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}
```

### Email Templates (Subject + Body)

```typescript
// src/templates/email-subjects.ts

export const EMAIL_SUBJECTS = {
  BOOKING_CONFIRMED: (data: any) =>
    `Booking Confirmed: ${data.serviceName} on ${formatShortDate(data.appointmentDate)}`,

  BOOKING_CANCELLED: (data: any) =>
    `Booking Cancelled: ${data.serviceName}`,

  BOOKING_RESCHEDULED: (data: any) =>
    `Booking Rescheduled: ${data.serviceName} - New Time`,

  REMINDER_24H: (data: any) =>
    `Reminder: ${data.serviceName} Tomorrow`,

  REVIEW_REQUEST: (data: any) =>
    `How was your ${data.serviceName}? Leave a review`,

  PAYMENT_RECEIVED: (data: any) =>
    `Payment Received: $${data.amount} for ${data.serviceName}`,

  WELCOME: () =>
    `Welcome to Whereto! Let's get started`,

  PASSWORD_RESET: () =>
    `Reset your Whereto password`,
};

function formatShortDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}
```

### Push Notification Templates

```typescript
// src/templates/push.ts

interface PushTemplate {
  title: string;
  body: string;
  icon?: string;
  actions?: Array<{ action: string; title: string }>;
}

export const PUSH_TEMPLATES: Record<string, (data: any) => PushTemplate> = {
  BOOKING_CONFIRMED: (data) => ({
    title: 'Booking Confirmed',
    body: `${data.serviceName} with ${data.providerName} on ${formatDate(data.appointmentDate)}`,
    actions: [
      { action: 'view', title: 'View Details' },
      { action: 'calendar', title: 'Add to Calendar' },
    ],
  }),

  REMINDER_24H: (data) => ({
    title: 'Tomorrow\'s Appointment',
    body: `${data.serviceName} at ${formatTime(data.appointmentDate)} with ${data.providerName}`,
    actions: [
      { action: 'view', title: 'View Details' },
      { action: 'reschedule', title: 'Reschedule' },
    ],
  }),

  REMINDER_1H: (data) => ({
    title: 'Coming Up in 1 Hour',
    body: `${data.serviceName} with ${data.providerName}${data.address ? ` at ${data.address}` : ''}`,
    actions: [
      { action: 'view', title: 'View Details' },
      { action: 'directions', title: 'Get Directions' },
    ],
  }),

  BOOKING_CANCELLED: (data) => ({
    title: 'Booking Cancelled',
    body: `Your ${data.serviceName} on ${formatDate(data.appointmentDate)} has been cancelled`,
    actions: [
      { action: 'rebook', title: 'Rebook' },
    ],
  }),

  NEW_BOOKING: (data) => ({
    title: 'New Booking!',
    body: `${data.customerName} booked ${data.serviceName} for ${formatDate(data.appointmentDate)}`,
    actions: [
      { action: 'view', title: 'View Details' },
      { action: 'confirm', title: 'Confirm' },
    ],
  }),

  REVIEW_REQUEST: (data) => ({
    title: 'How was your visit?',
    body: `Rate your ${data.serviceName} with ${data.providerName}`,
    actions: [
      { action: 'review', title: 'Leave Review' },
    ],
  }),
};

function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatTime(date: string | Date): string {
  return new Date(date).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}
```

---

## Acceptance Criteria

### Booking Confirmed Notification

| Criteria | Test Case |
|----------|-----------|
| Consumer receives SMS within 30 seconds of booking | Create booking, verify SMS delivery timestamp |
| Consumer receives email within 2 minutes | Create booking, check email inbox |
| Email contains all booking details | Verify service, date, time, provider, price, address |
| Email has working "Add to Calendar" links | Click each calendar link, verify event created |
| SMS is under 160 characters | Verify template length with real data |
| Provider receives SMS/push for new booking | Create booking, verify provider notification |

### Reminder Notifications

| Criteria | Test Case |
|----------|-----------|
| 24h reminder sent exactly 24 hours before | Schedule booking for tomorrow, verify timing |
| 1h reminder sent exactly 1 hour before | Schedule booking for 1.5h from now, verify timing |
| Reminders cancelled when booking cancelled | Cancel booking, verify no reminder sent |
| Reminders rescheduled when booking rescheduled | Reschedule booking, verify new reminder times |
| Quiet hours respected for non-urgent | Set quiet hours, verify reminders delayed |

### Push Notifications

| Criteria | Test Case |
|----------|-----------|
| Permission prompt shown to new users | New user, verify prompt appears after 5 seconds |
| Subscription saved to database | Enable push, verify PushSubscription record |
| Notification delivered to device | Send test push, verify delivery |
| Click opens correct page | Click notification, verify navigation |
| Expired subscriptions marked inactive | Simulate 410 response, verify isActive=false |

### Notification Preferences

| Criteria | Test Case |
|----------|-----------|
| User can disable SMS | Disable SMS, create booking, verify no SMS sent |
| User can disable specific types | Disable reminders, verify no reminder sent |
| Quiet hours prevent notifications | Set 10pm-8am, send at 11pm, verify held until 8am |
| Preferences persist across sessions | Set preferences, logout, login, verify saved |

### Delivery Tracking

| Criteria | Test Case |
|----------|-----------|
| NotificationLog created for each delivery | Send notification, verify log record |
| Twilio webhook updates status | Send SMS, verify status updated to delivered |
| Failed deliveries logged with error | Send to invalid number, verify error logged |
| Cost tracked for SMS | Send SMS, verify costInCents populated |

---

## Implementation Checklist

### Phase 1: Foundation (Week 1)

- [ ] Database migrations for notification tables
- [ ] Create NotificationPreference on user registration
- [ ] Basic notification service with createNotification()
- [ ] API endpoints for GET/PUT notifications and preferences
- [ ] Frontend NotificationBell component

### Phase 2: SMS Integration (Week 2)

- [ ] Twilio account setup and configuration
- [ ] Phone number validation with libphonenumber-js
- [ ] SMS sending service with error handling
- [ ] Twilio webhook for delivery status
- [ ] SMS templates for all notification types
- [ ] Cost tracking and logging

### Phase 3: Email Integration (Week 2-3)

- [ ] Resend account setup and configuration
- [ ] HTML email templates (Handlebars)
- [ ] Email service with template rendering
- [ ] Resend webhook for delivery status
- [ ] Unsubscribe link handling
- [ ] Calendar attachment generation (ICS files)

### Phase 4: Push Notifications (Week 3)

- [ ] VAPID key generation and setup
- [ ] Service worker for push handling
- [ ] Push subscription API endpoints
- [ ] usePushNotifications hook
- [ ] PushPermissionPrompt component
- [ ] Push notification service

### Phase 5: Scheduling System (Week 4)

- [ ] Redis and BullMQ setup
- [ ] Notification worker implementation
- [ ] Booking event handlers (onCreate, onCancel, onReschedule)
- [ ] Scheduled job tracking table
- [ ] Job cancellation on booking changes
- [ ] Retry logic for failed deliveries

### Phase 6: Polish & Testing (Week 5)

- [ ] NotificationPreferencesPage implementation
- [ ] Quiet hours enforcement
- [ ] Integration tests for each notification type
- [ ] Load testing for queue throughput
- [ ] Monitoring and alerting setup
- [ ] Documentation and runbooks

---

## Environment Variables

```bash
# SMS (Twilio)
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
TWILIO_PHONE_NUMBER=+1...
TWILIO_MESSAGING_SERVICE_SID=MG... # Optional

# Email (Resend)
RESEND_API_KEY=re_...
EMAIL_FROM=Whereto <notifications@whereto.app>
EMAIL_REPLY_TO=support@whereto.app

# Push Notifications (VAPID)
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:support@whereto.app

# Redis (for BullMQ)
REDIS_URL=redis://localhost:6379

# App URLs
API_URL=https://api.whereto.app
APP_URL=https://whereto.app
```

---

## Cost Estimates

### SMS Costs (Twilio, US)

| Scenario | Monthly SMS | Cost/SMS | Monthly Cost |
|----------|-------------|----------|--------------|
| 1,000 bookings/mo | 3,000 | $0.0079 | $23.70 |
| 5,000 bookings/mo | 15,000 | $0.0079 | $118.50 |
| 10,000 bookings/mo | 30,000 | $0.0079 | $237.00 |

*Assumes 3 SMS per booking (confirmation + 2 reminders)*

### Email Costs (Resend)

| Plan | Emails/Month | Cost |
|------|--------------|------|
| Free | 3,000 | $0 |
| Pro | 50,000 | $20/mo |
| Business | 100,000+ | $50+/mo |

### Push Notifications

- **Web Push**: Free (using web-push library)
- **OneSignal** (optional): Free up to 10,000 subscribers

---

*Specification Version: 1.0 | Last Updated: February 4, 2026*
