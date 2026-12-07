// src/app/api/payments/earnings/[id]/route.ts

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/modules/auth/lib/auth";
import { getEarningById } from "@/modules/payments/services";
import prisma from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const earning = await getEarningById(id);

    if (!earning) {
      return NextResponse.json({ error: "Earning not found" }, { status: 404 });
    }

    // Verify user has access to this earning
    const application = await prisma.professionalApplication.findUnique({
      where: { userId: session.user.id },
      select: { professionalId: true },
    });

    const isOwner = application?.professionalId === earning.professionalId;
    const isAdmin = session.user.isAdmin;

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: "You don't have permission to view this earning" },
        { status: 403 }
      );
    }

    return NextResponse.json(earning);
  } catch (error) {
    console.error("GET earning by ID error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
