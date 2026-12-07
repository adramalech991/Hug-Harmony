"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { revalidatePath } from "next/cache";

export async function getAdminQuizzes() {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    const quizzes = await prisma.quiz.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { questions: true } },
      }
    });

    return { 
      success: true, 
      quizzes: quizzes.map(q => ({
        ...q,
        createdAt: q.createdAt.toISOString(),
        updatedAt: q.updatedAt.toISOString(),
        questionCount: q._count.questions
      })) 
    };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to fetch quizzes" };
  }
}

export async function getAdminQuiz(id: string) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    const quiz = await prisma.quiz.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: { order: "asc" }
        }
      }
    });

    if (!quiz) return { success: false, error: "Not found" };

    return { 
      success: true, 
      quiz: {
        ...quiz,
        createdAt: quiz.createdAt.toISOString(),
        updatedAt: quiz.updatedAt.toISOString(),
      }
    };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to fetch quiz" };
  }
}

export async function createAdminQuiz(data: any) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    const quiz = await prisma.quiz.create({
      data: {
        title: data.title,
        description: data.description,
        isProOnboarding: data.isProOnboarding,
        isActive: data.isActive,
        questions: {
          create: data.questions.map((q: any) => ({
            text: q.text,
            options: q.options,
            order: q.order,
          }))
        }
      }
    });

    revalidatePath("/admin/dashboard/quizzes");
    return { success: true, quiz };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to create quiz" };
  }
}

export async function updateAdminQuiz(id: string, data: any) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    // We use a transaction because we have to replace questions
    await prisma.$transaction(async (tx) => {
      await tx.quizQuestion.deleteMany({ where: { quizId: id } });
      await tx.quiz.update({
        where: { id },
        data: {
          title: data.title,
          description: data.description,
          isProOnboarding: data.isProOnboarding,
          isActive: data.isActive,
          questions: {
            create: data.questions.map((q: any) => ({
              text: q.text,
              options: q.options,
              order: q.order,
            }))
          }
        }
      });
    });

    revalidatePath("/admin/dashboard/quizzes");
    return { success: true };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to update quiz" };
  }
}

export async function updateAdminQuizStatus(id: string, isActive: boolean) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    await prisma.quiz.update({
      where: { id },
      data: { isActive }
    });

    revalidatePath("/admin/dashboard/quizzes");
    return { success: true };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to update quiz status" };
  }
}

export async function deleteAdminQuiz(id: string) {
  try {
    const session = await requireAuth();
    if (!session.user.isAdmin) return { success: false, error: "Unauthorized" };

    await prisma.quiz.delete({ where: { id } });

    revalidatePath("/admin/dashboard/quizzes");
    return { success: true };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Failed to delete quiz" };
  }
}