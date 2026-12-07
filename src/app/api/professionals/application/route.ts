import { NextRequest, NextResponse } from "next/server";
import { Prisma, ProOnboardingStatus } from "@prisma/client";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/modules/auth/lib/auth";
import prisma from "@/lib/prisma";
import { submitApplication } from "@/modules/professionals/actions/apply";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const me = searchParams.get("me");
    const id = searchParams.get("id");

    if (me === "true") {
      const application = await prisma.professionalApplication.findFirst({
        where: { userId: session.user.id },
        select: {
          id: true,
          status: true,
          professionalId: true,
          rate: true,
          offersVideo: true,
          videoRate: true,
          venue: true,
          submittedAt: true,
          videoWatchedAt: true,
          quizPassedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!application) {
        return NextResponse.json({
          status: null,
          professionalId: null,
          applications: null,
        });
      }

      return NextResponse.json({
        status: application.status,
        professionalId: application.professionalId,
        applications: {
          id: application.id,
          rate: application.rate,
          offersVideo: application.offersVideo,
          videoRate: application.videoRate,
          venue: application.venue,
          submittedAt: application.submittedAt,
          videoWatchedAt: application.videoWatchedAt,
          quizPassedAt: application.quizPassedAt,
          createdAt: application.createdAt,
          updatedAt: application.updatedAt,
        },
      });
    }

    if (!session.user.isAdmin && !session.user.isModerator) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (id) {
      const app = await prisma.professionalApplication.findUnique({
        where: { id },
        include: {
          user: {
            select: { name: true, profileImage: true, biography: true },
          },
          quizAttempts: {
            orderBy: { attemptedAt: "desc" },
          },
        },
      });

      if (!app) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }

      const watch = await prisma.trainingVideoWatch.findFirst({
        where: { applicationId: app.id },
        include: { video: true },
        orderBy: { lastWatchedAt: "desc" },
      });

      return NextResponse.json({
        id: app.id,
        name: app.user.name ?? "Unknown",
        avatarUrl: app.user.profileImage ?? null,
        biography: app.user.biography ?? "",
        rate: app.rate,
        offersVideo: app.offersVideo,
        videoRate: app.videoRate,
        venue: app.venue,
        status: app.status,
        createdAt: app.createdAt,
        submittedAt: app.submittedAt,
        videoWatchedAt: app.videoWatchedAt,
        quizPassedAt: app.quizPassedAt,
        video: watch
          ? {
              watchedSec: watch.watchedSec,
              durationSec: watch.video.durationSec ?? 0,
              isCompleted: watch.isCompleted,
            }
          : null,
        quizAttempts: app.quizAttempts,
      });
    }

    const statusParam = (searchParams.get("status") ?? "all") as
      | ProOnboardingStatus
      | "all";
    const search = searchParams.get("search") ?? "";

    const where: Prisma.ProfessionalApplicationWhereInput = {};
    if (statusParam !== "all") {
      where.status = statusParam;
    }
    if (search) {
      where.user = { name: { contains: search, mode: "insensitive" } };
    }

    const apps = await prisma.professionalApplication.findMany({
      where,
      include: {
        user: { select: { name: true, profileImage: true } },
        quizAttempts: {
          select: { score: true, attemptedAt: true, nextEligibleAt: true },
          orderBy: { attemptedAt: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = await Promise.all(
      apps.map(async (a) => {
        const watch = await prisma.trainingVideoWatch.findFirst({
          where: { applicationId: a.id },
          include: { video: true },
          orderBy: { lastWatchedAt: "desc" },
        });

        return {
          id: a.id,
          name: a.user?.name ?? "Unknown",
          avatarUrl: a.user?.profileImage ?? null,
          rate: a.rate,
          offersVideo: a.offersVideo,
          videoRate: a.videoRate,
          venue: a.venue,
          status: a.status,
          createdAt: a.createdAt,
          submittedAt: a.submittedAt,
          videoWatchedAt: a.videoWatchedAt,
          quizPassedAt: a.quizPassedAt,
          video: watch
            ? {
                watchedSec: watch.watchedSec,
                durationSec: watch.video.durationSec ?? 0,
                isCompleted: watch.isCompleted,
              }
            : null,
          latestQuiz: a.quizAttempts[0] ?? null,
          professionalId: a.professionalId,
        };
      })
    );

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("GET /api/professionals/application error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const result = await submitApplication(body);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Failed to submit application" },
        { status: 400 }
      );
    }

    const updatedApp = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { status: true },
    });

    const nextStep =
      updatedApp?.status === "VIDEO_PENDING"
        ? "/dashboard/edit-profile/professional-application/video"
        : updatedApp?.status === "QUIZ_PENDING"
          ? "/dashboard/edit-profile/professional-application/quiz"
          : "/dashboard/edit-profile/professional-application/status";

    return NextResponse.json({ success: true, nextStep }, { status: 201 });
  } catch (error) {
    console.error("POST /api/professionals/application error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
