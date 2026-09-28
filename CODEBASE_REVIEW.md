# Hug Harmony — Codebase Review & Feature Module Report

> **Generated:** 2026-09-28 | **Reviewer:** Antigravity AI
> **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · MongoDB (Prisma) · NextAuth v4 · Stripe · Pusher · Daily.co · Vercel

---

## 1. Project Overview

**Hug Harmony** is a full-stack, mobile-first PWA marketplace that connects users with certified "professional cuddlers" (therapeutic touch professionals). The platform handles the full service lifecycle: discovery, booking, real-time communication, video sessions, payment, moderation, and marketplace e-commerce.

### Architecture at a Glance

```mermaid
flowchart LR
  Browser["Browser / PWA"] --> NextApp["Next.js 16 App Router"]
  NextApp --> API["API Routes /api/*"]
  NextApp --> Pages["Page Components"]
  API --> Prisma["Prisma ORM"]
  Prisma --> MongoDB["MongoDB Atlas"]
  API --> Stripe["Stripe API"]
  API --> Pusher["Pusher (WebSockets)"]
  API --> Daily["Daily.co (Video)"]
  API --> Resend["Resend (Email)"]
  API --> Vercel["Vercel Blob (Storage)"]
  API --> WebPush["Web-Push (PWA)"]
```

### Key Technical Choices

| Concern | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript 5 |
| Database | MongoDB Atlas via Prisma 6 |
| Auth | NextAuth v4 (JWT strategy) |
| Real-time | Pusher (channels + presence) |
| Payments | Stripe (Payment Intents, Webhooks) |
| Video | Daily.co (`@daily-co/daily-js`) |
| Email | Resend |
| File Storage | Vercel Blob |
| PWA Push | Web Push API + `web-push` |
| UI Library | shadcn/ui + Radix UI + Tailwind CSS 4 |
| State Management | Zustand + SWR |
| Forms | React Hook Form + Zod |
| Animation | Framer Motion |

---

## 2. Top-Level Directory Structure

```
hug-harmony/
├── prisma/
│   └── schema.prisma          # 1,166-line MongoDB schema (32 models)
├── public/                    # Static assets, manifest.json, icons
├── src/
│   ├── app/                   # Next.js App Router
│   │   ├── api/               # 35+ API route groups (~90 route files)
│   │   ├── dashboard/         # 20 dashboard sections
│   │   ├── login/
│   │   ├── register/
│   │   ├── verify-email/
│   │   ├── resend-verification/
│   │   ├── verification-pending/
│   │   └── reset-password/
│   ├── components/            # 14 component groups + ui/
│   ├── hooks/                 # 25+ custom React hooks
│   ├── lib/                   # Services, utilities, third-party wrappers
│   ├── stores/                # Zustand stores
│   └── types/                 # Shared TypeScript types
```

---

## 3. Database Schema Summary (32 Models)

The schema uses **MongoDB** (via Prisma) and is highly relational for a document DB:

| Domain | Models |
|---|---|
| Identity | `User`, `PasswordResetToken`, `EmailVerificationToken`, `Block` |
| Professionals | `Professional`, `ProfessionalApplication`, `Availability`, `AvailabilityOverride`, `Review`, `Discount` |
| Onboarding | `ProOnboardingStatus` (enum), `ProQuizAttempt`, `TrainingVideo`, `TrainingVideoWatch` |
| Appointments | `Appointment`, `AppointmentConfirmation`, `Proposal` |
| Messaging | `Conversation`, `Message`, `TravelCalculation` |
| Video | `VideoSession`, `VideoAttendee`, `VideoSessionStatus` (enum) |
| Payments | `Payment`, `PayoutCycle`, `Earning`, `FeeCharge`, `CompanySettings` |
| Notifications | `Notification`, `PushSubscription` |
| Community | `Post`, `Reply`, `ProfessionalPost`, `ProfessionalReply`, `FAQ`, `InfoContent` |
| E-commerce | `Merchandise`, `Cart`, `CartItem`, `Order`, `OrderItem` |
| Admin/Safety | `Report`, `Note`, `SecurityLog`, `SurveyResponse`, `Quiz`, `QuizQuestion`, `QuizAttempt` |
| Moderation | `ModerationAction`, `ConversationBlock`, `TemporaryRestriction`, `UserWarning` |
| Profile | `ProfileVisit`, `UserPhoto`, `Feedback` |
| Infrastructure | `RateLimitRecord` |

---

## 4. Feature Module Breakdown

---

### Module 1 — Authentication & Identity

