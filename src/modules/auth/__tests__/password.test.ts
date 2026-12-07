import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, isBcryptHash } from "@/modules/auth/lib/password";

describe("password utilities", () => {
  it("hashes passwords with bcrypt and verifies them", async () => {
    const hash = await hashPassword("SuperSecret123!");
    expect(isBcryptHash(hash)).toBe(true);
    expect(hash).not.toBe("SuperSecret123!");

    const good = await verifyPassword("SuperSecret123!", hash);
    expect(good).toEqual({ valid: true, needsRehash: false });

    const bad = await verifyPassword("WrongPassword", hash);
    expect(bad).toEqual({ valid: false, needsRehash: false });
  });

  it("verifies legacy plain-text passwords and flags needsRehash", async () => {
    const legacy = "legacyPlain123";
    expect(isBcryptHash(legacy)).toBe(false);

    const good = await verifyPassword("legacyPlain123", legacy);
    expect(good).toEqual({ valid: true, needsRehash: true });

    const bad = await verifyPassword("wrongLegacy", legacy);
    expect(bad).toEqual({ valid: false, needsRehash: false });
  });
});
