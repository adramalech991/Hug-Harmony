"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { revalidatePath } from "next/cache";

export async function createTrainingVideo(data: { name: string, url: string, durationSec: number | null, isActive: boolean, isProOnboarding: boolean }) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    const video = await prisma.trainingVideo.create({
      data: {
        name: data.name,
        url: data.url,
        durationSec: data.durationSec,
        isActive: data.isActive,
        isProOnboarding: data.isProOnboarding,
      }
    });

    revalidatePath("/admin/dashboard/training-videos");
    return { success: true, video };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to create video" };
  }
}

export async function updateTrainingVideo(id: string, data: { name: string, url: string, durationSec: number | null, isActive: boolean, isProOnboarding: boolean }) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    const video = await prisma.trainingVideo.update({
      where: { id },
      data: {
        name: data.name,
        url: data.url,
        durationSec: data.durationSec,
        isActive: data.isActive,
        isProOnboarding: data.isProOnboarding,
      }
    });

    revalidatePath("/admin/dashboard/training-videos");
    return { success: true, video };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to update video" };
  }
}

export async function deleteTrainingVideo(id: string) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    await prisma.trainingVideo.delete({ where: { id } });

    revalidatePath("/admin/dashboard/training-videos");
    return { success: true };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to delete video" };
  }
}

export async function getAdminTrainingVideos() {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    const videos = await prisma.trainingVideo.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { watches: true }
        }
      }
    });

    return { 
      success: true, 
      videos: videos.map(v => ({
        ...v,
        createdAt: v.createdAt.toISOString(),
        updatedAt: v.updatedAt.toISOString(),
      })) 
    };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to fetch videos" };
  }
}

export async function getAdminTrainingVideo(id: string) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    const video = await prisma.trainingVideo.findUnique({
      where: { id }
    });

    if (!video) return { success: false, error: "Not found" };

    return { 
      success: true, 
      video: {
        ...video,
        createdAt: video.createdAt.toISOString(),
        updatedAt: video.updatedAt.toISOString(),
      }
    };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to fetch video" };
  }
}