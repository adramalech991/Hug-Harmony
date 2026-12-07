# Hug Harmony — Modular Architecture

The codebase is organized as **vertical feature modules** under `src/modules/<feature>/`, with thin Next.js App Router routes/pages in `src/app/` and shared infrastructure/UI primitives in `src/lib/`, `src/components/`, and `src/hooks/`.

---

## Directory Layout

```
src/
├── app/                   # Next.js App Router pages & /api/* route handlers (thin entrypoints)
├── modules/               # 13 vertical domain modules
│   ├── admin/
│   ├── appointments/
│   ├── auth/
│   ├── dashboard/
│   ├── help-center/
│   ├── merchandise/
│   ├── messaging/
│   ├── notifications/
│   ├── payments/
│   ├── professionals/
│   ├── profile/
│   ├── training/
│   └── video/
├── components/
│   ├── ui/                # shadcn/ui design-system primitives (per components.json)
│   ├── layout/            # App shell (Header, Sidebar, BottomNav, ThemeToggle, Banner)
│   └── ...                # Shared cross-domain widgets (RichTextEditor, NotesSidebar, UserCard)
├── hooks/                 # Cross-cutting hooks (useWebSocket, useUserProfile, useDebounce, etc.)
├── lib/                   # Shared infrastructure (prisma, stripe, pusher, resend, blob, sanitize, email, rate-limit, blocking)
├── types/                 # Shared cross-domain types (location)
└── middleware.ts          # Edge auth/role/route guard
```

---

## Feature Modules (`src/modules/`)

| Module | Contents | Key Responsibilities |
|---|---|---|
| `admin` | `actions/`, `components/`, `types/`, `__tests__/` | Admin dashboard UI, health monitoring, moderator management, quizzes/videos/application admin actions |
| `appointments` | `actions/`, `components/`, `services/` | Booking (`createBooking`), travel calculation, `AppointmentCard`, ICS calendar sync, booking system messages |
| `auth` | `actions/`, `components/`, `lib/`, `services/`, `validations/`, `__tests__/` | NextAuth config (`auth.config.ts`), session helpers (`session.ts`), bcrypt password hashing (`password.ts`), registration, email verification tokens, OAuth buttons |
| `dashboard` | `components/`, `hooks/`, `types/` | User/pro dashboard widgets (`WelcomeHero`, `QuickActions`, `AppointmentsSection`, `RecentMessages`, banners) & `useDashboardData` |
| `help-center` | `actions/`, `components/` | Public FAQ/policy search actions and sanitized `HelpCenterWidget` |
| `merchandise` | `components/`, `hooks/` | Store product/cart/order cards and `useCart` store/hook |
| `messaging` | `actions/`, `components/`, `lib/`, `types/` | Chat UI (`MessageInterface`, `MessageList`, `TravelMap`), appointment `ProposalCard`/`ProposalDialog`, chat/WebSocket types |
| `notifications` | `actions/`, `components/`, `lib/` | In-app notifications, `NotificationsDropdown`, `PushNotificationManager`, Web Push helpers |
| `payments` | `actions/`, `components/`, `hooks/`, `services/`, `utils/`, `constants/`, `types/`, `__tests__/` | Payout cycles, earnings, confirmations, fee charges, Stripe payment methods, integer-cent `money.ts` helpers |
| `professionals` | `actions/`, `components/`, `hooks/`, `services/`, `lib/`, `constants/`, `validations/`, `types/` | Professional discovery, search/filter/map UI, availability, and onboarding (application, quiz, video, verified badge) |
| `profile` | `actions/`, `components/{view,edit}/`, `hooks/`, `services/`, `validations/`, `types/` | Public profile view, profile editing, photo gallery, reviews, blocks, notes, and reports |
| `training` | `actions/`, `components/`, `components/videos/` | Training videos, quizzes, and certification tab components |
| `video` | `components/`, `hooks/`, `services/` | Daily.co room provisioning (`daily.ts`), `useVideoCall`, `VideoSession`, `IncomingCallDialog` |

---

## Conventions

1. **Thin `src/app/` routes:** Pages and API handlers in `src/app/` should delegate business logic and UI to `@/modules/<feature>/...` rather than embedding domain logic directly.
2. **Preserve `"use client"` / `"use server"` boundaries:** Do **not** create a single top-level `src/modules/<feature>/index.ts` barrel that mixes Server Actions (`"use server"`), server-only Prisma services, and Client Components (`"use client"`). Import from sub-layers directly (e.g., `@/modules/payments/actions`, `@/modules/payments/hooks`, `@/modules/payments/components`).
3. **Cross-cutting stays in shared layers:** Infrastructure clients (`@/lib/prisma`, `@/lib/stripe`, `@/lib/pusher`, `@/lib/pusher-client`, `@/lib/sanitize`), shadcn primitives (`@/components/ui/*`), and app layout (`@/components/layout/*`) remain shared at top level.
