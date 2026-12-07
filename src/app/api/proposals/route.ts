import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import prisma from "@/lib/prisma";
import { authOptions } from "@/modules/auth/lib/auth";
import { createProposal } from "@/modules/messaging/actions/proposals";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const role = searchParams.get("role") || "user";
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const status = searchParams.get("status");
  const userId = session.user.id;

  try {
    const professionalApp = await prisma.professionalApplication.findUnique({
      where: { userId },
      select: { status: true, professionalId: true },
    });

    const isProfessional =
      professionalApp?.status === "APPROVED" &&
      Boolean(professionalApp?.professionalId);

    if (role === "professional" && !isProfessional) {
      return NextResponse.json(
        { error: "Forbidden: Not a professional" },
        { status: 403 }
      );
    }

    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const whereClause: Record<string, unknown> =
      role === "professional"
        ? { professionalId: professionalApp!.professionalId! }
        : { userId };

    if (Object.keys(dateFilter).length > 0) {
      whereClause.startTime = { ...dateFilter, not: null };
    }

    if (status) {
      whereClause.status = status;
    }

    const proposals = await prisma.proposal.findMany({
      where: whereClause,
      include: {
        user: {
          select: { firstName: true, lastName: true, profileImage: true },
        },
        professional: {
          select: { name: true, rate: true, image: true },
        },
        conversation: {
          select: { id: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      proposals: proposals.map((p) => ({
        id: p.id,
        userId: p.userId,
        professionalId: p.professionalId,
        conversationId: p.conversationId,
        startTime: p.startTime,
        endTime: p.endTime,
        venue: p.venue,
        status: p.status,
        initiator: p.initiator,
        createdAt: p.createdAt,
        user: {
          name:
            `${p.user.firstName || ""} ${p.user.lastName || ""}`.trim() ||
            "User",
          profileImage: p.user.profileImage,
        },
        professional: {
          name: p.professional.name,
          rate: p.professional.rate || 0,
          image: p.professional.image,
        },
      })),
      isProfessional,
    });
  } catch (error) {
    console.error("Error fetching proposals:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const result = await createProposal(body);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Failed to create proposal" },
        { status: 400 }
      );
    }

    return NextResponse.json({ proposal: result.proposal }, { status: 201 });
  } catch (error) {
    console.error("Error creating proposal:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
