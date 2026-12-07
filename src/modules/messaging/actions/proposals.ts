"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { format } from "date-fns";
import { pusherServer } from "@/lib/pusher";
import { sendAppointmentRequestEmail, sendAppointmentConfirmedEmail } from "@/lib/services/email";
import { createAppointmentNotification } from "@/modules/notifications/lib/notifications";

export async function createProposal(data: {
  conversationId: string;
  userId?: string;
  professionalId?: string;
  startTime: string;
  endTime: string;
  venue?: string;
}) {
  try {
    const session = await requireAuth();
    const { conversationId, startTime: startTimeStr, endTime: endTimeStr, venue } = data;
    
    const startTime = new Date(startTimeStr);
    const endTime = new Date(endTimeStr);
    
    if (startTime >= endTime || startTime < new Date()) {
      return { success: false, error: "Invalid time range" };
    }

    const professionalApp = await prisma.professionalApplication.findFirst({
      where: { userId: session.user.id, status: "APPROVED" },
    });
    
    const isProfessional = !!professionalApp?.professionalId;
    let professionalId: string;
    let targetUserId: string;
    let recipientId: string;

    if (isProfessional) {
      if (!conversationId || !data.userId) return { success: false, error: "Missing data" };
      professionalId = professionalApp.professionalId!;
      targetUserId = data.userId;
      recipientId = data.userId;
    } else {
      if (!conversationId || !data.professionalId) return { success: false, error: "Missing data" };
      professionalId = data.professionalId;
      targetUserId = session.user.id;
      
      const profApp = await prisma.professionalApplication.findFirst({
        where: { professionalId, status: "APPROVED" },
        select: { userId: true },
      });
      if (!profApp?.userId) return { success: false, error: "Professional not found" };
      recipientId = profApp.userId;
    }

    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { userId1: true, userId2: true },
    });

    if (!conversation) return { success: false, error: "Conversation not found" };
    
    if (![conversation.userId1, conversation.userId2].includes(session.user.id)) {
      return { success: false, error: "Unauthorized" };
    }

    const professional = await prisma.professional.findUnique({
      where: { id: professionalId },
      select: { venue: true, rate: true, name: true, applications: { where: { status: "APPROVED" }, select: { user: { select: { email: true, firstName: true, lastName: true, name: true } } }, take: 1 } },
    });

    if (!professional) return { success: false, error: "Professional not found" };

    let finalVenue: "host" | "visit" | undefined;
    if (professional.venue === "both") {
      if (!venue) return { success: false, error: "Venue required" };
      finalVenue = venue as "host" | "visit";
    } else {
      finalVenue = professional.venue as "host" | "visit";
    }

    const overlapping = await prisma.appointment.findFirst({
      where: { professionalId, status: { in: ["upcoming", "pending"] }, startTime: { lt: endTime }, endTime: { gt: startTime } },
    });

    if (overlapping) return { success: false, error: "Time slot already booked" };

    const proposal = await prisma.proposal.create({
      data: {
        professionalId,
        userId: targetUserId,
        conversationId,
        startTime,
        endTime,
        venue: finalVenue,
        status: "pending",
        initiator: isProfessional ? "professional" : "user",
      },
    });

    const messageText = isProfessional
      ? `?? Session proposal: ${format(startTime, "MMMM d, yyyy")} from ${format(startTime, "h:mm a")} to ${format(endTime, "h:mm a")}. Venue: ${finalVenue}. Please accept or reject.`
      : `?? Appointment request: ${format(startTime, "MMMM d, yyyy")} from ${format(startTime, "h:mm a")} to ${format(endTime, "h:mm a")}. Venue: ${finalVenue}. Please accept or decline.`;

    const message = await prisma.message.create({
      data: {
        conversationId,
        senderId: session.user.id,
        recipientId,
        text: messageText,
        isAudio: false,
        proposalId: proposal.id,
      },
      include: {
        senderUser: { select: { firstName: true, lastName: true, profileImage: true, professionalApplication: { select: { professionalId: true } } } },
      },
    });

    const senderName = `${message.senderUser?.firstName ?? ""} ${message.senderUser?.lastName ?? ""}`.trim() || "Unknown User";

    const formattedMessage = {
      id: message.id,
      text: message.text,
      imageUrl: null,
      createdAt: message.createdAt.toISOString(),
      senderId: message.senderId,
      recipientId: message.recipientId,
      isAudio: false,
      isSystem: false,
      proposalId: proposal.id,
      proposalStatus: "pending",
      initiator: isProfessional ? "professional" : "user",
      sender: {
        name: senderName,
        profileImage: message.senderUser?.profileImage ?? null,
        isProfessional,
        professionalId: professionalApp?.professionalId ?? null,
      },
    };

    pusherServer.trigger(`presence-conversation-${conversationId}`, "proposalUpdate", { type: "newMessage", conversationId, message: formattedMessage }).catch(console.error);

    if (!isProfessional) {
      const professionalUser = professional.applications[0]?.user;
      if (professionalUser?.email) {
        const durationHours = (endTime.getTime() - startTime.getTime()) / 3600000;
        const amount = `$${((professional.rate || 0) * durationHours).toFixed(2)}`;
        const duration = `${durationHours.toFixed(1)} hour${durationHours !== 1 ? "s" : ""}`;
        const venueLabel = finalVenue === "host" ? "Professional's Location" : "Client's Location";
        const professionalName = professionalUser.name || `${professionalUser.firstName || ""} ${professionalUser.lastName || ""}`.trim() || professional.name || "Professional";

        sendAppointmentRequestEmail(professionalUser.email, professionalName, senderName, format(startTime, "MMMM d, yyyy"), `${format(startTime, "h:mm a")} - ${format(endTime, "h:mm a")}`, duration, amount, venueLabel, conversationId).catch(console.error);
      }
    }

    const notificationContent = isProfessional
      ? `${senderName} sent you a session proposal for ${format(startTime, "MMMM d, yyyy")} at ${format(startTime, "h:mm a")}`
      : `${senderName} sent you an appointment request for ${format(startTime, "MMMM d, yyyy")} at ${format(startTime, "h:mm a")}`;

    createAppointmentNotification(recipientId, notificationContent, proposal.id, session.user.id).catch(console.error);

    return { success: true, proposal };
  } catch (error) {
    console.error("Error creating proposal:", error);
    return { success: false, error: "Server error" };
  }
}

