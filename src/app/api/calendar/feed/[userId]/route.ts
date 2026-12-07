// File: src/app/api/calendar/feed/[userId]/route.ts

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import prisma from "@/lib/prisma";
import { authOptions } from "@/modules/auth/lib/auth";
import { createEvent, EventAttributes } from "ics";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { userId } = await params; // <-- Added 'await' here

  if (session.user.id !== userId && !session.user.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const proApp = await prisma.professionalApplication.findUnique({
      where: { userId },
      select: { status: true, professionalId: true },
    });

    const whereClause =
      proApp?.status === "APPROVED" && proApp.professionalId
        ? {
            OR: [{ userId }, { professionalId: proApp.professionalId }],
            startTime: { gte: new Date() },
          }
        : { userId, startTime: { gte: new Date() } };

    const appointments = await prisma.appointment.findMany({
      where: whereClause,
      include: {
        user: { select: { name: true, email: true } },
        professional: {
          select: {
            name: true,
            rate: true,
            applications: { select: { user: { select: { location: true } } } },
          },
        },
      },
    });

    const icsEvents: string[] = [];

    const formatICalDate = (
      date: Date
    ): [number, number, number, number, number] => [
      date.getUTCFullYear(),
      date.getUTCMonth() + 1,
      date.getUTCDate(),
      date.getUTCHours(),
      date.getUTCMinutes(),
    ];

    for (const appt of appointments) {
      const event: EventAttributes = {
        start: formatICalDate(appt.startTime),
        end: formatICalDate(appt.endTime),
        title: `Appointment with ${appt.professional?.name || "Professional"}`,
        description: `Appointment with ${
          appt.professional?.name || "Professional"
        } for ${appt.user?.name || "Client"}. Rate: $${appt.professional?.rate || 50}`,
        location:
          appt.professional?.applications?.[0]?.user?.location ||
          "Virtual Session",
      };

      const { value, error } = createEvent(event);

      if (!error && value) {
        // Strip VCALENDAR wrapper
        const cleaned = value
          .replace(/^BEGIN:VCALENDAR\r?\n/, "")
          .replace(/END:VCALENDAR\r?\n?$/, "");
        icsEvents.push(cleaned);
      }
    }

    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "CALSCALE:GREGORIAN",
      ...icsEvents,
      "END:VCALENDAR",
    ].join("\r\n");

    // Stream ICS content directly
    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `inline; filename="appointments.ics"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Calendar feed error:", error);
    return NextResponse.json(
      { error: "Failed to generate calendar feed" },
      { status: 500 }
    );
  }
}
