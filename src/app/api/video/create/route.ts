// src/app/api/video/create/route.ts
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/modules/auth/lib/auth";
import prisma from "@/lib/prisma";
import { createDailyMeeting } from "@/modules/video/services/daily";
import { canUsersInteract } from "@/lib/services/blocking.service";
import { randomUUID } from "crypto";

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { professionalId, appointmentId, scheduledStart } = body;

    if (!professionalId) {
      return NextResponse.json(
        { error: "Professional ID is required" },
        { status: 400 }
      );
    }

    // Verify professional exists and get their user ID
    const professional = await prisma.professional.findUnique({
      where: { id: professionalId },
      select: {
        id: true,
        name: true,
        applications: {
          where: { status: "APPROVED" },
          select: { userId: true },
          take: 1,
        },
      },
    });

    if (!professional) {
      return NextResponse.json(
        { error: "Professional not found" },
        { status: 404 }
      );
    }

    const professionalUserId = professional.applications[0]?.userId;
    if (professionalUserId) {
      const canInteract = await canUsersInteract(
        session.user.id,
        professionalUserId
      );
      if (!canInteract) {
        return NextResponse.json(
          { error: "Cannot start video session with this user" },
          { status: 403 }
        );
      }
    }

    // Get user info
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, name: true, firstName: true, lastName: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Verify appointment ownership and check for existing session
    if (appointmentId) {
      const appointment = await prisma.appointment.findUnique({
        where: { id: appointmentId },
        select: { id: true, userId: true, professionalId: true },
      });

      if (!appointment) {
        return NextResponse.json(
          { error: "Appointment not found" },
          { status: 404 }
        );
      }

      const isApptParticipant =
        appointment.userId === session.user.id ||
        (professionalUserId !== undefined &&
          professionalUserId === session.user.id);

      if (
        appointment.professionalId !== professionalId ||
        (!isApptParticipant && !session.user.isAdmin)
      ) {
        return NextResponse.json(
          { error: "Not authorized for this appointment" },
          { status: 403 }
        );
      }

      const existingSession = await prisma.videoSession.findFirst({
        where: {
          appointmentId,
          status: { in: ["SCHEDULED", "WAITING", "IN_PROGRESS"] },
        },
      });

      if (existingSession) {
        return NextResponse.json({
          videoSession: {
            id: existingSession.id,
            meetingId: existingSession.meetingId,
            externalMeetingId: existingSession.externalMeetingId,
          },
          message: "Existing session found",
        });
      }
    }

    // For instant calls (no appointment), check if there's already an active session between these users
    if (!appointmentId) {
      const existingInstantSession = await prisma.videoSession.findFirst({
        where: {
          userId: session.user.id,
          professionalId,
          appointmentId: null,
          status: { in: ["SCHEDULED", "WAITING", "IN_PROGRESS"] },
          createdAt: {
            gte: new Date(Date.now() - 60 * 60 * 1000), // Last hour
          },
        },
      });

      if (existingInstantSession) {
        return NextResponse.json({
          videoSession: {
            id: existingInstantSession.id,
            meetingId: existingInstantSession.meetingId,
            externalMeetingId: existingInstantSession.externalMeetingId,
          },
          message: "Existing session found",
        });
      }
    }

    // Generate unique external meeting ID
    const externalMeetingId = `hh_${randomUUID()}`;
    const displayName =
      user.name ||
      `${user.firstName || ""} ${user.lastName || ""}`.trim() ||
      "Participant";

    // Create Daily.co meeting
    const { roomUrl, meetingId, token } = await createDailyMeeting(
      externalMeetingId,
      session.user.id,
      displayName
    );

    // Build the data object
    const videoSessionData: {
      meetingId: string;
      externalMeetingId: string;
      mediaRegion: string;
      mediaPlacement: object | null; // Storing the roomUrl and token inside mediaPlacement as a hack for DB schema compatibility
      userId: string;
      professionalId: string;
      scheduledStart: Date | null;
      status: "SCHEDULED" | "WAITING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "NO_SHOW" | "FAILED";
      appointmentId?: string;
    } = {
      meetingId,
      externalMeetingId,
      mediaRegion: "global",
      mediaPlacement: { roomUrl },
      userId: session.user.id,
      professionalId,
      scheduledStart: scheduledStart ? new Date(scheduledStart) : null,
      status: "SCHEDULED",
    };

    if (appointmentId) {
      videoSessionData.appointmentId = appointmentId;
    }

    // Save to database
    const videoSession = await prisma.videoSession.create({
      data: videoSessionData,
    });

    // Create attendee record
    await prisma.videoAttendee.create({
      data: {
        videoSessionId: videoSession.id,
        attendeeId: session.user.id, // Using userId as attendeeId
        externalUserId: session.user.id,
        joinToken: token,
        role: "participant",
        displayName,
      },
    });

    return NextResponse.json({
      videoSession: {
        id: videoSession.id,
        meetingId: videoSession.meetingId,
        externalMeetingId: videoSession.externalMeetingId,
      },
      meeting: {
        MeetingId: meetingId,
        MediaPlacement: { roomUrl, token },
      },
      attendee: {
        AttendeeId: session.user.id,
        ExternalUserId: session.user.id,
        JoinToken: token,
      },
    });
  } catch (error) {
    console.error("Create video session error:", error);
    return NextResponse.json(
      { error: "Failed to create video session" },
      { status: 500 }
    );
  }
}
