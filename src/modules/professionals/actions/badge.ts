"use server";

import prisma from "@/lib/prisma";
import stripe from "@/lib/stripe";
import { requireAuth } from "@/modules/auth/lib/session";

export async function createBadgePaymentIntent() {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const application = await prisma.professionalApplication.findUnique({
      where: { userId },
      select: {
        id: true,
        status: true,
        professionalId: true,
        isBadgePaid: true,
        user: { select: { email: true, name: true } },
      },
    });

    if (!application) {
      return { success: false, error: "No application found" };
    }

    if (application.isBadgePaid) {
      return { success: false, error: "Badge already purchased" };
    }

    const priceSetting = await prisma.companySettings.findUnique({
      where: { key: "verifiedBadgePrice" },
    });
    const priceValue = priceSetting ? parseFloat(String(priceSetting.value)) : 29.0;

    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(priceValue * 100),
      currency: "usd",
      metadata: {
        professionalId: application.professionalId || "",
        applicationId: application.id,
        type: "verified_badge",
      },
      receipt_email: application.user.email || undefined,
    });

    return { success: true, clientSecret: paymentIntent.client_secret };
  } catch (error: any) {
    console.error("Badge payment error:", error);
    return { success: false, error: error.message || "Internal server error" };
  }
}