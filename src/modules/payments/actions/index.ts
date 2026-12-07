"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import {
  getPaymentMethodStatus as libGetPaymentMethodStatus,
  createPaymentMethodSetup as libCreatePaymentMethodSetup,
  confirmPaymentMethodAdded as libConfirmPaymentMethodAdded,
  removePaymentMethod as libRemovePaymentMethod,
  getFeeChargesForProfessional,
  getFeeChargeById,
  getPendingFeeTotal,
  getPendingConfirmations,
  confirmAppointment,
  getConfirmationByAppointmentId,
  hasPendingConfirmations,
  ensureConfirmationExists,
  getPendingConfirmationCount,
} from "@/modules/payments/services";
import { FeeChargeStatus } from "@/modules/payments/types/payments";

export async function getPaymentMethodStatusAction() {
  try {
    const session = await requireAuth();
    const application = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { professionalId: true, status: true },
    });
    if (application?.status !== "APPROVED" || !application.professionalId) {
      return {
        success: false as const,
        code: "NOT_PROFESSIONAL" as const,
        error: "Must be approved professional",
      };
    }
    const status = await libGetPaymentMethodStatus(application.professionalId);
    return { success: true as const, data: status };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Internal server error" };
  }
}

export async function createPaymentMethodSetupAction() {
  try {
    const session = await requireAuth();
    const application = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { professionalId: true, status: true },
    });
    if (application?.status !== "APPROVED" || !application.professionalId) {
      return { success: false, error: "Must be approved professional" };
    }
    const setupIntent = await libCreatePaymentMethodSetup(application.professionalId);
    return { success: true, data: setupIntent };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Internal server error" };
  }
}

export async function confirmPaymentMethodAddedAction(paymentMethodId: string) {
  try {
    const session = await requireAuth();
    const application = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { professionalId: true, status: true },
    });
    if (application?.status !== "APPROVED" || !application.professionalId) {
      return { success: false, error: "Must be approved professional" };
    }
    const result = await libConfirmPaymentMethodAdded(application.professionalId, paymentMethodId);
    return { success: true, data: result };
  } catch (error: unknown) {
    console.error(error);
    return { success: false, error: error instanceof Error ? error.message : "Internal server error" };
  }
}

export async function removePaymentMethodAction() {
  try {
    const session = await requireAuth();
    const application = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { professionalId: true, status: true },
    });
    if (application?.status !== "APPROVED" || !application.professionalId) {
      return { success: false, error: "Must be approved professional" };
    }
    const pendingCharges = await prisma.feeCharge.count({
      where: { professionalId: application.professionalId, status: { in: ["pending", "failed"] } },
    });
    if (pendingCharges > 0) return { success: false, error: "Pending fees exist" };
    await libRemovePaymentMethod(application.professionalId);
    return { success: true };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Internal server error" };
  }
}

export async function getFeeChargesAction(params: { status?: FeeChargeStatus, startDate?: string, endDate?: string, page?: number, limit?: number, pendingOnly?: boolean }) {
  try {
    const session = await requireAuth();
    const application = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { professionalId: true, status: true },
    });
    if (application?.status !== "APPROVED" || !application.professionalId) {
      return { success: false, error: "Must be approved professional" };
    }
    if (params.pendingOnly) {
      const pendingFees = await getPendingFeeTotal(application.professionalId);
      return { success: true, data: { pendingFees } };
    }
    const feeCharges = await getFeeChargesForProfessional(application.professionalId, {
      status: params.status,
      startDate: params.startDate ? new Date(params.startDate) : undefined,
      endDate: params.endDate ? new Date(params.endDate) : undefined,
      page: params.page || 1,
      limit: params.limit || 10,
    });
    return { success: true, data: feeCharges };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Internal server error" };
  }
}

export async function getFeeChargeByIdAction(feeChargeId: string) {
  try {
    const session = await requireAuth();
    if (!/^[0-9a-fA-F]{24}$/.test(feeChargeId)) {
      return { success: false, error: "Invalid fee charge ID" };
    }
    const application = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { professionalId: true, status: true },
    });
    if (
      !session.user.isAdmin &&
      (application?.status !== "APPROVED" || !application.professionalId)
    ) {
      return { success: false, error: "Must be approved professional" };
    }
    const feeCharge = await getFeeChargeById(feeChargeId);
    if (!feeCharge) {
      return { success: false, error: "Fee charge not found" };
    }
    if (
      !session.user.isAdmin &&
      feeCharge.professionalId !== application?.professionalId
    ) {
      return { success: false, error: "Unauthorized" };
    }
    return { success: true, data: feeCharge };
  } catch (error) {
    console.error(error);
    return { success: false, error: "Internal server error" };
  }
}

export async function getConfirmationAction(params: { appointmentId?: string, checkPending?: boolean, countOnly?: boolean }) {
  try {
    const session = await requireAuth();
    
    if (params.checkPending) {
      const hasPending = await hasPendingConfirmations(session.user.id);
      return { success: true, data: { hasPending } };
    }
    
    if (params.countOnly) {
      const count = await getPendingConfirmationCount(session.user.id);
      return { success: true, data: { count } };
    }
    
    if (params.appointmentId) {
      const appointment = await prisma.appointment.findUnique({
        where: { id: params.appointmentId },
        select: { id: true, status: true },
      });
      if (!appointment) return { success: false, error: "Appointment not found" };
      if (appointment.status !== "completed") return { success: false, error: "Appointment is not completed yet" };
      
      await ensureConfirmationExists(params.appointmentId);
      const confirmation = await getConfirmationByAppointmentId(params.appointmentId);
      if (!confirmation) return { success: false, error: "Failed to retrieve confirmation" };
      
      const isClient = confirmation.clientId === session.user.id;
      const isProfessional = confirmation.professionalUserId === session.user.id;
      if (!isClient && !isProfessional) return { success: false, error: "Unauthorized" };
      
      return { success: true, data: confirmation };
    }
    
    // Get all pending across client and (if approved) professional roles
    const [asClient, proApp] = await Promise.all([
      getPendingConfirmations(session.user.id, "client"),
      prisma.professionalApplication.findFirst({
        where: { userId: session.user.id, status: "APPROVED" },
        select: { id: true },
      }),
    ]);
    const asProfessional = proApp
      ? await getPendingConfirmations(session.user.id, "professional")
      : [];
    return {
      success: true,
      data: {
        asClient,
        asProfessional,
        total: asClient.length + asProfessional.length,
      },
    };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to get confirmations",
    };
  }
}

export async function submitConfirmationAction(appointmentId: string, confirmed: boolean, review?: { rating: number, feedback: string }) {
  try {
    const session = await requireAuth();
    
    const appointment = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, status: true, userId: true, professionalId: true },
    });
    if (!appointment) return { success: false, error: "Appointment not found" };
    if (appointment.status !== "completed") return { success: false, error: "Appointment must be completed first." };
    
    await ensureConfirmationExists(appointmentId);
    const confirmation = await getConfirmationByAppointmentId(appointmentId);
    if (!confirmation) return { success: false, error: "Failed to retrieve confirmation" };
    
    let userRole: "client" | "professional";
    if (confirmation.clientId === session.user.id) userRole = "client";
    else if (confirmation.professionalUserId === session.user.id) userRole = "professional";
    else return { success: false, error: "You are not a participant" };
    
    if (userRole === "professional" && review) return { success: false, error: "Professionals cannot leave reviews" };
    
    const result = await confirmAppointment({ appointmentId, confirmed, reviewData: review }, session.user.id, userRole);
    return { success: true, data: result };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to submit confirmation",
    };
  }
}