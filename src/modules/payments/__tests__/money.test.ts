import { describe, it, expect } from "vitest";
import { toCents, fromCents, calculateFeeCents } from "@/modules/payments/utils/money";

describe("money utilities", () => {
  it("avoids floating point drift on classic IEEE-754 edge cases", () => {
    expect(toCents(19.99)).toBe(1999);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(fromCents(toCents(0.1) + toCents(0.2))).toBe(0.3);
    expect(fromCents(1999)).toBe(19.99);
  });

  it("computes platform fees accurately in cents", () => {
    expect(calculateFeeCents(10000, 20)).toBe(2000);
    expect(calculateFeeCents(1999, 15)).toBe(300);
    expect(calculateFeeCents(5555, 12.5)).toBe(694);
  });
});
