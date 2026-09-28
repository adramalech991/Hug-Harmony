/**
 * src/lib/api-response.ts
 *
 * Typed API response helpers used by all route handlers.
 * Centralises status codes and response shape — no more inline NextResponse.json() everywhere.
 */

import { NextResponse } from "next/server";

// ─── Response shape ──────────────────────────────────────────────────────────

export type ApiSuccess<T> = { success: true; data: T };
export type ApiError = { success: false; error: string; details?: unknown };
export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ─── Success helpers ──────────────────────────────────────────────────────────

/** 200 OK */
export function ok<T>(data: T, status = 200): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ success: true, data }, { status });
}

/** 201 Created */
export function created<T>(data: T): NextResponse<ApiSuccess<T>> {
  return ok(data, 201);
}

// ─── Error helpers ────────────────────────────────────────────────────────────

/** 400 Bad Request */
export function badRequest(
  error: string,
  details?: unknown
): NextResponse<ApiError> {
  return NextResponse.json({ success: false, error, details }, { status: 400 });
}

/** 401 Unauthorized */
export function unauthorized(
  error = "Authentication required"
): NextResponse<ApiError> {
  return NextResponse.json({ success: false, error }, { status: 401 });
}

/** 403 Forbidden */
export function forbidden(
  error = "Insufficient permissions"
): NextResponse<ApiError> {
  return NextResponse.json({ success: false, error }, { status: 403 });
}

/** 404 Not Found */
export function notFound(
  error = "Resource not found"
): NextResponse<ApiError> {
  return NextResponse.json({ success: false, error }, { status: 404 });
}

/** 409 Conflict */
export function conflict(error: string): NextResponse<ApiError> {
  return NextResponse.json({ success: false, error }, { status: 409 });
}

/** 429 Too Many Requests */
export function tooManyRequests(
  error = "Too many requests"
): NextResponse<ApiError> {
  return NextResponse.json({ success: false, error }, { status: 429 });
}

/** 500 Internal Server Error */
export function serverError(
  error = "Internal server error",
  details?: unknown
): NextResponse<ApiError> {
  return NextResponse.json({ success: false, error, details }, { status: 500 });
}

// ─── Utility: handle unknown errors consistently ──────────────────────────────

/**
 * Converts any caught error into a typed 500 response.
 * Use in the catch block of every route handler.
 *
 * @example
 * } catch (err) {
 *   return handleError(err, "Failed to fetch appointments");
 * }
 */
export function handleError(
  err: unknown,
  fallbackMessage = "An unexpected error occurred"
): NextResponse<ApiError> {
  const message = err instanceof Error ? err.message : fallbackMessage;
  console.error(`[API Error] ${fallbackMessage}:`, err);
  return serverError(message);
}