**Purpose:** Handles all user sign-up, login, email verification, password reset, and OAuth social login flows.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/login/`, `app/register/`, `app/verify-email/`, `app/verification-pending/`, `app/resend-verification/`, `app/reset-password/[token]/` |
| API Routes | `api/auth/[...nextauth]/`, `api/auth/register/`, `api/auth/login/`, `api/auth/logout/`, `api/auth/verify-email/`, `api/auth/resend-verification/`, `api/auth/reset-password/`, `api/auth/forgot-password/` |
| Core Lib | `lib/auth.ts`, `lib/next-auth.d.ts`, `lib/validations/auth.ts` |
| Services | `lib/services/verification-token.ts`, `lib/services/username.ts`, `lib/services/rate-limit.ts` |
| DB Models | `User`, `PasswordResetToken`, `EmailVerificationToken`, `SecurityLog`, `RateLimitRecord` |
| Components | `components/auth/` |

#### Key Functionality

- **Credential auth** with bcrypt password hashing (`bcryptjs`)
- **OAuth providers**: Google, Apple, Facebook — each with profile-merging logic (if account already exists by email, IDs are linked)
- **JWT sessions** (30-day expiry) with an embedded short-lived `accessToken` for WebSocket (Pusher) authentication
- **Email verification** flow: token-based, single-use, expiring
- **Password reset** with tokenized links via Resend email
- **Account lockout**: `failedLoginAttempts` + `lockedUntil` fields on `User`
- **Rate limiting** via `RateLimitRecord` in MongoDB (DB-backed, not in-memory)
- **Security audit log** (`SecurityLog`) for login events, IP tracking
- Session payload includes: `id`, `isAdmin`, `isModerator`, `username`, `emailVerified`, `sex`, `accessToken`

#### Observations

- `bcrypt` and `bcryptjs` are both listed as dependencies — likely redundant; only `bcryptjs` (pure JS) should be needed.
- Session strategy is JWT (not database sessions), which means role changes (e.g., admin promotion) only reflect after the `trigger === "update"` callback fires.
- Apple OAuth: profile data is only sent by Apple on the _first_ authorization — the code correctly handles missing name/email on subsequent logins.

---

### Module 2 — Professional Discovery & Browsing

**Purpose:** Lets users search, filter, and view professional cuddler profiles, including map-based location search.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/professionals/`, `app/dashboard/professionals/[id]/`, `app/dashboard/search/` |
| API Routes | `api/professionals/route.ts`, `api/professionals/[id]/route.ts`, `api/professionals/[id]/user/`, `api/search/route.ts`, `api/geocode/` |
| Services | `lib/services/professionals.ts` |
| Lib | `lib/validations/professionals.ts` |
| Components | `components/professionals/` (12 files) |
| Hooks | `hooks/professionals/useProfessionals.ts`, `useFilters.ts`, `useMediaQuery.ts`, `useKeyboardShortcut.ts` |
| Types | `types/professional.ts` |

#### Key Functionality

- **Professional card grid** with filtering by: rate, availability, location radius, venue type, language, sex
- **Map view** via Leaflet/React-Leaflet (`DynamicMap.tsx`) with geocoding (`api/geocode/`)
- **Active filters** display with clear-all capability
- **Mobile filter sheet** with accordion sections (`MobileFilterSheet.tsx`)
- **Date/time availability picker** for filtering by specific session slots
- **Search bar** with debounced queries against `api/search`
- **Keyboard shortcut** support for power users

#### Observations

- `ProfessionalPageHeader--old.tsx` is a stale file (note the `--old` suffix) that should be removed.
- Filter state is managed locally in hooks rather than in Zustand — acceptable at this scale but could cause prop-drilling if filters need to be shared more broadly.
- The `api/search` route consolidates user and professional search into one endpoint.

---

### Module 3 — Appointments & Booking

**Purpose:** Full appointment lifecycle from discovery through booking, confirmation, and status management.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/appointments/`, `app/dashboard/appointments/book/[id]/`, `app/dashboard/proposals/`, `app/dashboard/availability/` |
| API Routes | `api/appointment/`, `api/professionals/booking/`, `api/proposals/`, `api/professionals/availability/`, `api/professionals/availability/bulk/`, `api/professionals/availability/overrides/`, `api/professionals/schedule/`, `api/calendar/`, `api/disputes/` |
| Services | `lib/services/appointment-messages.ts` |
| DB Models | `Appointment`, `Availability`, `AvailabilityOverride`, `Proposal`, `AppointmentConfirmation` |
| Components | `components/professionals/DateTimeDialog.tsx`, `components/professionals/MultiDateTimeDialog.tsx` |
| Hooks | `hooks/professionals/useAvailabilities.ts` |
| Lib | `lib/constants/application-status.ts` |

#### Key Functionality

- **Proposal system**: Professionals or users initiate appointment proposals in chat; proposals have `pending/accepted/rejected/expired` states
- **Venue types**: `host` (professional's space), `visit` (user's location), `video` (virtual)
- **Availability management**: Weekly slot-based schedule with `Availability` model (day + slots array), plus `AvailabilityOverride` for vacation/blocked days
- **Bulk availability import**: `api/professionals/availability/bulk/`
- **Calendar integration**: FullCalendar or react-big-calendar used for display; `ics` library for calendar export
- **Dispute system**: `Appointment.disputeStatus` + `disputeReason` + `api/disputes/` for admin resolution
- **Cancel requests**: `cancelRequestedBy` + `cancelRequestedAt` fields for tracked cancellation workflow
- **Admin notes** field on appointments for moderation notes

#### Observations

- `AppointmentConfirmation` is a separate model (not a field on `Appointment`) — good design for tracking dual-party confirmation (client + professional both confirm the session occurred).
- The `adjustedRate` field on `Appointment` allows admin price corrections — useful but should be well-documented.
- `modificationHistory` stored as `Json?` is a loose structure — consider a typed interface or a dedicated `AppointmentHistory` model for auditability.

---

### Module 4 — Messaging & Real-Time Chat

**Purpose:** One-to-one real-time messaging between users and professionals, including image/audio messages, system messages, and proposal messages.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/messaging/`, `app/dashboard/messaging/[id]/` |
| API Routes | `api/conversations/`, `api/messages/`, `api/pusher/auth/`, `api/blocks/` |
| Core Lib | `lib/pusher.ts`, `lib/messages.ts`, `lib/websocket/types.ts` |
| DB Models | `Conversation`, `Message`, `Proposal`, `TravelCalculation`, `Block` |
| Components | `components/chat/` |
| Hooks | `hooks/useWebSocket.ts` |
| Types | `types/chat.ts` |

