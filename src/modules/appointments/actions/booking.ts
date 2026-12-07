"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { format } from "date-fns";
import { toZonedTime } from "date-fns-tz";
import { z } from "zod";
import { sendAppointmentBookedEmails } from "@/lib/services/email";
import { createAppointmentSystemMessage } from "@/modules/appointments/services/appointment-messages";
import { canUsersInteract } from "@/lib/services/blocking.service";

const BUFFER_MINUTES = 30;
const MIN_BOOKING_MINUTES = 30;
const MAX_BOOKING_HOURS = 12;

const bookingInputSchema = z.object({
  professionalId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid professional ID"),
  startTime: z.string().min(1),
  endTime: z.string().min(1),
  venue: z.enum(["host", "visit", "video"]),
});

export async function createBooking(data: {
  professionalId: string;
  startTime: string;
  endTime: string;
  venue: "host" | "visit" | "video";
}) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const parsed = bookingInputSchema.safeParse(data);
    if (!parsed.success) {
      return { success: false, error: "Invalid booking details" };
    }

    const { professionalId, startTime, endTime, venue } = parsed.data;

    const start = new Date(startTime);
    const end = new Date(endTime);

    if (
      isNaN(start.getTime()) ||
      isNaN(end.getTime()) ||
      start >= end ||
      start <= new Date()
    ) {
      return { success: false, error: "Invalid booking time range" };
    }

    const durationMs = end.getTime() - start.getTime();
    if (
      durationMs < MIN_BOOKING_MINUTES * 60 * 1000 ||
      durationMs > MAX_BOOKING_HOURS * 60 * 60 * 1000
    ) {
      return {
        success: false,
        error: `Booking duration must be between ${MIN_BOOKING_MINUTES} minutes and ${MAX_BOOKING_HOURS} hours`,
      };
    }

    const professional = await prisma.professional.findUnique({
      where: { id: professionalId },
      select: {
        venue: true,
        rate: true,
        offersVideo: true,
        videoRate: true,
        name: true,
        paymentBlockedAt: true,
        availability: {
          select: { dayOfWeek: true, slots: true },
        },
        availabilityOverrides: {
          where: {
            startDate: { lt: end },
            endDate: { gt: start },
          },
          select: { id: true },
          take: 1,
        },
        applications: {
          where: { status: "APPROVED" },
          select: {
            userId: true,
            user: {
              select: {
                email: true,
                firstName: true,
                lastName: true,
                name: true,
                timezone: true,
              },
            },
          },
          take: 1,
        },
      },
    });

    if (!professional) return { success: false, error: "Professional not found" };

    if (professional.paymentBlockedAt) {
      return {
        success: false,
        error: "Professional is temporarily unavailable for bookings",
      };
    }

    const professionalUserId = professional.applications[0]?.userId;
    if (professionalUserId === userId) {
      return { success: false, error: "You cannot book an appointment with yourself" };
    }

    if (professionalUserId) {
      const canInteract = await canUsersInteract(userId, professionalUserId);
      if (!canInteract) {
        return {
          success: false,
          error: "Unable to book an appointment with this professional",
        };
      }
    }

    if (professional.availabilityOverrides.length > 0) {
      return {
        success: false,
        error: "Professional is unavailable during the selected time",
      };
    }

    if (professional.availability.length > 0) {
      const tz = professional.applications[0]?.user?.timezone || "UTC";
      const slotIntervalMs = 30 * 60 * 1000;
      for (let t = start.getTime(); t < end.getTime(); t += slotIntervalMs) {
        const zoned = toZonedTime(new Date(t), tz);
        const dayOfWeek = zoned.getDay();
        const slotLabel = format(zoned, "h:mm a");
        const dayAvail = professional.availability.find(
          (a) => a.dayOfWeek === dayOfWeek
        );
        if (!dayAvail || !dayAvail.slots.includes(slotLabel)) {
          return {
            success: false,
            error: "Selected time is outside the professional's available hours",
          };
        }
      }
    }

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
    const rate =
      finalVenue === "video"
        ? (professional.videoRate ?? professional.rate)
        : professional.rate;

    const bookingTxResult = await prisma.$transaction(async (tx) => {
      const overlappingAppointment = await tx.appointment.findFirst({
        where: {
          professionalId,
          status: { in: ["upcoming", "pending", "ongoing"] },
          startTime: { lt: end },
          endTime: { gt: start },
        },
        select: { id: true },
      });

      if (overlappingAppointment) {
        return { error: "Time slot overlaps with existing appointment." as const };
      }

      const appointmentWithBufferConflict = await tx.appointment.findFirst({
        where: {
          professionalId,
          status: { in: ["upcoming", "pending", "ongoing"] },
          endTime: { gt: new Date(start.getTime() - bufferMs), lte: start },
        },
        select: { id: true },
      });

      if (appointmentWithBufferConflict) {
        return { error: "Time slot falls within a buffer period." as const };
      }

      const newBookingBufferEnd = new Date(end.getTime() + bufferMs);
      const nextAppointmentConflict = await tx.appointment.findFirst({
        where: {
          professionalId,
          status: { in: ["upcoming", "pending", "ongoing"] },
          startTime: { gte: end, lt: newBookingBufferEnd },
        },
        select: { id: true },
      });

      if (nextAppointmentConflict) {
        return { error: "Booking buffer overlaps with next appointment." as const };
      }

      const created = await tx.appointment.create({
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

      return { appointment: created };
    });

    if ("error" in bookingTxResult) {
      return { success: false, error: bookingTxResult.error };
    }

    const newAppointment = bookingTxResult.appointment;

    if (userId && professionalUserId) {
      const messageText = `📅 Appointment auto-confirmed for ${format(start, "MMMM d, yyyy")} at ${format(start, "h:mm a")}.`;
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
