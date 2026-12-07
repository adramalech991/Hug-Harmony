"use server";

import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { markVideoComplete, OnboardingError } from "@/modules/professionals/services/onboarding";

const videoProgressSchema = z.object({
  watchedSec: z.number().int().min(0),
  isCompleted: z.boolean(),
});

export async function updateVideoProgress(data: unknown) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const parsed = videoProgressSchema.safeParse(data);
    if (!parsed.success) {
      return { success: false, error: parsed.error.errors[0].message };
    }

    const { watchedSec, isCompleted } = parsed.data;

    const app = await prisma.professionalApplication.findUnique({
      where: { userId },
      select: { id: true, status: true },
    });

    if (!app) {
      return { success: false, error: "No application found" };
    }

    const watch = await prisma.trainingVideoWatch.findFirst({
      where: { applicationId: app.id },
      include: { video: { select: { durationSec: true } } },
    });

    if (!watch?.videoId) {
      return { success: false, error: "No video linked" };
    }

    const duration = watch.video.durationSec ?? 0;
    const requiredSec = Math.ceil(duration * 0.9); // 90%
    const shouldComplete = isCompleted || watchedSec >= requiredSec;

    await prisma.$transaction(async (tx) => {
      await tx.trainingVideoWatch.update({
        where: { id: watch.id },
        data: {
          watchedSec,
          isCompleted: shouldComplete,
          lastWatchedAt: new Date(),
        },
      });

      if (shouldComplete && app.status === "VIDEO_PENDING") {
        await tx.professionalApplication.update({
          where: { id: app.id },
          data: {
            status: "QUIZ_PENDING",
            videoWatchedAt: new Date(),
          },
        });
      }
    });

    return { success: true, completed: shouldComplete };
  } catch (error) {
    if (error instanceof OnboardingError) {
      return { success: false, error: error.message };
    }
    console.error("Video progress update failed:", error);
    return { success: false, error: "Internal server error" };
  }
}
