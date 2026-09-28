# Hug Harmony — Modernization & Fix Plan

> **Node:** v24.15.0 | **npm:** 11.14.1 | **Next.js:** 16 (App Router) | **React:** 19
> **Approach:** Bottom-up (infra → auth → core features → advanced features → admin)

---

## Guiding Principles

1. **Fix foundations first** — broken infra/auth poisons every module above it
2. **Declutter before building** — remove dead code, duplicate deps, stale files before touching logic
3. **Modern patterns throughout** — Server Components, Server Actions, `next-safe-action`, typed routes
4. **Test isolation then integration** — each module must work standalone before wiring together
5. **Zero feature loss** — every existing feature stays; we're upgrading, not rewriting

---

## Global Modernization Baseline (applies to EVERY phase)

These are done progressively as each module is touched:

| Concern | Old | New |
|---|---|---|
| Data fetching in pages | `useEffect + fetch` | Server Components + `fetch` w/ caching |
| Mutations | `fetch` in handlers | **Server Actions** (`"use server"`) |
| Form handling | React Hook Form + manual fetch | React Hook Form + Server Actions |
| API validation | Ad-hoc or no Zod | Zod schemas on every API route input |
| Error handling | `try/catch` logging | Typed `Result<T, E>` pattern + error boundaries |
| Loading states | Manual `useState` | `loading.tsx` + `Suspense` boundaries |
| Not-found states | Conditional renders | `not-found.tsx` per route segment |
| Session access | `getServerSession()` calls | `auth()` helper (Next-Auth v5 pattern) |
| Route protection | Middleware only | Middleware + Server Component checks |
| Date handling | `moment` (remove it) | `date-fns` + `date-fns-tz` (already present) |
| Styling | Tailwind + styled-components | **Tailwind only** (remove styled-components) |
| Toast | sonner | Keep sonner (already modern) |

---

## Phase Order & Rationale

```
Phase 0  Infrastructure Cleanup      (no deps, unblocks everything)
Phase 1  Auth & Identity             (every other module needs a session)
Phase 2  User Profiles & Settings    (needed by discovery, messaging, payments)
Phase 3  Professional Discovery      (needed before booking can exist)
Phase 4  Professional Onboarding     (gates booking & payment; depends on training)
Phase 5  Training & Certification    (part of onboarding; semi-isolated)
Phase 6  Appointments & Booking      (core transaction; needs pro + user)
Phase 7  Messaging & Chat            (needs conversations + proposals from booking)
Phase 8  Notifications               (cross-cutting; wired in Phase 6–7)
Phase 9  Video Sessions              (needs appointment IDs)
Phase 10 Payments & Earnings         (needs completed appointments)
Phase 11 Community Forums            (social; low risk, low deps)
Phase 12 Merchandise & E-Commerce    (isolated e-commerce silo)
Phase 13 Notes                       (tiny; depends on user/professional IDs)
Phase 14 Help Center & Feedback      (static-ish; lowest risk)
Phase 15 Admin Panel                 (needs all data models stable first)
Phase 16 Moderation                  (sub-system of admin; last)
```

---

## Phase 0 — Infrastructure Cleanup

**Goal:** Get the project compiling cleanly, remove all cruft, align dependencies.

### 0.1 — Dependency Audit & Cleanup
- [x] Remove `bcrypt` — keep only `bcryptjs` (pure JS, works in Edge/serverless)
- [x] Remove `moment` — fully replaced by `date-fns` (already installed)
- [x] Remove `styled-components` + `@types/styled-components` — Tailwind is the styling system
- [x] Remove `data-fns` (typo package, not `date-fns`) — check what imported it
- [x] Remove `button`, `add` — mystery packages, almost certainly transitive noise
- [x] Remove `fs` (`"fs": "^0.0.1-security"`) — use Node built-in, not npm package
- [x] Audit calendar libraries � kept `react-big-calendar` (only one used), removed `@fullcalendar/*` + `react-calendar`, migrated to `dateFnsLocalizer` vs `@fullcalendar/*` vs `react-calendar` — pick **one** calendar library
- [x] `leaflet` kept in deps (actively used in 3 components) + `@types/leaflet` + `@types/react-leaflet` from devDeps if used in prod
- [x] Pin Stripe `apiVersion` to `2026-02-25.clover` � removed `as any` cast — remove `as any` cast

