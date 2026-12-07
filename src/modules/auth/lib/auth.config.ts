// lib/auth.ts

import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import AppleProvider from "next-auth/providers/apple";
import FacebookProvider from "next-auth/providers/facebook";
import jwt from "jsonwebtoken";
import prisma from "@/lib/prisma";
import { generateUniqueUsername } from "@/modules/auth/services/username";
import { hashPassword, verifyPassword } from "./password";
import {
  checkRateLimit,
  resetRateLimit,
  getClientIp,
} from "@/lib/services/rate-limit";

// Generate Apple client secret (JWT)
function generateAppleClientSecret(): string | null {
  if (
    !process.env.APPLE_ID ||
    !process.env.APPLE_TEAM_ID ||
    !process.env.APPLE_KEY_ID ||
    !process.env.APPLE_PRIVATE_KEY
  ) {
    return null;
  }

  try {
    const privateKey = process.env.APPLE_PRIVATE_KEY.replace(
      /\\n/g,
      "\n"
    ).trim();

    return jwt.sign({}, privateKey, {
      algorithm: "ES256",
      issuer: process.env.APPLE_TEAM_ID,
      subject: process.env.APPLE_ID,
      keyid: process.env.APPLE_KEY_ID,
      audience: "https://appleid.apple.com",
      expiresIn: "180d",
    });
  } catch (error) {
    console.error("Failed to generate Apple client secret:", error);
    return null;
  }
}

// Helper to build user name from profile
function buildFullName(
  profile: {
    given_name?: string;
    family_name?: string;
    first_name?: string;
    last_name?: string;
  },
  fallback?: string | null
): string {
  return (
    [
      profile.given_name || profile.first_name,
      profile.family_name || profile.last_name,
    ]
      .filter(Boolean)
      .join(" ") ||
    fallback ||
    "User"
  );
}

// Helper to build username base from profile
function buildUsernameBase(profile: {
  given_name?: string;
  family_name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
}): string {
  return (
    `${profile.given_name || profile.first_name || ""}${profile.family_name || profile.last_name || ""}` ||
    profile.email?.split("@")[0] ||
    "user"
  );
}

// Type definitions for OAuth profiles
interface GoogleProfile {
  given_name?: string;
  family_name?: string;
  picture?: string;
  email?: string;
}

interface AppleProfile {
  email?: string;
  name?: {
    firstName?: string;
    lastName?: string;
  };
}

interface FacebookProfile {
  first_name?: string;
  last_name?: string;
  picture?: {
    data?: {
      url?: string;
    };
  };
  email?: string;
}

class AuthCredentialError extends Error {}

const appleSecret = generateAppleClientSecret();

