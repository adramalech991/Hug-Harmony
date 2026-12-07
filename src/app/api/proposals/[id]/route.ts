import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/modules/auth/lib/auth";
import { updateProposalStatus } from "@/modules/messaging/actions/proposals";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = (await request.json()) as { status?: "accepted" | "rejected" };
    if (!body?.status || !["accepted", "rejected"].includes(body.status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const result = await updateProposalStatus(id, body.status);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Failed to update proposal" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      proposal: result.proposal,
      appointmentId: result.appointmentId ?? null,
    });
  } catch (error) {
    console.error("Error updating proposal:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
