import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import prisma from "@/lib/prisma";
import { authOptions } from "@/modules/auth/lib/auth";
import stripe from "@/lib/stripe";
import { z } from "zod";
import { toCents, fromCents } from "@/modules/payments/utils/money";

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid merchandise ID"),
        quantity: z.number().int().min(1).max(99),
      })
    )
    .min(1, "Cart cannot be empty"),
  email: z.string().email().optional(),
  address: z.string().trim().min(3, "Shipping address is required").max(500),
});

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid checkout data", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { items, email, address } = parsed.data;

    // Aggregate quantities by merchandise ID in case duplicate IDs are sent
    const quantityById = new Map<string, number>();
    for (const item of items) {
      quantityById.set(item.id, (quantityById.get(item.id) || 0) + item.quantity);
    }

    const merchIds = Array.from(quantityById.keys());
    const merchRecords = await prisma.merchandise.findMany({
      where: { id: { in: merchIds }, isActive: true },
    });

    const merchMap = new Map(merchRecords.map((m) => [m.id, m]));

    let totalCents = 0;
    const orderItemsData: Array<{
      merchandiseId: string;
      quantity: number;
      price: number;
    }> = [];
    const lineItems: Array<{
      price_data: {
        currency: string;
        product_data: { name: string };
        unit_amount: number;
      };
      quantity: number;
    }> = [];

    for (const [merchId, quantity] of quantityById.entries()) {
      const merch = merchMap.get(merchId);
      if (!merch) {
        return NextResponse.json(
          { error: "One or more products are no longer available" },
          { status: 400 }
        );
      }
      if (merch.stock < quantity) {
        return NextResponse.json(
          { error: `Insufficient stock for ${merch.name}` },
          { status: 400 }
        );
      }

      const unitAmountCents = toCents(merch.price);
      totalCents += unitAmountCents * quantity;
      orderItemsData.push({
        merchandiseId: merch.id,
        quantity,
        price: merch.price,
      });
      lineItems.push({
        price_data: {
          currency: "usd",
          product_data: { name: merch.name },
          unit_amount: unitAmountCents,
        },
        quantity,
      });
    }

    const totalAmount = fromCents(totalCents);

    const order = await prisma.order.create({
      data: {
        userId: session.user.id,
        totalAmount,
        status: "pending_payment",
        items: {
          create: orderItemsData,
        },
      },
    });

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXTAUTH_URL ||
      "http://localhost:3000";

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: email || session.user.email,
      line_items: lineItems,
      metadata: {
        type: "merchandise_order",
        orderId: order.id,
        shippingAddress: address,
      },
      success_url: `${appUrl}/dashboard/orders?checkout=success&orderId=${order.id}`,
      cancel_url: `${appUrl}/dashboard/merchandise/checkout?cancelled=true`,
    });

    await prisma.order.update({
      where: { id: order.id },
      data: { stripeId: checkoutSession.id },
    });

    return NextResponse.json(
      { orderId: order.id, checkoutUrl: checkoutSession.url },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST checkout error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
