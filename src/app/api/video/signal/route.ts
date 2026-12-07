import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/modules/auth/lib/auth";
import { pusherServer } from "@/lib/pusher";
import prisma from "@/lib/prisma";
import { canUsersInteract } from "@/lib/services/blocking.service";

const ALLOWED_VIDEO_ACTIONS = new Set([
  "video_invite",
  "video_accept",
  "video_decline",
  "video_end",
  "video_join",
]);

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { targetUserId, action, sessionId, ...data } = body;

    if (!targetUserId || !action || !sessionId) {
      return NextResponse.json(
        { error: "targetUserId, action, and sessionId are required" },
        { status: 400 }
      );
    }

    if (!ALLOWED_VIDEO_ACTIONS.has(action)) {
      return NextResponse.json(
        { error: "Invalid video signal action" },
        { status: 400 }
      );
    }

    if (
      !/^[0-9a-fA-F]{24}$/.test(String(targetUserId)) ||
      !/^[0-9a-fA-F]{24}$/.test(String(sessionId))
    ) {
      return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
    }

    const canInteract = await canUsersInteract(session.user.id, targetUserId);
    if (!canInteract) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const videoSession = await prisma.videoSession.findUnique({
      where: { id: sessionId },
      select: {
        userId: true,
        professional: {
          select: {
            applications: {
              where: { status: "APPROVED" },
              select: { userId: true },
              take: 1,
            },
          },
        },
      },
    });

    if (!videoSession) {
      return NextResponse.json(
        { error: "Video session not found" },
        { status: 404 }
      );
    }

    const professionalUserId =
      videoSession.professional?.applications?.[0]?.userId;
    const participants = new Set(
      [videoSession.userId, professionalUserId].filter(Boolean)
    );

    if (
      !participants.has(session.user.id) ||
      !participants.has(targetUserId)
    ) {
      return NextResponse.json(
        { error: "Not authorized for this video session" },
        { status: 403 }
      );
    }

    // Trigger video signal event to the target user's private channel
    await pusherServer.trigger(
      `private-user-${targetUserId}`,
      "videoCallSignal",
      {
        videoSignal: {
          type: action,
          sessionId,
          senderId: session.user.id,
          timestamp: new Date().toISOString(),
          ...data,
        },
      }
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Video signal error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
