/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from "next/server";
import stripe from "@/lib/stripe";
import prisma from "@/lib/prisma";
import { headers } from "next/headers";
import { confirmPaymentMethodAdded } from "@/modules/payments/services/payment-method.service";
import { resend, EMAIL_FROM } from "@/lib/resend";
import { escapeHtml } from "@/lib/sanitize";
import { getNextRetryDate } from "@/modules/payments/services/helpers";

export async function POST(req: NextRequest) {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
        console.error("STRIPE_WEBHOOK_SECRET is not configured");
        return NextResponse.json({ error: "Webhook misconfigured" }, { status: 500 });
    }

    const body = await req.text();
    const headersList = await headers();
    const signature = headersList.get("stripe-signature");

    if (!signature) {
        return NextResponse.json({ error: "Missing signature" }, { status: 400 });
    }

    let event;

    try {
        event = stripe.webhooks.constructEvent(
            body,
            signature,
            webhookSecret
        );
    } catch (err: any) {
        console.error(`Webhook signature verification failed: ${err.message}`);
        return NextResponse.json({ error: err.message }, { status: 400 });
    }

    try {
        switch (event.type) {
            case "payment_intent.succeeded": {
                const paymentIntent = event.data.object as any;
                const { type, applicationId, professionalId, feeChargeId } =
                    paymentIntent.metadata || {};

                if (type === "verified_badge" && applicationId) {
                    await prisma.$transaction(async (tx) => {
                        await tx.professionalApplication.update({
                            where: { id: applicationId },
                            data: { isBadgePaid: true },
                        });

                        if (professionalId) {
                            await tx.professional.update({
                                where: { id: professionalId },
                                data: { isVerified: true },
                            });
                        }
                    });
                    console.log(`Badge payment succeeded for app: ${applicationId}`);
                } else if (type === "fee_collection" && feeChargeId) {
                    const feeCharge = await prisma.feeCharge.findUnique({
                        where: { id: feeChargeId },
                        select: {
                            id: true,
                            status: true,
                            professionalId: true,
                            cycleId: true,
                            amountToCharge: true,
                        },
                    });

                    if (feeCharge && feeCharge.status !== "completed") {
                        const now = new Date();
                        const chargeId =
                            typeof paymentIntent.latest_charge === "string"
                                ? paymentIntent.latest_charge
                                : paymentIntent.latest_charge?.id;

                        await prisma.$transaction([
                            prisma.earning.updateMany({
                                where: {
                                    professionalId: feeCharge.professionalId,
                                    cycleId: feeCharge.cycleId,
                                    status: "confirmed",
                                },
                                data: { status: "charged", feeChargeId },
                            }),
                            prisma.feeCharge.update({
                                where: { id: feeChargeId },
                                data: {
                                    status: "completed",
                                    stripePaymentIntentId: paymentIntent.id,
                                    stripeChargeId: chargeId,
                                    chargedAt: now,
                                    chargedAmount: feeCharge.amountToCharge,
                                    lastAttemptAt: now,
                                },
                            }),
                            prisma.professional.update({
                                where: { id: feeCharge.professionalId },
                                data: {
                                    paymentBlockedAt: null,
                                    paymentBlockReason: null,
                                },
                            }),
                        ]);
                    }
                    console.log(`Fee collection succeeded for intent: ${paymentIntent.id}`);
                }
                break;
            }

            case "payment_intent.payment_failed": {
                const paymentIntent = event.data.object as any;
                const { type, feeChargeId } = paymentIntent.metadata || {};

                if (type === "fee_collection" && feeChargeId) {
                    const feeCharge = await prisma.feeCharge.findUnique({
                        where: { id: feeChargeId },
                        select: { status: true },
                    });

                    if (feeCharge && feeCharge.status === "processing") {
                        await prisma.feeCharge.update({
                            where: { id: feeChargeId },
                            data: {
                                status: "failed",
                                attemptCount: { increment: 1 },
                                lastAttemptAt: new Date(),
                                nextRetryAt: getNextRetryDate(),
                                failureCode:
                                    paymentIntent.last_payment_error?.code || "charge_failed",
                                failureMessage:
                                    paymentIntent.last_payment_error?.message ||
                                    "Payment processing failed",
                            },
                        });
                    }
                }
                break;
            }

            case "setup_intent.succeeded": {
                const setupIntent = event.data.object as any;
                const { professionalId } = setupIntent.metadata || {};

                if (professionalId && setupIntent.payment_method) {
                    await confirmPaymentMethodAdded(
                        professionalId,
                        setupIntent.payment_method as string
                    );
                    console.log(`Payment method setup succeeded for pro: ${professionalId}`);
                }
                break;
            }

            case "checkout.session.completed": {
                const checkoutSession = event.data.object as any;
                const { type, orderId } = checkoutSession.metadata || {};

                if (type === "merchandise_order" && orderId) {
                    const claimed = await prisma.order.updateMany({
                        where: { id: orderId, status: "pending_payment" },
                        data: {
                            status: "processing",
                            stripeId: checkoutSession.id,
                        },
                    });

                    if (claimed.count === 0) {
                        return NextResponse.json({ received: true });
                    }

                    const order = await prisma.order.findUnique({
                        where: { id: orderId },
                        include: {
                            user: { select: { email: true } },
                            items: { include: { merchandise: true } },
                        },
                    });

                    if (order) {
                        for (const item of order.items) {
                            await prisma.merchandise.update({
                                where: { id: item.merchandiseId },
                                data: { stock: { decrement: item.quantity } },
                            });
                        }

                        const recipientEmail =
                            checkoutSession.customer_details?.email ||
                            checkoutSession.customer_email ||
                            order.user?.email;

                        if (recipientEmail) {
                            const itemsHtml = order.items
                                .map(
                                    (i) =>
                                        `${escapeHtml(i.merchandise.name)} x${i.quantity}`
                                )
                                .join("<br>");

                            await resend.emails.send({
                                from: `Hug Harmony <${EMAIL_FROM}>`,
                                to: recipientEmail,
                                subject: `Order #${order.id.slice(-6)} Confirmation`,
                                html: `<p>Thank you! Total: $${order.totalAmount.toFixed(2)}.<br>Items:<br>${itemsHtml}</p>`,
                            });
                        }
                    }
                }
                break;
            }

            default:
                console.log(`Unhandled event type ${event.type}`);
        }

        return NextResponse.json({ received: true });
    } catch (error: any) {
        console.error(`Webhook handler failed: ${error.message}`);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