### 0.2 — Stale Files
- [x] Delete `components/professionals/ProfessionalPageHeader--old.tsx`
- [x] Clean all commented-out import blocks (layout.tsx) (e.g., `EmailVerificationBanner` in layout)
- [x] Remove `src/middleware.ts` dead comment blocks referencing `VERIFICATION_REQUIRED_ROUTES`

### 0.3 — Environment & Config
- [x] Create `.env.example` with all required keys documented (currently missing)
- [x] Remove AWS S3 from `next.config.ts` remotePatterns from `next.config.ts` `remotePatterns` (S3 bucket still listed)
- [x] Update `vercel.json` cron schedules (*/15min appointments, 1st+16th payments) with cron schedule for `api/cron/process-payouts` and `api/cron/update-appointments`
- [x] TypeScript strict check passes � 0 errors pass (tsconfig already has `strict: true` ✅)

### 0.4 — Prisma Cleanup
- [x] Update `VideoSession` schema comments: "Chime" ? "Daily.co": "Chime Meeting Info" → "Daily.co Meeting Info"
- [x] Add typed interfaces for all `Json?` fields (`lib/db-types.ts`): `Conversation.readBy`, `Appointment.modificationHistory`, `VideoSession.mediaPlacement`
- [x] `@@map` not needed � MongoDB collection names acceptable on models that need cleaner collection names

### 0.5 — Shared Error & Response Utilities
- [x] Create `src/lib/api-response.ts` � typed `ok()`, `err()`, `unauthorized()`, etc. — typed `ok()`, `err()`, `unauthorized()`, `notFound()`, `badRequest()` helpers used by all API routes
- [x] Create `src/lib/errors.ts` � `AppError`, `ValidationError`, `NotFoundError`, etc. — typed error classes (`AppError`, `ValidationError`, `NotFoundError`)

**Deliverable:** `npm run build` passes clean. Zero TS errors. Consistent dep set.

---

## Phase 1 — Auth & Identity

**Goal:** Rock-solid auth that works across credentials + all 3 OAuth providers, with proper session management and security.

### 1.1 — NextAuth Cleanup & Hardening
- [x] Extract auth config from `lib/auth.ts` to `auth.config.ts` (NextAuth v5 convention, eases future upgrade)
- [x] Create `src/lib/session.ts` — single `getSession()` helper for Server Components (replaces scattered `getServerSession(authOptions)` calls)
- [ ] Add `requireAuth()` Server Component helper that throws to `not-found` or redirects
- [ ] Add `requireAdmin()` and `requireModerator()` helpers
- [x] Verify `accessToken` expiry in JWT callback (synced to 30d) (currently `7d` — inconsistent with session `maxAge: 30d`)

### 1.2 — Registration Flow
- [x] Add Server Action for registration (`actions/auth/register.ts`) (`actions/auth/register.ts`)
- [x] Validate all inputs with Zod before DB write before DB write
- [ ] Add duplicate email check before `prisma.user.create`
- [ ] Rate-limit registration endpoint (use existing `rate-limit.ts` service)
- [ ] Return typed error messages to form

### 1.3 — Email Verification
- [ ] Verify token expiry is enforced (check `expiresAt` comparison in verify route)
- [x] Add resend-cooldown check (60s default) (prevent email spam)
- [ ] Modern email template via Resend React Email (replace raw HTML strings)

### 1.4 — Password Reset
- [ ] Verify token is single-use (deleted after use)
- [ ] Add rate limiting to `forgot-password` route
- [ ] Update email template (Resend React Email)

