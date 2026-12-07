/**
 * Converts a dollar amount to integer cents using half-up rounding.
 */
export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

/**
 * Converts integer cents back to a dollar amount with 2 decimal places.
 */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Computes platform fee in integer cents from gross cents and a percentage (0-100).
 */
export function calculateFeeCents(grossCents: number, feePercent: number): number {
  return Math.round((grossCents * feePercent) / 100);
}
