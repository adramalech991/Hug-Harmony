/**
 * src/lib/db-types.ts
 *
 * Typed interfaces for Prisma Json? fields.
 * Import these instead of using `unknown` or `any` when working with those fields.
 */

// ─── Conversation.readBy ─────────────────────────────────────────────────────
/**
 * Tracks the ISO timestamp of when each user last read the conversation.
 * key = userId, value = ISO 8601 timestamp string
 *
 * @example { "user123": "2026-09-01T10:30:00.000Z", "user456": "2026-09-01T11:00:00.000Z" }
 */
export type ConversationReadBy = Record<string, string>;

// ─── Appointment.modificationHistory ─────────────────────────────────────────
/** A single entry in an appointment's modification history */
export interface AppointmentModificationEntry {
  field: string;
  oldValue: unknown;
  newValue: unknown;
  changedBy: string;      // userId
  changedAt: string;      // ISO 8601
  reason?: string;
}

export type AppointmentModificationHistory = AppointmentModificationEntry[];

// ─── VideoSession.mediaPlacement ─────────────────────────────────────────────
/**
 * Daily.co room metadata returned on room creation.
 * Stores the raw API response for future reference.
 */
export interface DailyRoomMetadata {
  id?: string;
  name?: string;
  api_created?: boolean;
  privacy?: "public" | "private";
  url?: string;
  created_at?: string;
  config?: Record<string, unknown>;
  [key: string]: unknown;   // Daily.co may add new fields
}

// ─── QuizQuestion.options ────────────────────────────────────────────────────
/** A single multiple-choice option for a quiz question */
export interface QuizOption {
  id: string;
  text: string;
  correct: boolean;
}

export type QuizOptions = QuizOption[];

// ─── QuizAttempt.answers / ProQuizAttempt.answers ────────────────────────────
/** Map of questionId → selected optionId */
export type QuizAnswers = Record<string, string>;