### 1.5 — Middleware Modernization
- [ ] Replace `withAuth` (NextAuth v4) with custom `middleware.ts` using `auth()` (v5-compatible pattern)
- [ ] Move route-protection logic to a clean matcher config
- [ ] Remove dead comment blocks
- [ ] Verify `api/users/update-online-status` comment ("Lambda calls this") is updated (no Lambda anymore)

### 1.6 — Security Hardening
- [ ] Verify `failedLoginAttempts` lockout is tested end-to-end
- [ ] Ensure `lastLoginIp` is recorded from request headers
- [ ] Verify `SecurityLog` is written on: login success, login failure, lockout, password reset

**Deliverable:** Login, register, verify-email, reset-password all work. OAuth flows work. Session available in Server Components. Admin/mod routes protected.

---

## Phase 2 — User Profiles & Settings

**Goal:** Profile view/edit works cleanly, photos upload correctly, settings persist.

### 2.1 — Profile Display (Server Component)
- [x] Convert `app/dashboard/profile/[id]/page.tsx` to full Server Component
- [x] Data fetching via `lib/services/profiles.ts` directly (not via `api/profiles/[id]/`)
- [x] Add `not-found.tsx` for invalid user IDs
- [x] Add proper `loading.tsx` with `ProfileSkeleton`

### 2.2 — Edit Profile
- [x] Consolidate `lib/validate-edit-profile.ts` into `lib/validations/` Zod schemas (remove duplication)
- [x] Convert profile save to Server Action (`actions/profile/update.ts`)
- [x] Username availability check: add debounce + optimistic feedback in UI (Already handled in Registration Flow)

### 2.3 — Photo Gallery
- [x] Verify Vercel Blob upload from `api/users/upload/` works with current `@vercel/blob` version
- [x] Add file type + size validation on upload (Already existed in `api/users/upload/route.ts`)
- [x] Add optimistic UI on photo add/delete (Existed natively in state updates)

### 2.4 — Profile Visits
- [ ] Verify `createProfileVisitNotification` is called from profile view
- [ ] Ensure self-visits are filtered (already has `visitorId === visitedUserId` check ✅)

### 2.5 — Settings Page
- [ ] Online status toggle: ensure Pusher event fires on status change
- [ ] Timezone selector: use `lib/timezones.ts` (IANA list) with searchable select
- [ ] Blocked users: paginate if list is large

### 2.6 — Typing
- [ ] Consolidate `lib/types.ts` with `types/profile.ts` and `types/edit-profile.ts` — remove duplicated `User` type definition

**Deliverable:** Profile pages fully Server-Component-rendered. Edit/save via Server Actions. Photo upload works. Settings persist.

---

## Phase 3 — Professional Discovery

**Goal:** Professionals grid, filters, map, and individual profile pages all work correctly and fast.

### 3.1 — Listing Page (Server Component + Client Filters)
- [x] Convert listing to hybrid: Server Component fetches initial data, Client Component handles filter state
- [ ] URL-based filter state (search params) — enables shareable filter URLs and back-button preservation
- [x] Add `loading.tsx` with skeleton grid
- [ ] Paginate results (currently all-at-once?) — add cursor-based pagination

### 3.2 — Filters
- [x] Consolidate filter state into URL params (no more local hook state for shareable filters)
- [x] `useFilters` hook reads from URL search params
- [x] Mobile filter sheet: persist filter state correctly across sheet open/close

### 3.3 — Map View
- [ ] `DynamicMap.tsx` is already dynamic-imported (good ✅) — verify leaflet SSR guard
- [x] Geocoding: cache geocode results (avoid repeat API calls for same address)
- [x] Remove `hugharmony-files-prod.s3.us-east-2.amazonaws.com` from `next.config.ts` image patterns (S3 no longer used)

