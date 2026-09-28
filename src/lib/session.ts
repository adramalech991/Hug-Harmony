// src/lib/session.ts
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { UnauthorizedError, ForbiddenError } from "@/lib/errors";

export async function auth() {
  return await getServerSession(authOptions);
}

export async function requireAuth() {
  const session = await auth();
  
  if (!session?.user) {
    redirect("/login");
  }
  
  return session;
}

export async function requireAdmin() {
  const session = await requireAuth();
  
  if (!session.user.isAdmin) {
    throw new ForbiddenError("Admin access required");
  }
  
  return session;
}

export async function requireModerator() {
  const session = await requireAuth();
  
  if (!session.user.isAdmin && !session.user.isModerator) {
    throw new ForbiddenError("Moderator access required");
  }
  
  return session;
}

// For API routes where we don't want to redirect, but instead return null or throw
export async function getApiAuth() {
  const session = await auth();
  if (!session?.user) {
    throw new UnauthorizedError();
  }
  return session;
}

export async function getApiAdmin() {
  const session = await getApiAuth();
  if (!session.user.isAdmin) {
    throw new ForbiddenError("Admin access required");
  }
  return session;
}
