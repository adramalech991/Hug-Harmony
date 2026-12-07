// app/api/auth/register/route.ts

import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { registerApiSchema, RESERVED_USERNAMES } from "@/modules/auth/validations/auth";
import { sendVerificationEmail } from "@/lib/services/email";
import { createVerificationToken } from "@/modules/auth/services/verification-token";
import {
  generateUsernameCandidates,
  filterAvailableUsernames,
} from "@/modules/auth/services/username";
import { checkRateLimit, getClientIp } from "@/lib/services/rate-limit";
import { hashPassword } from "@/modules/auth/lib/password";

export async function POST(request: NextRequest) {
  try {
    // Rate limiting
    const ip = getClientIp(request.headers);
    const rateLimit = await checkRateLimit(ip, "register");

    if (!rateLimit.allowed) {
      const resetMinutes = Math.ceil(
        (rateLimit.resetAt.getTime() - Date.now()) / 60000
      );
      return NextResponse.json(
        {
          error: `Too many registration attempts. Please try again in ${resetMinutes} minutes.`,
          code: "RATE_LIMITED",
        },
        { status: 429 }
      );
    }

    const json = await request.json();
    const parsed = registerApiSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid input",
          code: "VALIDATION_ERROR",
          details: parsed.error.format(),
        },
        { status: 400 }
      );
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

    // Age verification check
    if (!ageVerification) {
      return NextResponse.json(
        {
          error: "You must confirm you are over 18 and agree to the terms",
          code: "AGE_VERIFICATION_REQUIRED",
        },
        { status: 400 }
      );
    }

    // Validate heardFromOther if "Other" selected
    if (heardFrom === "Other" && !heardFromOther?.trim()) {
      return NextResponse.json(
        {
          error: "Please specify how you heard about us",
          code: "HEARD_FROM_REQUIRED",
        },
        { status: 400 }
      );
    }

    const lower = username.toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();

    // Check reserved usernames
    if (RESERVED_USERNAMES.has(lower)) {
      const suggestions = await filterAvailableUsernames(
        generateUsernameCandidates(username)
      );
      return NextResponse.json(
        {
          error: "This username is not available",
          code: "USERNAME_RESERVED",
          suggestions,
        },
        { status: 409 }
      );
    }

    const phoneE164 = rawPhoneNumber.trim();

    // Check for existing email, username, and phone number in parallel
    const [existingEmail, existingUsername, existingPhone] = await Promise.all([
      prisma.user.findUnique({ where: { email: normalizedEmail } }),
      prisma.user.findFirst({
        where: { usernameLower: lower },
        select: { id: true },
      }),
      prisma.user.findFirst({
        where: { phoneNumber: phoneE164 },
        select: { id: true },
      }),
    ]);

    if (existingEmail) {
      return NextResponse.json(
        {
          error: "An account with this email already exists",
          code: "EMAIL_EXISTS",
        },
        { status: 409 }
      );
    }

    if (existingUsername) {
      const suggestions = await filterAvailableUsernames(
        generateUsernameCandidates(username)
      );
      return NextResponse.json(
        {
          error: "This username is already taken",
          code: "USERNAME_EXISTS",
          suggestions,
        },
        { status: 409 }
      );
    }

    if (existingPhone) {
      return NextResponse.json(
        {
          error: "This phone number is already registered",
          code: "PHONE_EXISTS",
        },
        { status: 409 }
      );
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
        timezone: parsed.data.timezone || "UTC", // Default to UTC if not provided
        heardFrom,
        heardFromOther: heardFrom === "Other" ? heardFromOther?.trim() : null,
        emailVerified: skipEmailVerification,
        ...(skipEmailVerification ? { emailVerifiedAt: new Date() } : {}),
        primaryAuthMethod: "credentials",
      },
    });

    // Create verification token and send email when verification is active
    if (!skipEmailVerification) {
      try {
        const { token } = await createVerificationToken(user.id);
        await sendVerificationEmail(normalizedEmail, token, firstName || username);
      } catch (emailError) {
        console.error("Failed to send verification email:", emailError);
        // Don't fail registration if email fails - user can resend
      }
    }

    return NextResponse.json(
      {
        message: skipEmailVerification
          ? "Registration successful! You can now log in."
          : "Registration successful. Please check your email to verify your account.",
        userId: user.id,
        requiresVerification: !skipEmailVerification,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error("Registration error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Server error",
        code: "SERVER_ERROR",
      },
      { status: 500 }
    );
  }
}
