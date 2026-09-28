import prisma from "@/lib/prisma";
import { ProOnboardingStatus } from "@prisma/client";

export class OnboardingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OnboardingError";
  }
}

/**
 * Ensures the transition is valid according to the state machine
 */
export function validateTransition(current: ProOnboardingStatus, next: ProOnboardingStatus, alreadyExperienced: boolean = false) {
  const allowedTransitions: Record<ProOnboardingStatus, ProOnboardingStatus[]> = {
    FORM_PENDING: ["FORM_SUBMITTED", "VIDEO_PENDING", "ADMIN_REVIEW"], // Depending on if experienced
    FORM_SUBMITTED: ["VIDEO_PENDING", "ADMIN_REVIEW"],
    VIDEO_PENDING: ["QUIZ_PENDING"],
    QUIZ_PENDING: ["QUIZ_PASSED", "QUIZ_FAILED"],
    QUIZ_FAILED: ["QUIZ_PENDING"], // Retake
    QUIZ_PASSED: ["ADMIN_REVIEW"],
    ADMIN_REVIEW: ["APPROVED", "REJECTED"],
    APPROVED: ["SUSPENDED"],
    REJECTED: [],
    SUSPENDED: ["APPROVED"], // Reinstated
  };

  const allowed = allowedTransitions[current] || [];
  if (!allowed.includes(next)) {
    throw new OnboardingError(`Invalid state transition from ${current} to ${next}`);
  }
}

/**
 * Progresses an application to the next logical step based on its data
 */
export async function advanceApplication(applicationId: string) {
  const app = await prisma.professionalApplication.findUnique({
    where: { id: applicationId }
  });

  if (!app) throw new OnboardingError("Application not found");

  let nextStatus: ProOnboardingStatus = app.status;

  if (app.status === "FORM_PENDING" || app.status === "FORM_SUBMITTED") {
    nextStatus = app.alreadyExperienced ? "ADMIN_REVIEW" : "VIDEO_PENDING";
  }

  if (nextStatus !== app.status) {
    validateTransition(app.status, nextStatus, app.alreadyExperienced);
    return prisma.professionalApplication.update({
      where: { id: applicationId },
      data: { status: nextStatus, submittedAt: app.submittedAt || new Date() }
    });
  }

  return app;
}

export async function markVideoComplete(applicationId: string) {
  const app = await prisma.professionalApplication.findUnique({
    where: { id: applicationId }
  });

  if (!app) throw new OnboardingError("Application not found");
  if (app.status !== "VIDEO_PENDING") {
    throw new OnboardingError(`Video cannot be completed from state ${app.status}`);
  }

  validateTransition(app.status, "QUIZ_PENDING");

  return prisma.professionalApplication.update({
    where: { id: applicationId },
    data: { 
      status: "QUIZ_PENDING",
      videoWatchedAt: new Date()
    }
  });
}

export async function submitQuizResult(applicationId: string, passed: boolean) {
  const app = await prisma.professionalApplication.findUnique({
    where: { id: applicationId }
  });

  if (!app) throw new OnboardingError("Application not found");
  if (app.status !== "QUIZ_PENDING" && app.status !== "QUIZ_FAILED") {
    throw new OnboardingError(`Quiz cannot be taken from state ${app.status}`);
  }

  const nextState = passed ? "QUIZ_PASSED" : "QUIZ_FAILED";
  validateTransition(app.status, nextState);

  // If passed, immediately jump to ADMIN_REVIEW
  const finalState = passed ? "ADMIN_REVIEW" : "QUIZ_FAILED";

  return prisma.professionalApplication.update({
    where: { id: applicationId },
    data: { 
      status: finalState,
      ...(passed ? { quizPassedAt: new Date() } : {})
    }
  });
}