export async function updateProposalStatus(proposalId: string, newStatus: "accepted" | "rejected") {
  try {
    const session = await requireAuth();
    
    if (!["accepted", "rejected"].includes(newStatus)) {
      return { success: false, error: "Invalid status" };
    }

    const proposal = await prisma.proposal.findUnique({
      where: { id: proposalId },
      include: {
        professional: { include: { applications: { where: { status: "APPROVED" }, include: { user: true } } } },
        user: true,
        conversation: true,
      },
    });

    if (!proposal) return { success: false, error: "Proposal not found" };
    if (!proposal.startTime || !proposal.endTime) return { success: false, error: "Invalid proposal dates" };

    const professionalUser = proposal.professional.applications[0]?.user;
    if (!professionalUser) return { success: false, error: "Professional configuration error" };

    let isAuthorized = false;
    let responderName = "";
    let recipientId = "";
    let recipientUser = null;

    if (proposal.initiator === "professional") {
      isAuthorized = session.user.id === proposal.userId;
      responderName = proposal.user.name || `${proposal.user.firstName || ""} ${proposal.user.lastName || ""}`.trim() || "Client";
      recipientId = professionalUser.id;
      recipientUser = professionalUser;
    } else {
      isAuthorized = session.user.id === professionalUser.id;
      responderName = professionalUser.name || `${professionalUser.firstName || ""} ${professionalUser.lastName || ""}`.trim() || proposal.professional.name || "Professional";
      recipientId = proposal.userId;
      recipientUser = proposal.user;
    }

    if (!isAuthorized) return { success: false, error: "Unauthorized to update this proposal" };
    if (proposal.status !== "pending") return { success: false, error: "Proposal is no longer pending" };

    if (newStatus === "accepted") {
      const overlapping = await prisma.appointment.findFirst({
        where: { professionalId: proposal.professionalId, status: { in: ["upcoming", "pending"] }, startTime: { lt: proposal.endTime }, endTime: { gt: proposal.startTime } },
      });
      if (overlapping) return { success: false, error: "Time slot is no longer available" };
    }

    const updatedProposal = await prisma.proposal.update({
      where: { id: proposalId },
      data: { status: newStatus },
    });

    let newAppointment = null;
    if (newStatus === "accepted") {
      newAppointment = await prisma.appointment.create({
        data: {
          userId: proposal.userId,
          professionalId: proposal.professionalId,
          startTime: proposal.startTime,
          endTime: proposal.endTime,
          status: "upcoming",
          venue: proposal.venue,
          rate: proposal.professional.rate,
        },
      });
    }

    await prisma.message.updateMany({
      where: { proposalId: proposal.id },
      data: { text: `Proposal ${newStatus}` }, 
      // Keep it simple here, since frontend uses proposal status to render it anyway.
    });

    const statusMessageText = newStatus === "accepted"
      ? `? Proposal accepted. Appointment scheduled for ${format(proposal.startTime, "MMMM d, yyyy")} at ${format(proposal.startTime, "h:mm a")}.`
      : `? Proposal was declined.`;

    const statusMessage = await prisma.message.create({
      data: {
        conversationId: proposal.conversationId,
        senderId: session.user.id,
        recipientId,
        text: statusMessageText,
        isSystem: true,
      },
    });

    pusherServer.trigger(`presence-conversation-${proposal.conversationId}`, "proposalUpdate", {
      type: "proposalStatusChange",
      proposalId: proposal.id,
      status: newStatus,
      systemMessage: {
        id: statusMessage.id,
        text: statusMessage.text,
        createdAt: statusMessage.createdAt.toISOString(),
        isSystem: true,
      },
    }).catch(console.error);

    if (newStatus === "accepted" && recipientUser.email) {
      const durationHours = (proposal.endTime.getTime() - proposal.startTime.getTime()) / 3600000;
      const amount = `$${((proposal.professional.rate || 0) * durationHours).toFixed(2)}`;
      const venueLabel = proposal.venue === "host" ? "Professional's Location" : "Client's Location";
      
      const clientName = proposal.user.name || `${proposal.user.firstName || ""} ${proposal.user.lastName || ""}`.trim() || "Client";
      const proName = professionalUser.name || `${professionalUser.firstName || ""} ${professionalUser.lastName || ""}`.trim() || proposal.professional.name || "Professional";

      sendAppointmentConfirmedEmail(
        recipientUser.email,
        recipientId === proposal.userId ? clientName : proName,
        responderName,
        format(proposal.startTime, "MMMM d, yyyy"),
        format(proposal.startTime, "h:mm a"),
        `${durationHours} hr`,
        amount,
        venueLabel
      ).catch(console.error);
    }

    return {
      success: true,
      proposal: updatedProposal,
      appointmentId: newAppointment?.id ?? null,
    };
  } catch (error) {
    console.error("Error updating proposal:", error);
    return { success: false, error: "Server error" };
  }
}