#### Key Functionality

- **Pusher channels** for real-time delivery; each conversation has a dedicated channel
- **Pusher auth endpoint** (`api/pusher/auth/`) for private channel authentication using the JWT `accessToken`
- **Message types**: text, image (`imageUrl`), audio (`isAudio`), system (`isSystem`), proposal-linked
- **Proposal cards**: embedded in message thread — user can accept/reject appointment proposals inline
- **Travel calculation cards**: distances/fees displayed as special message cards (`TravelCalculation` model)
- **Soft delete**: `Message.deletedAt` field for message deletion without DB removal
- **Read receipts**: `Conversation.readBy` JSON field tracks per-user read timestamps
- **Block system**: `Block` model prevents messaging between blocked users; `api/blocks/` and `settings/blocked-users/` page

#### Observations

- `readBy` stored as `Json?` on `Conversation` is functional but untyped — a typed `Map<userId, ISO_timestamp>` shape is implied but not enforced.
- Audio messages are stored as blob URLs (Vercel Blob) — ensure CORS and signed URL policies are set correctly.
- Websocket connection management is in `hooks/useWebSocket.ts`; it's a single hook for the whole app rather than per-conversation — review for event listener leaks.

---

### Module 5 — Video Sessions

**Purpose:** Real-time video calling between users and professionals, integrated with Daily.co and linked to appointments.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/video-session/`, `app/dashboard/video-session/[id]/` |
| API Routes | `api/video/create/`, `api/video/join/[sessionId]/`, `api/video/leave/[sessionId]/`, `api/video/end/[sessionId]/`, `api/video/signal/`, `api/videoSessions/`, `api/videoSessions/[id]/` |
| Core Lib | (Daily.co SDK initialized in component) |
| DB Models | `VideoSession`, `VideoAttendee` |
| Components | (in `app/dashboard/video-session/` pages) |
| Hooks | `hooks/useVideoCall.ts` |
| Other | `components/IncomingCallDialog.tsx` |

#### Key Functionality

- **Daily.co** meeting room creation/management via the REST API
- `VideoSession` model stores meeting metadata: `meetingId`, `externalMeetingId`, `mediaRegion`, `mediaPlacement` (JSON blob of Daily's response)
- `VideoAttendee` stores per-participant `attendeeId`, `joinToken`, `displayName`, `joinedAt`, `leftAt`
- **Session states**: `SCHEDULED → WAITING → IN_PROGRESS → COMPLETED / CANCELLED / NO_SHOW / FAILED`
- **Incoming call dialog**: `IncomingCallDialog.tsx` is mounted at dashboard layout level and listens for Pusher `video_call` notifications
- **Signal endpoint** (`api/video/signal/`) for WebRTC signaling passthrough
- **Video appointment linking**: `VideoSession.appointmentId` is optional — supports ad-hoc calls

#### Observations

- The `VideoSession` schema references `meetingId` and `mediaPlacement` — these are Daily.co-specific fields; the model is tightly coupled to Daily's API structure.
- Comment in schema says "Chime Meeting Info" — the app migrated from AWS Chime to Daily.co but the schema comments weren't updated.
- `signal/route.ts` suggests custom WebRTC signaling, which is unusual alongside Daily.co (which handles its own signaling) — review if this is actually used.

---

### Module 6 — Payment & Earnings System

**Purpose:** Full bi-weekly payment cycle management: appointment earnings tracking, session confirmation, platform fee collection from professionals via Stripe, and payment dashboard.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/payment/` |
| API Routes | `api/payments/dashboard/`, `api/payments/earnings/`, `api/payments/earnings/[id]/`, `api/payments/cycles/`, `api/payments/cycles/[id]/`, `api/payments/fee-charges/`, `api/payments/fee-charges/[id]/`, `api/payments/payment-method/`, `api/payments/confirmation/`, `api/webhooks/stripe/` |
| Services | `lib/services/payments/` (7 files: `cycle.service.ts`, `earnings.service.ts`, `confirmation.service.ts`, `fee-charge.service.ts`, `payment-method.service.ts`, `scheduled.service.ts`, `helpers.ts`, `historicalStats.ts`) |
| Core Lib | `lib/stripe.ts`, `lib/stripe-client.ts`, `lib/utils/paymentCycle.ts` |
| DB Models | `Payment`, `PayoutCycle`, `Earning`, `FeeCharge`, `AppointmentConfirmation`, `CompanySettings` |
| Components | `components/payments/` (10 files) |
| Hooks | `hooks/payments/` (6 files) |
| Types | `types/payments.ts`, `types/dashboard.ts` |

#### Key Functionality

**Payment Cycle Flow:**
1. Bi-weekly `PayoutCycle` records are created (1st–15th, 16th–end of month)
2. Completed appointments generate `Earning` records linked to the active cycle
3. At cycle end: `AppointmentConfirmation` requests are sent to both parties
4. Auto-confirm runs after deadline (`confirmationDeadline`)
5. Confirmed earnings trigger `FeeCharge` creation (platform takes a % cut)
6. `FeeCharge` is charged to professional's Stripe payment method
7. Stripe webhook confirms payment → `FeeCharge.status = completed`

