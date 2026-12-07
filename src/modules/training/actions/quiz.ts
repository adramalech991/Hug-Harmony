"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { z } from "zod";

export async function getAvailableQuizzes() {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const quizzes = await prisma.quiz.findMany({
      where: { isActive: true },
      include: {
        _count: {
          select: { questions: true }
        },
        attempts: {
          where: { userId },
          orderBy: { attemptedAt: "desc" },
          take: 1
        }
      },
      orderBy: { createdAt: "desc" }
    });

    const formatted = quizzes.map(q => ({
      id: q.id,
      title: q.title,
      description: q.description,
      isProOnboarding: q.isProOnboarding,
      questionCount: q._count.questions,
      lastAttempt: q.attempts[0] ? {
        score: q.attempts[0].score,
        passed: q.attempts[0].passed,
        attemptedAt: q.attempts[0].attemptedAt.toISOString()
      } : null
    }));

    return { success: true, quizzes: formatted };
  } catch (error) {
    console.error("getAvailableQuizzes Error:", error);
    return { success: false, error: "Failed to fetch quizzes" };
  }
}

export async function getQuizQuestions(quizId: string) {
  try {
    const session = await requireAuth();
    if (!session.user.id) return { success: false, error: "Unauthorized" };

    const quiz = await prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: {
          orderBy: { order: "asc" },
        },
      },
    });

    if (!quiz || !quiz.isActive) {
      return { success: false, error: "Quiz not found" };
    }

    // Shuffle options and omit correct flag
    const shuffled = quiz.questions.map((q) => {
      const options = (q.options as any[]).map((o) => ({ id: o.id, text: o.text }));
      for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
      }
      return {
        id: q.id,
        text: q.text,
        options,
      };
    });

    return { success: true, quiz: { id: quiz.id, title: quiz.title, questions: shuffled } };
  } catch (error) {
    console.error("getQuizQuestions Error:", error);
    return { success: false, error: "Internal server error" };
  }
}

const answerSchema = z.object({
  questionId: z.string(),
  answerId: z.string(),
});
const submitSchema = z.object({
  quizId: z.string(),
  answers: z.array(answerSchema),
});

export async function submitGeneralQuiz(data: unknown) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const parsed = submitSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    
    const { quizId, answers } = parsed.data;

    const quiz = await prisma.quiz.findUnique({
      where: { id: quizId },
      include: { questions: true },
    });

    if (!quiz || !quiz.isActive) return { success: false, error: "Quiz not found or inactive" };

    const correctMap = new Map();
    quiz.questions.forEach((q) => {
      const options = q.options as any[];
      const correctOpt = options.find((o) => o.correct);
      if (correctOpt) correctMap.set(q.id, correctOpt.id);
    });

    const results = answers.map(({ questionId, answerId }) => ({
      questionId,
      answerId,
      correct: correctMap.get(questionId) === answerId,
      correctAnswerId: correctMap.get(questionId) // For the results view
    }));

    const correctCount = results.filter((r) => r.correct).length;
    const score = (correctCount / correctMap.size) * 100;
    const passed = score >= 80;

    await prisma.quizAttempt.create({
      data: {
        userId,
        quizId: quiz.id,
        score,
        passed,
        answers: results,
      },
    });

    // Special logic for pro onboarding handled purely by /onboarding/quiz.ts,
    // so we don't mix logic here anymore.

    return {
      success: true,
      score,
      passed,
      results // Return correct answers for results view!
    };
  } catch (error) {
    console.error("submitGeneralQuiz Error:", error);
    return { success: false, error: "Internal server error" };
  }
}