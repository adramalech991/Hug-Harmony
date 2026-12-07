"use server";

import prisma from "@/lib/prisma";
import { registerApiSchema, RESERVED_USERNAMES } from "@/modules/auth/validations/auth";
import { sendVerificationEmail } from "@/lib/services/email";
import { createVerificationToken } from "@/modules/auth/services/verification-token";
import {
  generateUsernameCandidates,
  filterAvailableUsernames,
} from "@/modules/auth/services/username";
import { headers } from "next/headers";
import { checkRateLimit, getClientIp } from "@/lib/services/rate-limit";
import { hashPassword } from "@/modules/auth/lib/password";

export async function registerAction(data: unknown) {
  try {
    // Validate inputs
    const parsed = registerApiSchema.safeParse(data);
    if (!parsed.success) {
      return {
        success: false,
        error: "Invalid input",
        details: parsed.error.format(),
      };
    }

    const headersList = await headers();
    const ip = getClientIp(headersList);

    const rateLimit = await checkRateLimit(ip, "register");
    if (!rateLimit.allowed) {
      const resetMinutes = Math.ceil(
        (rateLimit.resetAt.getTime() - Date.now()) / 60000
      );
      return {
        success: false,
        error: `Too many registration attempts. Please try again in ${resetMinutes} minutes.`,
      };
    }

    const {
      username,
      email,
      password,
      firstName,
      lastName,
      phoneNumber: rawPhoneNumber,
      ageVerification,
      heardFrom,
      heardFromOther,
      location,
      sex,
    } = parsed.data;

    if (!ageVerification) {
      return {
        success: false,
        error: "You must confirm you are over 18 and agree to the terms",
      };
    }

    if (heardFrom === "Other" && !heardFromOther?.trim()) {
      return {
        success: false,
        error: "Please specify how you heard about us",
      };
    }

    const lower = username.toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();

    if (RESERVED_USERNAMES.has(lower)) {
      const suggestions = await filterAvailableUsernames(
        generateUsernameCandidates(username)
      );
      return {
        success: false,
        error: "This username is not available",
        suggestions,
      };
    }

    const phoneE164 = rawPhoneNumber.trim();

    const [existingEmail, existingUsername, existingPhone] = await Promise.all([
      prisma.user.findUnique({ where: { email: normalizedEmail } }),
      prisma.user.findFirst({ where: { usernameLower: lower }, select: { id: true } }),
      prisma.user.findFirst({ where: { phoneNumber: phoneE164 }, select: { id: true } }),
    ]);

    if (existingEmail) {
      return { success: false, error: "An account with this email already exists" };
    }

    if (existingUsername) {
      const suggestions = await filterAvailableUsernames(
        generateUsernameCandidates(username)
      );
      return {
        success: false,
        error: "This username is already taken",
        suggestions,
      };
    }

    if (existingPhone) {
      return { success: false, error: "This phone number is already registered" };
    }

    const hashedPassword = await hashPassword(password);
    const skipEmailVerification =
      process.env.SKIP_EMAIL_VERIFICATION === "true" ||
      process.env.NEXT_PUBLIC_SKIP_EMAIL_VERIFICATION === "true";

    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        password: hashedPassword,
        username,
        usernameLower: lower,
        name: [firstName, lastName].filter(Boolean).join(" ").trim() || username,
        firstName,
        lastName,
        phoneNumber: phoneE164,
        location: location?.trim() || null,
        sex,
        timezone: parsed.data.timezone || "UTC",
        heardFrom,
        heardFromOther: heardFrom === "Other" ? heardFromOther?.trim() : null,
        emailVerified: skipEmailVerification,
        ...(skipEmailVerification ? { emailVerifiedAt: new Date() } : {}),
        primaryAuthMethod: "credentials",
      },
    });

    if (!skipEmailVerification) {
      try {
        const { token } = await createVerificationToken(user.id);
        await sendVerificationEmail(normalizedEmail, token, firstName || username);
      } catch (emailError) {
        console.error("Failed to send verification email:", emailError);
      }
    }

    return {
      success: true,
      userId: user.id,
      requiresVerification: !skipEmailVerification,
      message: skipEmailVerification
        ? "Registration successful! You can now log in."
        : "Registration successful. Please check your email to verify your account.",
    };
  } catch (error: unknown) {
    console.error("Registration error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Server error",
    };
  }
}