**Professional Payment Setup:**
- Professional adds their card via Stripe SetupIntent → stored as `stripeCustomerId` + `stripePaymentMethodId` on `Professional`
- `hasValidPaymentMethod` flag gates booking availability
- `paymentBlockedAt` disables bookings when fee charge fails

**Admin Controls:**
- `CompanySettings`: `company-cut`, `travel-rate`, `verified-badge-price` configurable via `api/settings/`
- Admin can waive fee charges (`FeeCharge.waivedAt`, `waivedBy`, `waivedReason`)
- Dispute resolution affects earning status (`disputed` → `waived`)

**Dashboard Components:**
- `PaymentDashboardCard`, `UpcomingEarningsCard`, `PendingConfirmationsCard`, `PendingFeesCard`
- `WeeklyBreakdownChart` (Chart.js / Recharts)
- `MonthlyBreakdownTable`
- `PaymentMethodCard`, `PaymentMethodDialog`, `RemovePaymentMethodDialog`

#### Observations

- The service layer is well-decomposed into single-responsibility files (best practice).
- `api/cron/` likely houses scheduled job triggers for cycle processing — worth verifying cron authentication.
- `scheduled.service.ts` probably handles the auto-confirm job — ensure idempotency (cron might fire multiple times).
- `FeeCharge` has a unique constraint on `(professionalId, cycleId)` — correctly prevents double-charging.
- **Stripe webhook** (`api/webhooks/stripe/`) handles async charge confirmations — must verify `Stripe-Signature` header.

---

### Module 7 — Professional Onboarding

**Purpose:** Multi-step application process for users becoming certified professional cuddlers.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/edit-profile/professional-application/`, `.../quiz/`, `.../quiz/cooldown/`, `.../status/`, `.../video/` |
| API Routes | `api/professionals/application/`, `api/professionals/onboarding/quiz/`, `api/professionals/onboarding/quiz/questions/`, `api/professionals/onboarding/quiz/submit/`, `api/professionals/onboarding/quiz/cooldown/`, `api/professionals/onboarding/video/complete/`, `api/professionals/onboarding/status/`, `api/professionals/verify/buy/`, `api/quizzes/`, `api/trainingvideos/`, `api/trainingvideos/upload/`, `api/trainingvideos/[id]/watch/` |
| DB Models | `ProfessionalApplication`, `ProOnboardingStatus` (enum), `ProQuizAttempt`, `TrainingVideo`, `TrainingVideoWatch`, `Quiz`, `QuizQuestion`, `QuizAttempt` |
| Components | `components/training/`, `components/trainingvideos/` |
| Hooks | (in dashboard pages) |

#### Key Functionality

**Onboarding State Machine** (`ProOnboardingStatus` enum):
```
FORM_PENDING → FORM_SUBMITTED → VIDEO_PENDING → QUIZ_PENDING
  → QUIZ_PASSED / QUIZ_FAILED → ADMIN_REVIEW → APPROVED / REJECTED / SUSPENDED
```

1. **Application form**: rate, venue type, video availability — creates `ProfessionalApplication`
2. **Training video**: must watch the onboarding video; `TrainingVideoWatch` tracks progress (`watchedSec`, `isCompleted`)
3. **Certification quiz**: timed quiz with per-question correctness tracking; `ProQuizAttempt` stores answers and score
4. **Quiz cooldown**: failed attempts have `nextEligibleAt` — cooldown page shown during lockout
5. **Admin review**: `ADMIN_REVIEW` state requires manual admin approval → moves to `APPROVED`
6. **Verified badge purchase**: `api/professionals/verify/buy/` — `isBadgePaid` flag; `verified-badge-price` company setting
7. **Application progress banner**: `ApplicationProgressBanner.tsx` mounted in dashboard layout shows onboarding progress to applicants

#### Observations

- `alreadyExperienced` flag skips certain onboarding steps — useful for existing professionals joining the platform.
- The quiz system is re-used for general user quizzes (`Quiz`, `QuizAttempt`) and pro onboarding (`ProQuizAttempt`) — the models are similar but separated, which is correct for independent tracking.
- Admin approval is manual — no SLA tracking or automated escalation.

---

### Module 8 — User Profiles & Social Features

**Purpose:** Profile viewing, editing, photo gallery, profile visit tracking, reviews, and social interactions.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/profile/[id]/`, `app/dashboard/edit-profile/[id]/`, `app/dashboard/profile-visits/`, `app/dashboard/users/`, `app/dashboard/users/[id]/` |
| API Routes | `api/profiles/[id]/`, `api/users/`, `api/users/[id]/`, `api/users/me/`, `api/users/upload/`, `api/users/check-username/`, `api/users/update-last-online/`, `api/users/update-online-status/`, `api/users/[id]/photos/`, `api/users/update-hear/`, `api/profile-visits/`, `api/reviews/` |
| Services | `lib/services/profiles.ts` |
| Lib | `lib/blob.ts`, `lib/validate-edit-profile.ts`, `lib/formatLastOnline.ts` |
| DB Models | `User`, `ProfileVisit`, `UserPhoto`, `Review` |
| Components | `components/profile/` (11 files) |
| Hooks | `hooks/useUserProfile.tsx`, `hooks/edit-profile/useProfile.ts`, `hooks/useLocationSearch.ts` |
| Types | `types/profile.ts`, `types/edit-profile.ts` |

