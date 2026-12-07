import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/modules/auth/lib/auth";
import { z } from "zod";

const createMerchandiseSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullish(),
  price: z.number().finite().min(0),
  image: z.string().url().nullish(),
  stock: z.number().int().min(0).default(0),
  isActive: z.boolean().optional(),
});

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const isAdminFetch = searchParams.get("admin") === "true";

    if (isAdminFetch && !session.user.isAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let where: Prisma.MerchandiseWhereInput = {};
    if (!isAdminFetch) where = { stock: { gt: 0 } };

    const items = await prisma.merchandise.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(items);
  } catch (error) {
    console.error("GET merchandise error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.isAdmin) {
      return NextResponse.json(
        { error: "Forbidden: Admin only" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = createMerchandiseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid merchandise data", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const item = await prisma.merchandise.create({ data: parsed.data });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error("POST merchandise error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
