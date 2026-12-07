"use server";

import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { advanceApplication, OnboardingError } from "@/modules/professionals/services/onboarding";

const applicationSchema = z.object({
  rate: z.coerce.number().positive().max(10000),
  offersVideo: z.boolean().default(false),
  videoRate: z.coerce.number().positive().max(10000).optional().nullable(),
  venue: z.enum(["host", "visit", "both"]),
  alreadyExperienced: z.boolean().default(false),
});

export async function submitApplication(data: unknown) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    if (!session.user.name) {
      return { success: false, error: "Please set your name in profile first." };
    }

    const parsed = applicationSchema.safeParse(data);
    if (!parsed.success) {
      return { success: false, error: parsed.error.errors[0].message };
    }

    const { rate, offersVideo, videoRate, venue, alreadyExperienced } = parsed.data;

    // Check if already applied
    let application = await prisma.professionalApplication.findUnique({
      where: { userId }
    });

    if (application) {
      if (application.status !== "FORM_PENDING" && application.status !== "REJECTED") {
        return { success: false, error: "Application already in progress or approved." };
      }

      // Update existing application
      application = await prisma.professionalApplication.update({
        where: { id: application.id },
        data: {
          rate,
          offersVideo,
          videoRate: offersVideo ? videoRate : null,
          venue,
          alreadyExperienced,
          status: "FORM_SUBMITTED",
          submittedAt: new Date(),
        }
      });
    } else {
      // Create new
      application = await prisma.professionalApplication.create({
        data: {
          userId,
          rate,
          offersVideo,
          videoRate: offersVideo ? videoRate : null,
          venue,
          alreadyExperienced,
          status: "FORM_SUBMITTED",
          submittedAt: new Date(),
        }
      });
    }

    // Advance to next state based on `alreadyExperienced`
    await advanceApplication(application.id);

    return { success: true };
  } catch (error) {
    if (error instanceof OnboardingError) {
      return { success: false, error: error.message };
    }
    console.error("Application submission failed:", error);
    return { success: false, error: "Internal server error" };
  }
}