#### Key Functionality

- **Profile header**: avatar, name, online status, last seen, rating
- **About section**: biography, relationship status, orientation, height, ethnicity, zodiac sign, etc.
- **Photo gallery**: multi-photo upload stored in Vercel Blob
- **Profile visits**: `ProfileVisit` logged on view; `profile-visits/` page shows who viewed your profile
- **Reviews**: star rating + text feedback; `ReviewDialog`, `ReviewsSection`, `ViewAllReviewsDialog`
- **Notes**: private user notes about other profiles (`Note` model); `NoteDialog.tsx`
- **Block/Report**: `BlockDialog.tsx`, `ReportDialog.tsx` available from profile
- **Payment acceptance methods**: professionals display accepted payment types (`PaymentAcceptanceMethodsDisplay.tsx`)
- **Discounts section**: professionals' discounts visible on profile
- **Last online**: formatted relative timestamp (`lib/formatLastOnline.ts`), updated via heartbeat API
- **Username check**: real-time availability check (`api/users/check-username/`)

#### Observations

- The `User` model has a rich set of personal attributes (zodiac sign, favorite color, media preferences) — appropriate for a social/therapeutic platform.
- `heardFrom` / `heardFromOther` track marketing acquisition — good for analytics.
- `profileImage` stored as a URL string — ensure old Vercel Blob URLs are handled when images are replaced.
- `lib/validate-edit-profile.ts` appears separate from Zod schemas in `lib/validations/` — potential duplication.

---

### Module 9 — Notifications System

**Purpose:** Multi-channel notification delivery: in-app (database), real-time (Pusher), and push notifications (Web Push / PWA).

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/notifications/` |
| API Routes | `api/notifications/`, `api/push/subscribe/` |
| Core Lib | `lib/notifications.ts`, `lib/push.ts` |
| DB Models | `Notification`, `PushSubscription` |
| Components | (notification list in dashboard) |

#### Key Functionality

**Three-layer notification pipeline:**
1. **Database** (`Notification` model): persisted in MongoDB, serves notification history
2. **Pusher** (`user-{userId}` channel): immediate real-time delivery via `new-notification` event
3. **Web Push**: VAPID-based push to PWA subscriptions stored in `PushSubscription`

**Notification types**: `message`, `appointment`, `payment`, `profile_visit`, `video_call`

**Specialized notification helpers** in `lib/notifications.ts`:
- `createProfileVisitNotification` (with 60-min rate limiting)
- `createMessageNotification` (with preview truncation)
- `createAppointmentNotification`
- `createPaymentNotification`
- `createVideoCallNotification`
- `createEarningConfirmedNotification`
- `createPayoutProcessedNotification`
- `createConfirmationRequestNotification`
- `createDisputeNotificationForAdmin`

**Rate limiting**: `hasRecentNotification()` checks for duplicate notifications within a time window

#### Observations

- Push configuration check (`isPushConfigured()`) gracefully degrades when VAPID keys aren't set.
- Pusher trigger errors are caught and logged but don't fail the notification — correct resilience pattern.
- The in-app `Notification` model uses `unread: Boolean` — consider adding a `readAt: DateTime?` for analytics.

---

### Module 10 — Admin Panel

**Purpose:** Platform administration — user management, professional oversight, content moderation, reports, settings, and analytics.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/` (admin-specific views inferred from API routes) |
| API Routes | `api/admin/` (multiple sub-routes), `api/settings/company-cut/`, `api/settings/travel-rate/`, `api/settings/verified-badge-price/`, `api/reports/user-reports/`, `api/reports/security-logs/`, `api/reports/surveys/`, `api/moderator/` |
| DB Models | `CompanySettings`, `Report`, `SecurityLog`, `SurveyResponse`, `FAQ`, `InfoContent` |
| Components | `components/admin/` |
| Types | `types/operations.ts` |

#### Key Functionality

- **User management**: view all users, toggle admin/moderator status, ban/suspend accounts
- **Professional management**: approve/reject/suspend applications, manually override onboarding status
- **Content settings**: `company-cut` (platform fee %), `travel-rate` (per-mile rate), `verified-badge-price`
- **Reports dashboard**: view user reports, update status, add admin response (`adminResponse`, `adminRespondedBy`, `adminRespondedAt`)
- **Security logs**: filtered view of `SecurityLog` events (login attempts, lockouts)
- **Survey responses**: view `SurveyResponse` NPS data
- **FAQ management**: `FAQ` model with ordering and active/inactive toggle
- **Info content**: `InfoContent` for Terms of Service, Privacy Policy (keyed content)
- **Dispute resolution**: admin resolves `Appointment.disputeStatus`
- **Fee charge management**: waive or retry `FeeCharge` records

#### Observations

- Admin routes should have middleware-enforced `isAdmin` checks — verify these exist at the route level, not just UI level.
- `CompanySettings` uses a `key/value` pattern — flexible but lacks type safety for the values (all `Float`).

---

### Module 11 — Moderation

**Purpose:** Platform safety and content moderation — warnings, restrictions, conversation blocking, and audit logging.

#### Files

