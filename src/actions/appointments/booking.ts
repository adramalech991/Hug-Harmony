"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { format } from "date-fns";
import { sendAppointmentBookedEmails } from "@/lib/services/email";
import { createAppointmentSystemMessage } from "@/lib/services/appointment-messages";

const BUFFER_MINUTES = 30;

export async function createBooking(data: {
  professionalId: string;
  startTime: string;
  endTime: string;
  venue: "host" | "visit" | "video";
}) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;
    const { professionalId, startTime, endTime, venue } = data;

    const start = new Date(startTime);
    const end = new Date(endTime);

    if (start >= end || start < new Date()) {
      return { success: false, error: "Invalid booking time range" };
    }

    const professional = await prisma.professional.findUnique({
      where: { id: professionalId },
      select: {
        venue: true,
        rate: true,
        offersVideo: true,
        videoRate: true,
        name: true,
        applications: {
          where: { status: "APPROVED" },
          select: {
            userId: true,
            user: { select: { email: true, firstName: true, lastName: true, name: true } },
          },
          take: 1,
        },
      },
    });

    if (!professional) return { success: false, error: "Professional not found" };

    const client = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true, lastName: true, name: true },
    });

    if (!client) return { success: false, error: "User not found" };

    let finalVenue: "host" | "visit" | "video";
    if (venue === "video") {
      if (!professional.offersVideo) return { success: false, error: "Video not offered" };
      finalVenue = "video";
    } else if (professional.venue === "host" || professional.venue === "visit") {
      finalVenue = professional.venue;
    } else if (professional.venue === "both") {
      finalVenue = venue as "host" | "visit";
    } else {
      return { success: false, error: "Invalid venue configuration" };
    }

    const bufferMs = BUFFER_MINUTES * 60 * 1000;

    const overlappingAppointment = await prisma.appointment.findFirst({
      where: {
        professionalId,
        status: { in: ["upcoming", "pending"] },
        startTime: { lt: end },
        endTime: { gt: start },
      },
    });

    if (overlappingAppointment) return { success: false, error: "Time slot overlaps with existing appointment." };

    const appointmentWithBufferConflict = await prisma.appointment.findFirst({
      where: {
        professionalId,
        status: { in: ["upcoming", "pending"] },
        endTime: { gt: new Date(start.getTime() - bufferMs), lte: start },
      },
    });

    if (appointmentWithBufferConflict) return { success: false, error: "Time slot falls within a buffer period." };

    const newBookingBufferEnd = new Date(end.getTime() + bufferMs);
    const nextAppointmentConflict = await prisma.appointment.findFirst({
      where: {
        professionalId,
        status: { in: ["upcoming", "pending"] },
        startTime: { gte: end, lt: newBookingBufferEnd },
      },
    });

    if (nextAppointmentConflict) return { success: false, error: "Booking buffer overlaps with next appointment." };

    const rate = finalVenue === "video" ? (professional.videoRate ?? professional.rate) : professional.rate;

    const newAppointment = await prisma.appointment.create({
      data: {
        userId,
        professionalId,
        startTime: start,
        endTime: end,
        status: "upcoming",
        venue: finalVenue,
        rate,
      },
    });

    const professionalUserId = professional.applications[0]?.userId;
    if (userId && professionalUserId) {
      const messageText = `?? Appointment auto-confirmed for ${format(start, "MMMM d, yyyy")} at ${format(start, "h:mm a")}.`;
      createAppointmentSystemMessage(userId, professionalUserId, messageText, newAppointment.id).catch(console.error);
    }

    const professionalUser = professional.applications[0]?.user;
    if (client.email && professionalUser?.email) {
      const durationHours = (end.getTime() - start.getTime()) / 3600000;
      const amount = `$${((rate || 0) * durationHours).toFixed(2)}`;
      const duration = `${durationHours.toFixed(1)} hour${durationHours !== 1 ? "s" : ""}`;
      const venueLabel = finalVenue === "host" ? "Professional's Location" : finalVenue === "visit" ? "Client's Location" : "Video Session";
      const clientName = client.name || `${client.firstName || ""} ${client.lastName || ""}`.trim() || "Client";
      const professionalName = professional.name || "Professional";

      sendAppointmentBookedEmails(client.email, clientName, professionalUser.email, professionalName, format(start, "MMMM d, yyyy"), format(start, "h:mm a"), duration, amount, venueLabel).catch(console.error);
    }

    return { success: true, appointmentId: newAppointment.id };
  } catch (error) {
    console.error("createBooking error:", error);
    return { success: false, error: "Internal server error" };
  }
}
