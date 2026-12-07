"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";

export async function getTrainingVideos() {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const videos = await prisma.trainingVideo.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
      include: {
        watches: {
          where: { userId },
          take: 1,
        },
      },
    });

    const formatted = videos.map((v) => {
      const watch = v.watches[0];
      return {
        id: v.id,
        name: v.name,
        url: v.url,
        durationSec: v.durationSec,
        isActive: v.isActive,
        createdAt: v.createdAt.toISOString(),
        userProgress: watch
          ? {
              watchedSec: watch.watchedSec,
              isCompleted: watch.isCompleted,
            }
          : undefined,
      };
    });

    return { success: true, videos: formatted };
  } catch (error) {
    console.error("Error fetching training videos:", error);
    return { success: false, error: "Internal server error" };
  }
}


export async function updateTrainingVideoProgress(videoId: string, watchedSec: number) {
  try {
    const session = await requireAuth();
    if (typeof watchedSec !== "number" || watchedSec < 0) {
      return { success: false, error: "Invalid watchedSec" };
    }

    const video = await prisma.trainingVideo.findUnique({
      where: { id: videoId },
      select: { id: true, durationSec: true, isActive: true },
    });

    if (!video || !video.isActive) {
      return { success: false, error: "Video not found or inactive" };
    }

    const duration = video.durationSec || 0;
    const requiredSec = Math.ceil(duration * 0.9); // 90% logic!
    const isCompleted = watchedSec >= requiredSec;

    const watch = await prisma.trainingVideoWatch.upsert({
      where: {
        userId_videoId: {
          userId: session.user.id,
          videoId,
        },
      },
      update: {
        watchedSec: { set: watchedSec },
        isCompleted,
      },
      create: {
        userId: session.user.id,
        videoId,
        watchedSec,
        isCompleted,
      },
    });

    return {
      success: true,
      watchedSec: watch.watchedSec,
      isCompleted: watch.isCompleted,
    };
  } catch (error) {
    console.error("updateTrainingVideoProgress error:", error);
    return { success: false, error: "Server error" };
  }
}