| Layer | Files |
|---|---|
| API Routes | `api/moderator/` |
| DB Models | `ModerationAction`, `ConversationBlock`, `TemporaryRestriction`, `UserWarning` |
| Components | (inline in admin views) |

#### Key Functionality

- **Moderation actions** (`ModerationAction`): audit log of every moderator action with severity levels (`low/normal/high/critical`) and action types (`warn/flag/block_conversation/restrict_user/escalate/note/message_user`)
- **Conversation blocking** (`ConversationBlock`): time-limited or permanent conversation blocks, with unblock tracking
- **Temporary restrictions** (`TemporaryRestriction`): scope-limited restrictions (`messaging/booking/posting/all`) with automatic expiry via `expiresAt`
- **User warnings** (`UserWarning`): visible warnings to users with read tracking (`isRead`, `readAt`)
- **Warning endpoint** for users: `api/user/warnings/` — users can fetch and mark warnings as read

#### Observations

- Restriction enforcement depends on application-layer checks before each action (booking, messaging, etc.) — these checks need to be consistently applied across all relevant API routes.
- `ConversationBlock.expiresAt = null` means indefinite — a cron job should process expired restrictions.
- Good separation between moderator (operational) and admin (strategic) — `isModerator` flag on `User`.

---

### Module 12 — Community Forums

**Purpose:** Dual-forum system — a general community forum and a professionals-only forum.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/forum/`, `app/dashboard/forum/[id]/`, `app/dashboard/professional-forum/`, `app/dashboard/professional-forum/[id]/` |
| API Routes | `api/posts/`, `api/posts/[id]/`, `api/posts/[id]/replies/`, `api/professional-posts/`, `api/professional-posts/[id]/`, `api/professional-posts/[id]/replies/` |
| DB Models | `Post`, `Reply`, `ProfessionalPost`, `ProfessionalReply` |

#### Key Functionality

- **General forum** (`Post` + `Reply`): category-based posts with nested threaded replies (`parentReplyId`)
- **Professional forum** (`ProfessionalPost` + `ProfessionalReply`): mirror structure but scoped to professionals only — access gated by `Professional` profile
- Both reply systems support **infinite nesting** via self-referential `parentReplyId`
- Posts have: `title`, `content`, `category`, `authorId`
- Replies cascade-delete when parent post is deleted

#### Observations

- The `Professional` relation on `ProfessionalPost`/`ProfessionalReply` links posts to the professional's profile, not just the user — enabling a professional's forum activity to appear on their profile.
- No `likes`/`upvotes` model currently — this is a potential future feature.
- No full-text search on posts — the general `api/search/` may not cover forum content.

---

### Module 13 — Merchandise & E-Commerce

**Purpose:** Simple product marketplace with cart, checkout via Stripe, and order management.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/merchandise/`, `app/dashboard/merchandise/[id]/`, `app/dashboard/merchandise/cart/`, `app/dashboard/merchandise/checkout/`, `app/dashboard/orders/` |
| API Routes | `api/merchandise/`, `api/merchandise/[id]/`, `api/merchandise/cart/`, `api/users/[id]/orders/` |
| DB Models | `Merchandise`, `Cart`, `CartItem`, `Order`, `OrderItem`, `Payment` |
| Components | `components/merchandise/` |
| Hooks | `hooks/useCart.ts` |

#### Key Functionality

- **Product catalog** with stock management (`Merchandise.stock`, `isActive`)
- **Persistent cart** stored in DB per user (`Cart` + `CartItem`) — survives browser sessions
- **Unique cart constraint** (`@@unique([cartId, merchandiseId])`) — prevents duplicate line items
- **Stripe checkout**: `Payment` record linked to `Order` via `orderId`
- **Order history**: `app/dashboard/orders/` + `api/users/[id]/orders/`
- **Stripe webhook** handles order payment confirmation

#### Observations

- `Cart` is one-to-one with `User` (`userId String @unique`) — good design.
- Stock decrement on order should be transactional (or at least use optimistic locking) to prevent overselling — verify this in the checkout API route.
- The `Payment` model handles both appointments and orders via separate optional relations (`appointmentId?`, `orderId?`) — elegant but requires null-checking discipline.

---

### Module 14 — Training & Certification

**Purpose:** Video-based training library with progress tracking and certification quizzes for professionals.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/training/`, `app/dashboard/training/TrainingPageContent.tsx` |
| API Routes | `api/trainingvideos/`, `api/trainingvideos/upload/`, `api/trainingvideos/[id]/`, `api/trainingvideos/[id]/watch/`, `api/quizzes/`, `api/quizzes/[id]/questions/`, `api/quizzes/[id]/submit/` |
| DB Models | `TrainingVideo`, `TrainingVideoWatch`, `Quiz`, `QuizQuestion`, `QuizAttempt` |
| Components | `components/training/CertificationQuizTab.tsx`, `components/training/QuizComponent.tsx`, `components/training/TrainingVideosTab.tsx`, `components/trainingvideos/VideoCard.tsx`, `components/trainingvideos/VideoPlayerModal.tsx` |

#### Key Functionality

- **Video library**: `TrainingVideo` records with `url` (Vercel Blob), `durationSec`, `isActive`, `isProOnboarding` flag
- **Watch progress**: `TrainingVideoWatch` tracks `watchedSec` and `isCompleted` per user/video
- **Video upload**: `api/trainingvideos/upload/` — admin-only upload to Vercel Blob
- **Tab interface**: `CertificationQuizTab` + `TrainingVideosTab` in training page
- **General quiz system**: `Quiz` + `QuizQuestion` + `QuizAttempt` — separate from pro onboarding quizzes
- **Quiz results**: score, pass/fail, answer breakdown, `nextEligibleAt` for cooldown

#### Observations

- `isProOnboarding` flag on both `TrainingVideo` and `Quiz` links them to the onboarding flow — clean flag-based filtering.
- Video player modal (`VideoPlayerModal.tsx`) should handle seek prevention to enforce full watch requirements.

---

### Module 15 — Settings & User Preferences

**Purpose:** Account settings, privacy controls, and blocked user management.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/settings/`, `app/dashboard/settings/blocked-users/` |
| API Routes | `api/users/update-online-status/`, `api/users/update-hear/`, `api/blocks/` |
| DB Models | `User`, `Block` |
| Components | (settings page components) |