### 3.4 — Professional Profile Page
- [x] Convert to Server Component (Migrated into Profile page)
- [ ] Add availability widget (fetch availability slots inline)
- [x] Add reviews section with pagination
- [x] Add payment acceptance method icons
- [x] Booking CTA button links to `dashboard/appointments/book/[id]`

### 3.5 — Search
- [ ] `api/search` — add Zod validation, rate limiting
- [x] Return structured results by type (users vs professionals)
- [ ] Debounce in `SearchInput` component already present ✅ — verify it uses `useDebounce`

**Deliverable:** Professionals page fully renders SSR. Filters update URL. Map works. Individual pro pages load fast via Server Component.

---

## Phase 4 — Professional Onboarding

**Goal:** Full application → video → quiz → admin-review → approved flow works end-to-end.

### 4.1 — Application State Machine
- [ ] Create `lib/services/onboarding.ts` service consolidating all status transitions
- [ ] Validate status transitions server-side (can't skip VIDEO_PENDING → QUIZ_PENDING)
- [ ] `api/professionals/onboarding/status/` — return full status + next required step

### 4.2 — Application Form
- [ ] Zod validation on form submission
- [ ] Server Action for form save
- [ ] Handle `alreadyExperienced` flow (skip video step)

### 4.3 — Video Watch Gate
- [x] `TrainingVideoWatch.watchedSec` must reach `TrainingVideo.durationSec * 0.9` (90%) before marking complete
- [x] Prevent seek-ahead: video player emits progress events, server validates on completion call
- [ ] `api/professionals/onboarding/video/complete/` — verify it checks watch completion

### 4.4 — Quiz System
- [ ] Questions served one at a time or all at once — pick consistent approach
- [ ] `api/professionals/onboarding/quiz/submit/` — verify scoring logic
- [x] Cooldown: `nextEligibleAt` must be enforced server-side (not just UI)
- [x] Cooldown page shows countdown timer

### 4.5 — Admin Review
- [ ] `admin/professionals/[id]/` — approve/reject with reason
- [x] On `APPROVED`: create `Professional` record linked to application
- [ ] Email notification on status change (Resend)

### 4.6 — Verified Badge
- [ ] `api/professionals/verify/buy/` — Stripe payment for badge
- [x] Set `isBadgePaid` + `isVerified` after payment confirmed (Webhook functional)

**Deliverable:** Complete onboarding flow works. Status machine is server-enforced. Video + quiz gate functions. Admin approval creates a professional.

---

## Phase 5 — Training & Certification

**Goal:** Training video library works for all users; quiz system functional for certification.

### 5.1 — Video Library
- [ ] `TrainingVideosTab` fetches from `api/trainingvideos/` — convert to Server Component where possible
- [x] `VideoCard` shows progress bar from `TrainingVideoWatch`
- [ ] `VideoPlayerModal` — progress reporting to `api/trainingvideos/[id]/watch/` on `timeupdate`
- [x] Admin video upload: Integrated `@vercel/blob/client` for secure client-side multipart upload

### 5.2 — Quiz System (General)
- [ ] `QuizComponent` — handle timer if needed (currently no timer?)
- [ ] `CertificationQuizTab` — fetch quiz by `isProOnboarding` flag correctly
- [x] Results view: securely renders correct answers using server-provided results map
- [x] Admin quiz management: `admin/quizzes/` CRUD migrated to secure Server Actions

**Deliverable:** Training videos stream correctly. Progress saves. Quizzes submit and score correctly.

---

## Phase 6 — Appointments & Booking

**Goal:** Full booking flow works: pick professional → pick slot → confirm → appointment created.

### 6.1 — Booking Page
- [ ] `dashboard/appointments/book/[id]` — load professional availability as Server Component
- [x] Date picker shows only available slots
- [x] Handle venue selection (host/visit/video)
- [x] Calculate rate + travel fee if venue is `visit` (using `calculateTravelCost` Server Action)
- [ ] Booking Server Action or API call → creates `Appointment` + `Payment` (pending)

### 6.2 — Appointment List
- [ ] Dashboard appointments view — filter by status tabs (upcoming/ongoing/completed/cancelled)
- [ ] Add calendar view (pick **one** library: `@fullcalendar/react` — it's the most feature-rich of the three installed)
- [ ] ICS export for adding to external calendars (`ics` library already present ✅)

### 6.3 — Availability Management (Professional side)
- [ ] `ManageAvailabilityPage.tsx` — drag-and-drop slot management via `@dnd-kit/core` ✅
- [ ] Bulk import via `api/professionals/availability/bulk/`
- [ ] `AvailabilityOverride` — block date ranges (vacation, etc.)
- [ ] Validate no appointment conflicts on override creation

### 6.4 — Proposal Flow
- [ ] Proposals created in chat → shown as special message cards
- [ ] Accept → creates `Appointment` automatically
- [ ] Reject → updates proposal status
- [ ] Expired proposals (after `endTime` passes without action)

### 6.5 — Disputes
- [ ] `api/disputes/` — users can flag dispute on appointment
- [ ] Admin sees disputed appointments in `admin/appointments/`
- [ ] Dispute resolution updates `disputeStatus` + notifies both parties

**Deliverable:** Full booking round-trip works. Availability management works for professionals. Proposals work in chat thread. Calendar views functional.

---

## Phase 7 — Messaging & Chat

**Goal:** Real-time messaging works reliably across all message types with correct Pusher auth.

### 7.1 — Conversation List
- [ ] Convert conversation list to Server Component (initial load)
- [ ] Pusher subscription on client for new message events → optimistic update
- [ ] `readBy` field: mark conversation as read when opened, update `Conversation.readBy`
- [ ] Add typed interface for `readBy` JSON field (`Record<userId, ISO_string>`)

### 7.2 — Message Thread
- [ ] Virtualize message list for performance (long conversations)
- [ ] Image/audio upload: verify Vercel Blob upload from client side
- [ ] System messages styled differently
- [ ] Soft-deleted messages shown as "Message deleted"

### 7.3 — Pusher Auth
- [ ] `api/pusher/auth/` — verify it uses `accessToken` from session correctly
- [ ] Presence channels for online status display

### 7.4 — Block System
- [ ] `lib/services/blocking.service.ts` — `canMessage(userId, targetId)` check before every message send
- [ ] Block check on conversation open (redirect if blocked)

### 7.5 — Travel Calculation Cards
- [ ] `TravelCalculation` message cards rendered inline
- [ ] Geocode round-trip displayed (distance + fee)

**Deliverable:** Messages send and receive in real-time. Read receipts work. Blocked users can't message. Proposals appear inline. Audio/image messages upload and display.

---

## Phase 8 — Notifications

**Goal:** All notification types deliver correctly across all three channels.

### 8.1 — In-App Notifications
- [ ] `dashboard/notifications/` — paginate (not all at once)
- [ ] Mark all as read endpoint
- [ ] Notification badge count in sidebar — Pusher-updated in real-time
- [ ] Add `readAt: DateTime?` field to `Notification` model for analytics

### 8.2 — Pusher Real-Time
- [ ] Verify `user-{userId}` private channel auth works
- [ ] `new-notification` event triggers badge update in sidebar
- [ ] `video_call` event triggers `IncomingCallDialog`

### 8.3 — Web Push
- [ ] `api/push/subscribe/` — verify VAPID setup
- [ ] `ServiceWorker` handles push events → shows OS notification
- [ ] Notification click → deep-links to relevant page

### 8.4 — Rate Limiting
- [ ] `hasRecentNotification()` — verify it runs for all notification types
- [ ] Profile visit: 60-min dedup ✅ — apply same to other types where appropriate

**Deliverable:** Notifications appear in-app, as real-time Pusher events, and as OS push notifications. Badge count is accurate.

---

## Phase 9 — Video Sessions

**Goal:** Video call flow works end-to-end with Daily.co.

### 9.1 — Session Creation
- [ ] `api/video/create/` — creates Daily.co room + `VideoSession` record
- [ ] Fix misleading "Chime" comments in schema and code
- [ ] Remove or repurpose `api/video/signal/` (confirm if used or dead code)

### 9.2 — Join & Leave
- [ ] `api/video/join/[sessionId]/` — returns attendee token for Daily.co
- [ ] `api/video/leave/[sessionId]/` — records `leftAt`
- [ ] `api/video/end/[sessionId]/` — marks session `COMPLETED`, records `actualEnd`

### 9.3 — In-Call UI
- [ ] `useVideoCall.ts` — clean up event listener lifecycle (no leaks)
- [ ] Handle `NO_SHOW` status when neither party joins within X minutes
- [ ] Handle `FAILED` status on Daily.co room error

### 9.4 — Incoming Call Dialog
- [ ] `IncomingCallDialog` — listens for `video_call` Pusher notification
- [ ] Accept → navigates to `dashboard/video-session/[id]`
- [ ] Decline → notifies caller (Pusher event back)
- [ ] Auto-dismiss after 30s (no answer)

**Deliverable:** Video call can be initiated, joined, and ended. Status machine transitions correctly. No-show handling works.

---

## Phase 10 — Payments & Earnings

**Goal:** Complete payment cycle runs end-to-end: earning created → confirmed → fee charged via Stripe.

### 10.1 — Stripe Payment Method Setup
- [ ] `PaymentMethodDialog` — Stripe SetupIntent flow
- [ ] On success: save `stripeCustomerId`, `stripePaymentMethodId`, card details to `Professional`
- [ ] `RemovePaymentMethodDialog` — detach from Stripe + clear DB fields
- [ ] `hasValidPaymentMethod` gates booking availability (check in booking API)

### 10.2 — Payment Cycle
- [ ] `api/cron/process-payouts/` — verify idempotency (re-run safe)
- [ ] `PayoutCycle` creation: verify 1st/16th logic in `lib/utils/paymentCycle.ts`
- [x] Update `vercel.json` cron schedules (*/15min appointments, 1st+16th payments) cron entry for this endpoint

### 10.3 — Appointment Confirmation
- [ ] Dual-confirmation: both client and professional must confirm (or auto-confirm after deadline)
- [ ] `api/payments/confirmation/` — submit confirmation
- [ ] Dispute flow: disagreement → `disputed` status → admin review

### 10.4 — Fee Charging
- [ ] `FeeCharge` creation and Stripe charge: verify Stripe Payment Intent flow
- [ ] Webhook `api/webhooks/stripe/` — handle `payment_intent.succeeded` + `payment_intent.payment_failed`
- [ ] Retry logic: `nextRetryAt` cron retry for failed charges
- [ ] Admin waiver: `waivedAt` + `waivedBy` + `waivedReason` set via `admin/payments/`

### 10.5 — Earnings Dashboard
- [ ] `PaymentDashboardCard` — current cycle summary
- [ ] `WeeklyBreakdownChart` + `MonthlyBreakdownTable`
- [ ] `UpcomingEarningsCard` — show pending confirmations
- [ ] `PendingFeesCard` — show outstanding fee charges
- [ ] `PendingConfirmationsBanner` + `CycleEarningsBanner` in layout — verify data hooks

### 10.6 — Stripe Webhook Security
- [ ] Verify `Stripe-Signature` header validation in `api/webhooks/stripe/`
- [ ] Idempotency: check event already processed before acting

**Deliverable:** Professional adds payment method. Completed appointments create earnings. Cycle end triggers fee collection. Stripe webhook confirms/fails charges. Dashboard shows accurate data.

---

## Phase 11 — Community Forums

**Goal:** Both forums (general + professionals-only) work with threaded replies.

### 11.1 — General Forum
- [ ] Forum listing: Server Component, paginated by latest activity
- [ ] Post detail: Server Component for initial load, client for reply submission
- [ ] Reply nesting: render threaded (max 3 levels visually, unlimited in DB)
- [ ] Create/edit/delete posts via Server Actions

### 11.2 — Professional Forum
- [ ] Gate access: `isApproved` professional check on every API call
- [ ] Same structure as general forum
- [ ] Show poster's professional card on replies

### 11.3 — TipTap Rich Text
- [ ] `@tiptap/react` + `@tiptap/starter-kit` ✅ — wire up for post creation
- [ ] Sanitize output before storing (strip scripts)

**Deliverable:** Both forums render, post/reply creation works, access control enforced.

---

## Phase 12 — Merchandise & E-Commerce

**Goal:** Full shopping cart → Stripe checkout → order confirmation flow.

### 12.1 — Catalog
- [ ] Product listing: Server Component
- [ ] Product detail: Server Component + add-to-cart client action
- [ ] `isActive` + `stock > 0` filter

### 12.2 — Cart
- [ ] `useCart` hook — optimistic updates via SWR
- [ ] Cart persists in DB (not localStorage) ✅
- [ ] Quantity update + remove item

### 12.3 — Checkout
- [ ] Stripe Payment Intent created on checkout initiation
- [ ] Atomic stock decrement on order creation (prevent overselling)
- [ ] Order created with `status: pending` → webhook upgrades to `paid`
- [ ] Webhook handler in `api/webhooks/stripe/` — disambiguate order vs appointment payments

### 12.4 — Order History
- [ ] `dashboard/orders/` — list with status chips
- [ ] `api/users/[id]/orders/` — paginated

**Deliverable:** Cart, checkout, payment, and order history all work. Stock managed correctly.

---

## Phase 13 — Notes

**Goal:** Notes on users/professionals create/read/delete correctly.

- [ ] `NoteDialog.tsx` — create note via Server Action
- [ ] `dashboard/notes/` — list all authored notes
- [ ] `[targetType]/[targetId]` — view notes for a specific target
- [ ] Delete note — author-only

**Deliverable:** Notes create and display correctly for both user and professional targets.

---

## Phase 14 — Help Center & Feedback

**Goal:** FAQ, static content, feedback form, and help widget all work.

- [ ] `HelpCenterWidget` — fetch FAQ from `api/faq` (or directly via Server Component)
- [ ] FAQ managed by admin (CRUD on `FAQ` model)
- [ ] Terms/Privacy: `InfoContent` records with `key: "terms"` / `key: "privacy"` render at static routes
- [ ] Feedback form → `api/feedback/` → creates `Feedback` record
- [ ] Admin feedback response: `adminFeedbackResponses` relation

**Deliverable:** Help widget shows FAQ. Feedback submits. Terms/Privacy accessible.

---

## Phase 15 — Admin Panel

**Goal:** Full admin dashboard works for all management tasks.

### 15.1 — User Management
- [ ] List with filters (status, role, date)
- [ ] View user detail + all linked data
- [ ] Ban: sets `User.status = "banned"` — verify middleware blocks banned sessions
- [ ] Restrict: creates `TemporaryRestriction`
- [ ] Warn: creates `UserWarning` + notification
- [ ] Photos: admin can view/delete user photos

### 15.2 — Professional Management
- [ ] Application review queue (`ADMIN_REVIEW` status)
- [ ] Approve/reject with reason → email notification
- [ ] Fee charge management: view, waive, trigger retry

### 15.3 — Content Management
- [ ] FAQ CRUD
- [ ] Info content (Terms, Privacy) editor with TipTap
- [ ] Training video upload/management
- [ ] Quiz management (questions CRUD)

### 15.4 — Reports
- [ ] User reports queue with priority filtering
- [ ] Admin response + status update
- [ ] Security logs viewer with event type filter
- [ ] Survey responses with basic aggregation

### 15.5 — Health Dashboard
- [ ] `admin/health/` — API performance, data volume, vendor metrics
- [ ] Payment system health (`api/cron/process-payouts?action=health`)

### 15.6 — Settings
- [ ] Company cut %: input → `api/settings/company-cut/`
- [ ] Travel rate per mile: `api/settings/travel-rate/`
- [ ] Verified badge price: `api/settings/verified-badge-price/`

### 15.7 — Admin Protection
- [ ] All `api/admin/*` routes: verify server-side `isAdmin` check (not just middleware)
- [ ] `api/moderator/*` routes: verify server-side `isAdmin || isModerator` check

**Deliverable:** Admins can manage every aspect of the platform. All admin routes are properly protected.

---

## Phase 16 — Moderation

**Goal:** Moderators can take all required actions with full audit trail.

- [ ] `api/admin/moderation/actions/` — log every action to `ModerationAction`
- [ ] `api/admin/conversations/[id]/block/` — create `ConversationBlock`
- [ ] `api/admin/users/[id]/restrict/` — create `TemporaryRestriction`
- [ ] `api/admin/users/[id]/warn/` — create `UserWarning`
- [ ] Expiry enforcement: cron job or runtime check for `TemporaryRestriction.expiresAt`
- [ ] `api/admin/moderation/audit/` — audit log viewer
- [ ] Moderator access: `admin/moderators/` — list/promote/demote moderators

**Deliverable:** Full moderation toolkit functional. All actions logged. Restrictions enforced.

---

## Cross-Cutting Tasks (Throughout All Phases)

### Error Boundaries
- [ ] Add `error.tsx` to every major route segment
- [ ] Global `app/error.tsx` catches unhandled errors

### SEO & Metadata
- [ ] Add `generateMetadata()` to all public-facing pages
- [ ] OG image generation for professional profiles

### Performance
- [ ] Add `React.cache()` to expensive DB queries in Server Components
- [ ] Add `unstable_cache` for semi-static data (FAQ, settings)
- [ ] Image optimization: ensure all `<img>` tags use Next.js `<Image />`
- [x] Remove `moment` import chains (saves ~70KB bundle)
- [ ] Remove `styled-components` (saves ~30KB + eliminates FOUC risk)

### Testing Strategy (per phase)
1. **Unit tests**: service functions (payments, notifications, onboarding state machine)
2. **Integration tests**: API routes with mocked DB
3. **E2E smoke tests**: Playwright for critical paths (auth, booking, payment)

---

## Module-Dependency Quick Reference

```
Phase 0  ──────────────────────────────> All phases depend on clean infra
Phase 1  (Auth)  ──────────────────────> Phases 2–16 all need valid sessions
Phase 2  (Profiles) ──────────────────> Phase 3, 6, 7, 10
Phase 3  (Discovery) ─────────────────> Phase 6 (booking), Phase 7 (messaging)
Phase 4  (Onboarding) ────────────────> Phase 5 (training deps)
Phase 5  (Training) ──────────────────> Phase 4 (feeds back into onboarding)
Phase 6  (Appointments) ──────────────> Phase 7, 8, 9, 10
Phase 7  (Messaging) ─────────────────> Phase 8 (notification triggers)
Phase 8  (Notifications) ─────────────> Used everywhere once wired
Phase 9  (Video) ─────────────────────> Phase 10 (video sessions = earnings)
Phase 10 (Payments) ──────────────────> Phase 15 (admin payment management)
Phase 11 (Forums) ────────────────────> Standalone (just needs auth)
Phase 12 (Merch) ─────────────────────> Standalone (just needs auth + Stripe)
Phase 13 (Notes) ─────────────────────> Standalone (just needs user/pro IDs)
Phase 14 (Help) ──────────────────────> Standalone (just needs auth)
Phase 15 (Admin) ─────────────────────> All data models must be stable
Phase 16 (Moderation) ────────────────> Phase 15 (sub-system of admin)
```