export const authOptions: NextAuthOptions = {
  providers: [

    // Credentials Provider (email + password only)
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        try {
          if (!credentials?.email || !credentials?.password) {
            throw new AuthCredentialError("Email and password are required");
          }

          const email = credentials.email.trim().toLowerCase();

          // Get IP for rate limiting
          const headers = req?.headers as Record<string, string> | undefined;
          const ip = headers ? getClientIp(new Headers(headers)) : "unknown";
          const rateLimitKey = `${ip}:${email}`;

          // Check rate limit
          const rateLimit = await checkRateLimit(rateLimitKey, "login");
          if (!rateLimit.allowed) {
            const resetMinutes = Math.ceil(
              (rateLimit.resetAt.getTime() - Date.now()) / 60000
            );
            throw new AuthCredentialError(
              `Too many login attempts. Please try again in ${resetMinutes} minutes.`
            );
          }

          // Only lookup by email
          const user = await prisma.user.findUnique({
            where: { email },
          });

          if (!user) {
            throw new AuthCredentialError("Invalid credentials");
          }

          // Check if account is banned or suspended
          if (user.status === "banned" || user.status === "suspended") {
            throw new AuthCredentialError("Your account has been suspended or banned.");
          }

          // Check if account is locked
          if (user.lockedUntil && user.lockedUntil > new Date()) {
            const remainingMinutes = Math.ceil(
              (user.lockedUntil.getTime() - Date.now()) / 60000
            );
            throw new AuthCredentialError(
              `Account is temporarily locked. Try again in ${remainingMinutes} minutes.`
            );
          }

          // Check if user has password (not OAuth-only)
          if (!user.password) {
            throw new AuthCredentialError(
              "This account uses social login. Please sign in with Google, Apple, or Facebook."
            );
          }

          const { valid: isPasswordValid, needsRehash } = await verifyPassword(
            credentials.password,
            user.password
          );

          if (!isPasswordValid) {
            // Increment failed attempts
            const newFailedAttempts = user.failedLoginAttempts + 1;
            const lockAccount = newFailedAttempts >= 5;

            await prisma.$transaction([
              prisma.user.update({
                where: { id: user.id },
                data: {
                  failedLoginAttempts: newFailedAttempts,
                  lockedUntil: lockAccount
                    ? new Date(Date.now() + 30 * 60 * 1000) // 30 minute lockout
                    : null,
                },
              }),
              prisma.securityLog.create({
                data: {
                  userId: user.id,
                  eventType: lockAccount ? "ACCOUNT_LOCKED" : "FAILED_LOGIN",
                  ipAddress: ip,
                  details: `Failed login attempt ${newFailedAttempts}/5`,
                }
              })
            ]);

            if (lockAccount) {
              throw new AuthCredentialError(
                "Too many failed attempts. Account locked for 30 minutes."
              );
            }

            throw new AuthCredentialError("Invalid credentials");
          }

          const loginUpdateData: {
            failedLoginAttempts: number;
            lockedUntil: null;
            lastLoginAt: Date;
            lastLoginIp: string;
            password?: string;
          } = {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
            lastLoginIp: ip,
          };

          if (needsRehash) {
            loginUpdateData.password = await hashPassword(credentials.password);
          }

          // Successful login - reset failed attempts and rate limit
          await Promise.all([
            prisma.$transaction([
              prisma.user.update({
                where: { id: user.id },
                data: loginUpdateData,
              }),
              prisma.securityLog.create({
                data: {
                  userId: user.id,
                  eventType: "SUCCESSFUL_LOGIN",
                  ipAddress: ip,
                  details: "User logged in via credentials",
                }
              })
            ]),
            resetRateLimit(rateLimitKey, "login"),
          ]);

          return {
            id: user.id,
            email: user.email,
            name: user.name,
            username: user.username ?? null,
            isAdmin: user.isAdmin,
            isModerator: user.isModerator,
            emailVerified: user.emailVerified,
            sex: user.sex ?? null,
            status: user.status,
          };
        } catch (err) {
          if (err instanceof AuthCredentialError) {
            throw err;
          }
          console.error("Credentials authorize error:", err);
          throw new Error("Unable to sign in right now. Please try again.");
        }
      },
    }),

    // Google Provider
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: "openid email profile",
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
        },
      },
    }),

    // Facebook Provider
    FacebookProvider({
      clientId: process.env.FACEBOOK_CLIENT_ID!,
      clientSecret: process.env.FACEBOOK_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: "email public_profile",
        },
      },
    }),

    // Apple Provider (conditional)
    ...(appleSecret
      ? [
        AppleProvider({
          clientId: process.env.APPLE_ID!,
          clientSecret: appleSecret,
          authorization: {
            params: {
              scope: "name email",
              response_mode: "form_post",
              response_type: "code",
            },
          },
        }),
      ]
      : []),
  ],

  callbacks: {
    async signIn({ user, account, profile }) {
      // Handle Credentials provider
      if (account?.provider === "credentials") {
        return true;
      }

      // Handle Google provider
      if (account?.provider === "google") {
        if (!account.providerAccountId) return false;

        const googleProfile = profile as GoogleProfile & { email_verified?: boolean };
        const normalizedEmail = user.email?.trim().toLowerCase();

        let existingUser = await prisma.user.findFirst({
          where: { googleId: account.providerAccountId },
        });

        if (!existingUser && normalizedEmail && googleProfile.email_verified !== false) {
          existingUser = await prisma.user.findUnique({
            where: { email: normalizedEmail },
          });
        }

        if (existingUser) {
          if (existingUser.status === "banned" || existingUser.status === "suspended") {
            return false;
          }

          const updates: Record<string, unknown> = {};

          if (!existingUser.googleId) {
            updates.googleId = account.providerAccountId;
          }
          if (!existingUser.username) {
            const { username, lower } = await generateUniqueUsername(
              buildUsernameBase(googleProfile)
            );
            updates.username = username;
            updates.usernameLower = lower;
            existingUser.username = username;
          }
          if (!existingUser.profileImage && googleProfile.picture) {
            updates.profileImage = googleProfile.picture;
          }
          // Mark email as verified for OAuth users
          if (!existingUser.emailVerified) {
            updates.emailVerified = true;
            updates.emailVerifiedAt = new Date();
          }
          updates.lastLoginAt = new Date();

          if (Object.keys(updates).length > 0) {
            await prisma.user.update({
              where: { id: existingUser.id },
              data: updates,
            });
          }

          user.id = existingUser.id;
          user.isAdmin = existingUser.isAdmin;
          user.isModerator = existingUser.isModerator;
          user.username = existingUser.username ?? null;
          user.sex = existingUser.sex ?? null;
          user.status = existingUser.status;
          user.emailVerified = true;
          return true;
        }

        if (!normalizedEmail) return false;

        // Create new user
        const { username, lower } = await generateUniqueUsername(
          buildUsernameBase(googleProfile)
        );

        const newUser = await prisma.user.create({
          data: {
            email: normalizedEmail,
            googleId: account.providerAccountId,
            name: buildFullName(googleProfile, normalizedEmail),
            firstName: googleProfile.given_name || "",
            lastName: googleProfile.family_name || "",
            profileImage: googleProfile.picture || "",
            username,
            usernameLower: lower,
            isAdmin: false,
            isModerator: false,
            emailVerified: true,
            emailVerifiedAt: new Date(),
            primaryAuthMethod: "google",
            lastLoginAt: new Date(),
          },
        });

        user.id = newUser.id;
        user.isAdmin = false;
        user.isModerator = false;
        user.username = newUser.username ?? null;
        user.sex = newUser.sex ?? null;
        user.status = newUser.status;
        user.emailVerified = true;
        return true;
      }

      // Handle Facebook provider
      if (account?.provider === "facebook") {
        if (!account.providerAccountId) return false;

        const facebookProfile = profile as FacebookProfile;
        const normalizedEmail = user.email?.trim().toLowerCase();

        let existingUser = await prisma.user.findFirst({
          where: { facebookId: account.providerAccountId },
        });

        if (!existingUser && normalizedEmail) {
          const emailMatch = await prisma.user.findUnique({
            where: { email: normalizedEmail },
          });
          // Only auto-link by email if the existing account has already verified its email
          if (emailMatch?.emailVerified) {
            existingUser = emailMatch;
          } else if (emailMatch) {
            return false;
          }
        }

        if (existingUser) {
          if (existingUser.status === "banned" || existingUser.status === "suspended") {
            return false;
          }

          const updates: Record<string, unknown> = {};

          if (!existingUser.facebookId) {
            updates.facebookId = account.providerAccountId;
          }
          if (!existingUser.username) {
            const { username, lower } = await generateUniqueUsername(
              buildUsernameBase(facebookProfile)
            );
            updates.username = username;
            updates.usernameLower = lower;
            existingUser.username = username;
          }
          if (
            !existingUser.profileImage &&
            facebookProfile.picture?.data?.url
          ) {
            updates.profileImage = facebookProfile.picture.data.url;
          }
          if (!existingUser.emailVerified) {
            updates.emailVerified = true;
            updates.emailVerifiedAt = new Date();
          }
          updates.lastLoginAt = new Date();

          if (Object.keys(updates).length > 0) {
            await prisma.user.update({
              where: { id: existingUser.id },
              data: updates,
            });
          }

          user.id = existingUser.id;
          user.isAdmin = existingUser.isAdmin;
          user.isModerator = existingUser.isModerator;
          user.username = existingUser.username ?? null;
          user.sex = existingUser.sex ?? null;
          user.status = existingUser.status;
          user.emailVerified = true;
          return true;
        }

        if (!normalizedEmail) return false;

        const { username, lower } = await generateUniqueUsername(
          buildUsernameBase(facebookProfile)
        );

        const newUser = await prisma.user.create({
          data: {
            email: normalizedEmail,
            facebookId: account.providerAccountId,
            name: buildFullName(facebookProfile, normalizedEmail),
            firstName: facebookProfile.first_name || "",
            lastName: facebookProfile.last_name || "",
            profileImage: facebookProfile.picture?.data?.url || "",
            username,
            usernameLower: lower,
            isAdmin: false,
            isModerator: false,
            emailVerified: true,
            emailVerifiedAt: new Date(),
            primaryAuthMethod: "facebook",
            lastLoginAt: new Date(),
          },
        });

        user.id = newUser.id;
        user.isAdmin = false;
        user.isModerator = false;
        user.username = newUser.username ?? null;
        user.sex = newUser.sex ?? null;
        user.status = newUser.status;
        user.emailVerified = true;
        return true;
      }

      // Handle Apple provider
      if (account?.provider === "apple") {
        if (!account.providerAccountId) return false;

        const appleProfile = profile as AppleProfile;
        const normalizedEmail = user.email?.trim().toLowerCase();

        const firstName = appleProfile?.name?.firstName || "";
        const lastName = appleProfile?.name?.lastName || "";

        let existingUser = await prisma.user.findFirst({
          where: { appleId: account.providerAccountId },
        });

        if (!existingUser && normalizedEmail) {
          const emailMatch = await prisma.user.findUnique({
            where: { email: normalizedEmail },
          });
          // Only auto-link by email if the existing account has already verified its email
          if (emailMatch?.emailVerified) {
            existingUser = emailMatch;
          } else if (emailMatch) {
            return false;
          }
        }

        if (existingUser) {
          if (existingUser.status === "banned" || existingUser.status === "suspended") {
            return false;
          }

          const updates: Record<string, unknown> = {};

          if (!existingUser.appleId) {
            updates.appleId = account.providerAccountId;
          }
          if (!existingUser.username) {
            const base =
              `${firstName}${lastName}` || normalizedEmail?.split("@")[0] || "user";
            const { username, lower } = await generateUniqueUsername(base);
            updates.username = username;
            updates.usernameLower = lower;
            existingUser.username = username;
          }
          if (!existingUser.firstName && firstName) {
            updates.firstName = firstName;
          }
          if (!existingUser.lastName && lastName) {
            updates.lastName = lastName;
          }
          if (!existingUser.name && (firstName || lastName)) {
            updates.name = [firstName, lastName].filter(Boolean).join(" ");
          }
          if (!existingUser.emailVerified) {
            updates.emailVerified = true;
            updates.emailVerifiedAt = new Date();
          }
          updates.lastLoginAt = new Date();

          if (Object.keys(updates).length > 0) {
            await prisma.user.update({
              where: { id: existingUser.id },
              data: updates,
            });
          }

          user.id = existingUser.id;
          user.isAdmin = existingUser.isAdmin;
          user.isModerator = existingUser.isModerator;
          user.username = existingUser.username ?? null;
          user.sex = existingUser.sex ?? null;
          user.status = existingUser.status;
          user.emailVerified = true;
          return true;
        }

        if (!normalizedEmail) return false;

        const base =
          `${firstName}${lastName}` || normalizedEmail.split("@")[0] || "user";
        const { username, lower } = await generateUniqueUsername(base);

        const fullName =
          [firstName, lastName].filter(Boolean).join(" ") ||
          normalizedEmail ||
          "User";

        const newUser = await prisma.user.create({
          data: {
            email: normalizedEmail,
            appleId: account.providerAccountId,
            name: fullName,
            firstName,
            lastName,
            profileImage: "",
            username,
            usernameLower: lower,
            isAdmin: false,
            isModerator: false,
            emailVerified: true,
            emailVerifiedAt: new Date(),
            primaryAuthMethod: "apple",
            lastLoginAt: new Date(),
          },
        });

        user.id = newUser.id;
        user.isAdmin = false;
        user.isModerator = false;
        user.username = newUser.username ?? null;
        user.sex = newUser.sex ?? null;
        user.status = newUser.status;
        user.emailVerified = true;
        return true;
      }

      return true;
    },

    async jwt({ token, user, trigger }) {
      const STATUS_REFRESH_MS = 5 * 60 * 1000;

      if (user?.id) {
        token.id = user.id;
        token.isAdmin = user.isAdmin;
        token.isModerator = user.isModerator;
        token.username = user.username;
        token.emailVerified = !!user.emailVerified;
        token.sex = user.sex;
        token.status = user.status ?? "active";
        token.revoked =
          token.status === "banned" || token.status === "suspended";
        token.statusCheckedAt = Date.now();
      }

      const shouldRefreshDb =
        !!token.id &&
        (trigger === "update" ||
          !token.statusCheckedAt ||
          Date.now() - token.statusCheckedAt > STATUS_REFRESH_MS);

      if (shouldRefreshDb && token.id) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: {
              id: true,
              isAdmin: true,
              isModerator: true,
              username: true,
              emailVerified: true,
              sex: true,
              status: true,
            },
          });
          if (!dbUser || dbUser.status === "banned" || dbUser.status === "suspended") {
            token.revoked = true;
            token.status = dbUser?.status ?? "revoked";
          } else {
            token.isAdmin = dbUser.isAdmin;
            token.isModerator = dbUser.isModerator;
            token.username = dbUser.username;
            token.emailVerified = dbUser.emailVerified;
            token.sex = dbUser.sex;
            token.status = dbUser.status;
            token.revoked = false;
          }
          token.statusCheckedAt = Date.now();
        } catch (err) {
          console.error("JWT status refresh error:", err);
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (token.revoked) {
        return {
          ...session,
          user: undefined as unknown as typeof session.user,
          expires: new Date(0).toISOString(),
        };
      }

      if (session.user && token.id) {
        session.user.id = token.id as string;
        session.user.isAdmin = (token.isAdmin as boolean) ?? false;
        session.user.isModerator = (token.isModerator as boolean) ?? false;
        session.user.username = (token.username as string) ?? null;
        session.user.emailVerified = (token.emailVerified as boolean) ?? false;
        session.user.sex = (token.sex as string) ?? null;
      }
      return session;
    },
  },

  pages: {
    signIn: "/login",
    error: "/auth/error",
  },

  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },

  secret: process.env.NEXTAUTH_SECRET,
};