#### Key Functionality

- **Account settings**: email, password change, timezone preference (`User.timezone` using IANA IDs)
- **Online status toggle**: `User.status` + `api/users/update-online-status/`
- **Blocked users list**: `api/blocks/`, `settings/blocked-users/` page with unblock capability
- **Hear from tracking**: `api/users/update-hear/` updates `heardFrom`/`heardFromOther` for marketing attribution
- **Timezone management**: `lib/timezones.ts` provides IANA timezone list

---

### Module 16 — Help Center & Feedback

**Purpose:** In-app help widget and user feedback collection.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/feedback/` |
| API Routes | `api/feedback/` |
| DB Models | `Feedback`, `FAQ`, `InfoContent` |
| Components | `components/help-center/HelpCenterWidget.tsx` |

#### Key Functionality

- **Help Center Widget**: floating help button mounted in dashboard layout (`HelpCenterWidget.tsx`)
- **FAQ display**: driven by `FAQ` model (ordered, active/inactive)
- **Static content**: Terms of Service, Privacy Policy via `InfoContent` model (keyed entries)
- **User feedback form**: star rating + text → `Feedback` model; admin can respond (`adminFeedbackResponses`)

---

### Module 17 — Notes

**Purpose:** Private notes that any user (or admin/moderator) can attach to other users or professionals.

#### Files

| Layer | Files |
|---|---|
| Pages | `app/dashboard/notes/`, `app/dashboard/notes/[targetType]/[targetId]/` |
| API Routes | `api/notes/` |
| DB Models | `Note` |
| Components | `components/profile/NoteDialog.tsx` |

#### Key Functionality

- `Note` supports two target types: `targetUserId` (user) or `targetProfessionalId` (professional)
- Dynamic routing: `[targetType]/[targetId]` pattern supports both note target kinds
- `NoteDialog.tsx` accessible from profile pages for quick note creation

---

### Module 18 — Shared Infrastructure & Services

**Purpose:** Cross-cutting concerns: database client, email, storage, real-time plumbing, rate limiting, and shared utilities.

#### Files

| Category | Files |
|---|---|
| DB | `lib/prisma.ts` (singleton client) |
| Email | `lib/resend.ts`, `lib/services/email.ts` |
| Storage | `lib/blob.ts` (Vercel Blob wrappers) |
| Real-time | `lib/pusher.ts` (server + client singletons) |
| Payments | `lib/stripe.ts`, `lib/stripe-client.ts` |
| Push | `lib/push.ts` (VAPID / web-push) |
| Rate Limiting | `lib/services/rate-limit.ts` (DB-backed) |
| Blocking | `lib/services/blocking.service.ts` |
| Constants | `lib/constants.ts`, `lib/constants/us-cities.ts`, `lib/constants/us-states.ts`, `lib/constants/payment-acceptance-methods.ts`, `lib/constants/application-status.ts` |
| Utilities | `lib/utils.ts`, `lib/timezones.ts`, `lib/formatLastOnline.ts`, `lib/onboarding.ts` |
| Types | `lib/types.ts`, `lib/websocket/types.ts` |
| Validation | `lib/validations/auth.ts`, `lib/validations/professionals.ts` |

#### Key Patterns

- **Prisma singleton** (`lib/prisma.ts`): standard Next.js pattern for preventing connection pool exhaustion in dev hot-reload
- **Pusher**: `pusherServer` (Node.js, for triggering events) and `getPusherClient()` (browser singleton via `window.pusherClient`)
- **Stripe**: separate `stripe.ts` (server SDK) and `stripe-client.ts` (client-side `loadStripe`) — correct pattern
- **Rate limiting**: MongoDB-backed with `RateLimitRecord` — avoids external Redis dependency

---

## 5. UI Component Architecture

The UI is built on **shadcn/ui** (Radix UI primitives + Tailwind CSS 4):

### shadcn/ui Components (`components/ui/`)
`accordion`, `alert-dialog`, `alert`, `avatar`, `badge`, `button`, `calendar`, `card`, `checkbox`, `collapsible`, `command`, `dialog`, `drawer`, `dropdown-menu`, `form`, `input`, `label`, `pagination`, `popover`, `progress`, `radio-group`, `scroll-area`, `select`, `separator`, `sheet`, `sidebar`, `skeleton`, `slider`, `sonner`, `switch`, `table`, `tabs`, `textarea`, `tooltip`

### Domain Component Groups

| Group | Count | Notes |
|---|---|---|
| `admin/` | ~5 | Admin panel UI |
| `auth/` | ~3 | Login/register forms |
| `chat/` | ~8 | Chat bubbles, message list |
| `dashboard/` | ~6 | Banners, summary cards |
| `edit-profile/` | ~10 | Profile edit forms |
| `help-center/` | 1 | Floating widget |
| `layout/` | ~5 | Sidebar, header, banners |
| `merchandise/` | ~6 | Product cards, cart |
| `payments/` | 10 | Payment dashboard cards |
| `professionals/` | 12 | Discovery grid, filters, map |
| `profile/` | 11 | Profile sections |
| `training/` | 3 | Training tabs, quiz |
| `trainingvideos/` | 2 | Video card, player modal |

---

## 6. State Management Patterns

| Pattern | Usage |
|---|---|
| **Zustand** | Cart state, possibly global UI state (stores not found explicitly in dir listing) |
| **SWR** | Data fetching with caching/revalidation in hooks |
| **React Hook Form** | All form state |
| **React Context** | `UserProvider` (from `hooks/useUserProfile.tsx`) for session/user data |
| **URL State** | Filter parameters in professionals search |
| **Local State** | Component-level UI state (dialogs, tabs) |

---

## 7. Cross-Cutting Quality Observations

### ✅ Strengths
- **Well-structured service layer** for payments — single-responsibility files
- **Dual notification channels** (Pusher + Web Push) with graceful fallback
- **Idiomatic PWA setup** with manifest, icons, and push subscription
- **Proper Stripe patterns**: server-side secret key, client-side publishable key, webhook signature verification
- **Rich audit trail**: `SecurityLog`, `ModerationAction`, payment history with status snapshots
- **Cascade delete rules** carefully set on all Prisma relations
- **DB-backed rate limiting** — no external dependency needed

### ⚠️ Areas for Improvement

1. **Stale file**: `components/professionals/ProfessionalPageHeader--old.tsx` should be deleted.
2. **Duplicate bcrypt deps**: Both `bcrypt` and `bcryptjs` are in `package.json` — keep only `bcryptjs`.
3. **Schema comment mismatch**: `VideoSession` comments say "Chime Meeting Info" (legacy from AWS Chime migration).
4. **Untyped JSON fields**: `Conversation.readBy`, `Appointment.modificationHistory`, `VideoSession.mediaPlacement` use `Json?` — consider typed interfaces or companion models.
5. **API version casting**: `stripe.ts` uses `as any` for `apiVersion` — pin to an actual supported Stripe API version string.
6. **Missing stores directory**: `src/stores/` was listed but appears empty — Zustand state may be co-located in hooks.
7. **Restriction enforcement gap**: `TemporaryRestriction` and `ConversationBlock` expiry requires either a cron job or runtime checks — ensure the cron in `api/cron/` handles this.
8. **Pro forum access gate**: Verify `api/professional-posts/` enforces that the caller has an `APPROVED` professional status.
9. **Cart race condition**: Merchandise checkout should decrement `Merchandise.stock` atomically to prevent overselling.
10. **Video signal route**: `api/video/signal/` may be unused if Daily.co handles all WebRTC signaling internally.

---

## 8. API Surface Summary

| Domain | Route Count |
|---|---|
| Auth | 8 |
| Users | 11 |
| Professionals | 10 |
| Appointments | 5 |
| Messaging | 4 |
| Payments | 9 |
| Video | 7 |
| Notifications | 2 |
| Community | 6 |
| Merchandise | 4 |
| Admin/Moderator | 8+ |
| Misc (search, geocode, push, etc.) | 10 |
| **Total** | **~85** |

---

## 9. Module Dependency Map

```mermaid
flowchart TD
  Auth["Module 1\nAuth & Identity"]
  Discovery["Module 2\nProfessional Discovery"]
  Booking["Module 3\nAppointments & Booking"]
  Messaging["Module 4\nMessaging & Chat"]
  Video["Module 5\nVideo Sessions"]
  Payments["Module 6\nPayments & Earnings"]
  Onboarding["Module 7\nPro Onboarding"]
  Profile["Module 8\nUser Profiles"]
  Notifications["Module 9\nNotifications"]
  Admin["Module 10\nAdmin Panel"]
  Moderation["Module 11\nModeration"]
  Forums["Module 12\nCommunity Forums"]
  Merch["Module 13\nMerchandise"]
  Training["Module 14\nTraining"]
  Settings["Module 15\nSettings"]
  HelpFeedback["Module 16\nHelp & Feedback"]
  Notes["Module 17\nNotes"]
  Infra["Module 18\nInfrastructure"]

  Auth --> Discovery
  Auth --> Booking
  Auth --> Messaging
  Auth --> Video
  Auth --> Payments
  Auth --> Profile
  Auth --> Settings
  
  Discovery --> Booking
  Discovery --> Messaging
  Discovery --> Profile
  
  Booking --> Payments
  Booking --> Messaging
  Booking --> Video
  
  Onboarding --> Training
  Onboarding --> Admin
  Onboarding --> Payments

  Booking --> Notifications
  Messaging --> Notifications
  Video --> Notifications
  Payments --> Notifications

  Admin --> Payments
  Admin --> Moderation
  Admin --> Onboarding
  
  Infra --> Auth
  Infra --> Booking
  Infra --> Messaging
  Infra --> Payments
  Infra --> Notifications
```
