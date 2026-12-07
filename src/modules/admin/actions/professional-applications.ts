"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { z } from "zod";

const updateStatusSchema = z.object({
  id: z.string(),
  status: z.enum(["APPROVED", "REJECTED"]),
  rejectionReason: z.string().optional(),
});

export async function updateApplicationStatus(data: unknown) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) {
      return { success: false, error: "Unauthorized. Admin only." };
    }

    const parsed = updateStatusSchema.safeParse(data);
    if (!parsed.success) {
      return { success: false, error: parsed.error.errors[0].message };
    }
    const { id, status, rejectionReason } = parsed.data;

    const app = await prisma.professionalApplication.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!app) {
      return { success: false, error: "Application not found" };
    }

    if (app.status === "APPROVED" || app.status === "REJECTED") {
      return { success: false, error: `Application is already ${app.status.toLowerCase()}` };
    }

    await prisma.$transaction(async (tx) => {
      // Update application status
      await tx.professionalApplication.update({
        where: { id },
        data: { status },
      });

      if (status === "APPROVED") {
        // Create professional record
        const pro = await tx.professional.create({
          data: {
            name: app.user.name || "Professional",
            rate: app.rate,
            offersVideo: app.offersVideo,
            videoRate: app.videoRate,
            venue: app.venue,
            isVerified: app.alreadyExperienced ? true : false,
          },
        });

        // Link back to application
        await tx.professionalApplication.update({
          where: { id },
          data: { professionalId: pro.id },
        });
      }
    });

    return { success: true };
  } catch (error) {
    console.error("Failed to update application status:", error);
    return { success: false, error: "Internal server error" };
  }
}

export async function getApplicationDetails(id: string) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) {
      return { success: false, error: "Unauthorized" };
    }

    const app = await prisma.professionalApplication.findUnique({
      where: { id },
      include: {
        user: { select: { name: true, email: true, profileImage: true, biography: true, createdAt: true } },
        videoWatch: { 
          include: { video: { select: { durationSec: true } } } 
        },
        quizAttempts: {
          orderBy: { attemptedAt: "desc" },
          take: 5
        }
      },
    });

    if (!app) return { success: false, error: "Not found" };

    const latestVideo = app.videoWatch;

    return { 
      success: true, 
      application: {
        id: app.id,
        status: app.status,
        professionalId: app.professionalId,
        rate: app.rate,
        offersVideo: app.offersVideo,
        videoRate: app.videoRate,
        venue: app.venue,
        alreadyExperienced: app.alreadyExperienced,
        createdAt: app.createdAt.toISOString(),
        submittedAt: app.submittedAt ? app.submittedAt.toISOString() : null,
        videoWatchedAt: app.videoWatchedAt ? app.videoWatchedAt.toISOString() : null,
        quizPassedAt: app.quizPassedAt ? app.quizPassedAt.toISOString() : null,
        name: app.user.name || "Unknown",
        email: app.user.email,
        avatarUrl: app.user.profileImage,
        biography: app.user.biography || "",
        userCreatedAt: app.user.createdAt.toISOString(),
        video: latestVideo ? {
          watchedSec: latestVideo.watchedSec,
          durationSec: latestVideo.video.durationSec,
          isCompleted: latestVideo.isCompleted
        } : null,
        quizAttempts: app.quizAttempts.map(q => ({
          score: q.score,
          passed: q.passed,
          attemptedAt: q.attemptedAt.toISOString(),
          nextEligibleAt: q.nextEligibleAt ? q.nextEligibleAt.toISOString() : null
        }))
      }
    };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Server error" };
  }
}