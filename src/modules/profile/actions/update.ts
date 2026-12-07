"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { userProfileSchema, professionalProfileSchema } from "@/modules/profile/validations/profile";
import { revalidatePath } from "next/cache";

export async function updateUserProfile(data: unknown, targetUserId: string) {
  try {
    const session = await requireAuth();

    // Must be admin, moderator, or the user themselves
    if (
      !session.user.isAdmin &&
      !session.user.isModerator &&
      session.user.id !== targetUserId
    ) {
      return { success: false, error: "Unauthorized" };
    }

    const parsed = userProfileSchema.safeParse(data);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const [key, val] of Object.entries(parsed.error.flatten().fieldErrors)) {
        if (val && val.length > 0) fieldErrors[key] = val[0];
      }
      return { success: false, error: "Validation failed", errors: fieldErrors };
    }

    await prisma.user.update({
      where: { id: targetUserId },
      data: parsed.data,
    });

    revalidatePath(`/dashboard/profile/${targetUserId}`);
    return { success: true, message: "Profile updated successfully" };
  } catch (error) {
    console.error("Failed to update user profile:", error);
    return { success: false, error: "Internal server error" };
  }
}

export async function updateProfessionalProfile(data: unknown, targetProfessionalId: string) {
  try {
    const session = await requireAuth();

    const professional = await prisma.professional.findUnique({
      where: { id: targetProfessionalId },
      include: { applications: true },
    });

    if (!professional) {
      return { success: false, error: "Professional not found" };
    }

    const ownerId = professional.applications[0]?.userId;

    if (
      !session.user.isAdmin &&
      !session.user.isModerator &&
      session.user.id !== ownerId
    ) {
      return { success: false, error: "Unauthorized" };
    }

    const parsed = professionalProfileSchema.safeParse(data);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const [key, val] of Object.entries(parsed.error.flatten().fieldErrors)) {
        if (val && val.length > 0) fieldErrors[key] = val[0];
      }
      return { success: false, error: "Validation failed", errors: fieldErrors };
    }

    await prisma.professional.update({
      where: { id: targetProfessionalId },
      data: parsed.data,
    });

    revalidatePath(`/dashboard/profile/${targetProfessionalId}`);
    return { success: true, message: "Professional profile updated successfully" };
  } catch (error) {
    console.error("Failed to update professional profile:", error);
    return { success: false, error: "Internal server error" };
  }
}
