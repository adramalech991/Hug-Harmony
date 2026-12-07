"use server";

import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { submitQuizResult, OnboardingError } from "@/modules/professionals/services/onboarding";

export async function getQuizQuestions() {
  const session = await requireAuth();
  const userId = session.user.id;

  const app = await prisma.professionalApplication.findUnique({
    where: { userId },
    select: { id: true, status: true },
  });

  if (!app || (app.status !== "QUIZ_PENDING" && app.status !== "QUIZ_FAILED")) {
    return { success: false, error: "Quiz not available" };
  }

  if (app.status === "QUIZ_FAILED") {
    const latestAttempt = await prisma.proQuizAttempt.findFirst({
      where: { applicationId: app.id },
      orderBy: { attemptedAt: "desc" },
    });
    if (latestAttempt?.nextEligibleAt && latestAttempt.nextEligibleAt > new Date()) {
      return { success: false, error: "Cooldown active", cooldownUntil: latestAttempt.nextEligibleAt.toISOString() };
    }
  }

  const quiz = await prisma.quiz.findFirst({
    where: { isProOnboarding: true, isActive: true },
    include: {
      questions: { orderBy: { order: "asc" } },
    },
  });

  if (!quiz) {
    return { success: false, error: "Onboarding quiz not found" };
  }

  // Shuffle options and OMIT the 'correct' flag!
  const questions = quiz.questions.map((q) => {
    const options = (q.options as { id: string; text: string; correct: boolean }[])
      .map(({ id, text }) => ({ id, text })); // Stripping 'correct'
    
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    
    return { id: q.id, text: q.text, options };
  });

  return { success: true, questions };
}

const answerSchema = z.object({
  questionId: z.string(),
  answerId: z.string(),
});
const submitSchema = z.object({
  answers: z.array(answerSchema),
});

export async function submitQuizAnswers(data: unknown) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const parsed = submitSchema.safeParse(data);
    if (!parsed.success) {
      return { success: false, error: parsed.error.errors[0].message };
    }
    const { answers } = parsed.data;

    const app = await prisma.professionalApplication.findUnique({
      where: { userId },
      select: { id: true, status: true },
    });

    if (!app || (app.status !== "QUIZ_PENDING" && app.status !== "QUIZ_FAILED")) {
      return { success: false, error: "Quiz not available" };
    }

    if (app.status === "QUIZ_FAILED") {
      const latestAttempt = await prisma.proQuizAttempt.findFirst({
        where: { applicationId: app.id },
        orderBy: { attemptedAt: "desc" },
      });
      if (latestAttempt?.nextEligibleAt && latestAttempt.nextEligibleAt > new Date()) {
        return { success: false, error: "Cooldown active" };
      }
    }

    const quiz = await prisma.quiz.findFirst({
      where: { isProOnboarding: true, isActive: true },
      include: { questions: true },
    });

    if (!quiz) {
      return { success: false, error: "Onboarding quiz not configured." };
    }

    // Build correct answers map
    const correctMap = new Map();
    quiz.questions.forEach((q) => {
      const options = q.options as { id: string; correct: boolean }[];
      const correctOpt = options.find((o) => o.correct);
      if (correctOpt) {
        correctMap.set(q.id, correctOpt.id);
      }
    });

    const results = answers.map(({ questionId, answerId }) => ({
      questionId,
      answerId,
      correct: correctMap.get(questionId) === answerId,
    }));

    const correctCount = results.filter((r) => r.correct).length;
    const score = (correctCount / correctMap.size) * 100;
    const passed = score >= 80;

    const nextEligibleAt = passed ? null : new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.proQuizAttempt.create({
        data: {
          applicationId: app.id,
          quizId: quiz.id,
          score,
          passed,
          answers: results,
          nextEligibleAt,
        },
      });

      if (passed && app.status === "APPROVED") {
        const application = await tx.professionalApplication.findUnique({
          where: { id: app.id },
          select: { professionalId: true },
        });
        if (application?.professionalId) {
          await tx.professional.update({
            where: { id: application.professionalId },
            data: { isVerified: true },
          });
        }
      }
    });

    // Advance state machine
    await submitQuizResult(app.id, passed);

    return { 
      success: true, 
      score, 
      passed,
      nextEligibleAt: nextEligibleAt ? nextEligibleAt.toISOString() : null
    };
  } catch (error) {
    if (error instanceof OnboardingError) {
      return { success: false, error: error.message };
    }
    console.error("Error submitting quiz:", error);
    return { success: false, error: "Internal server error" };
  }
}

export async function getQuizCooldown() {
  const session = await requireAuth();
  const userId = session.user.id;

  const app = await prisma.professionalApplication.findUnique({
    where: { userId },
    select: { id: true, status: true },
  });

  if (!app) return { success: false, error: "Not found" };

  if (app.status === "QUIZ_FAILED") {
    const latestAttempt = await prisma.proQuizAttempt.findFirst({
      where: { applicationId: app.id },
      orderBy: { attemptedAt: "desc" },
    });
    if (latestAttempt?.nextEligibleAt && latestAttempt.nextEligibleAt > new Date()) {
      return { success: true, nextEligibleAt: latestAttempt.nextEligibleAt.toISOString() };
    }
  }
  return { success: true, nextEligibleAt: null };
}