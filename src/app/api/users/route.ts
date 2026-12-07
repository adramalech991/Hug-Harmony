// src\app\api\users\route.ts
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/modules/auth/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isPrivileged = Boolean(session.user.isAdmin || session.user.isModerator);
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (id) {
      if (!/^[0-9a-fA-F]{24}$/.test(id)) {
        return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
      }
      const user = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          name: true,
          phoneNumber: true,
          profileImage: true,
          location: true,
          biography: true,
          status: true,
          createdAt: true,
          professionalApplication: {
            select: {
              status: true,
              professionalId: true,
            },
          },
        },
      });
      if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      const canSeePii = isPrivileged || id === session.user.id;
      return NextResponse.json({
        id: user.id,
        ...(canSeePii ? { email: user.email, phoneNumber: user.phoneNumber || "" } : {}),
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        name:
          user.name ||
          (user.firstName && user.lastName
            ? `${user.firstName} ${user.lastName}`
            : "Unknown User"),
        profileImage: user.profileImage || "",
        location: user.location || "",
        biography: user.biography || "",
        status: user.status,
        createdAt: user.createdAt,
        professionalApplication: {
          status: user.professionalApplication?.status || null,
          professionalId: user.professionalApplication?.professionalId || null,
        },
      });
    }

    const users = await prisma.user.findMany({
      where: {
        id: { not: session.user.id },
        ...(isPrivileged ? {} : { status: "active" }),
      },
      select: {
        id: true,
        email: isPrivileged,
        firstName: true,
        lastName: true,
        name: true,
        phoneNumber: isPrivileged,
        profileImage: true,
        location: true,
        biography: true,
        status: true,
        createdAt: true,
        professionalApplication: {
          select: {
            status: true,
            professionalId: true,
          },
        },
      },
      take: isPrivileged ? 500 : 200,
    });

    if (!users || users.length === 0) {
      return NextResponse.json({ error: "No users found" }, { status: 404 });
    }

    return NextResponse.json(
      users.map((user) => ({
        id: user.id,
        ...(isPrivileged ? { email: user.email, phoneNumber: user.phoneNumber || "" } : {}),
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        name:
          user.name ||
          (user.firstName && user.lastName
            ? `${user.firstName} ${user.lastName}`
            : "Unknown User"),
        profileImage: user.profileImage || "",
        location: user.location || "",
        biography: user.biography || "",
        status: user.status,
        createdAt: user.createdAt,
        professionalApplication: {
          status: user.professionalApplication?.status || null,
          professionalId: user.professionalApplication?.professionalId || null,
        },
      }))
    );
  } catch (error) {
    console.error("GET Error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const {
      firstName,
      lastName,
      name,
      phoneNumber,
      profileImage,
      location,
      biography,
    } = await req.json();

    if (
      !firstName ||
      !lastName ||
      !phoneNumber ||
      typeof firstName !== "string" ||
      typeof lastName !== "string" ||
      typeof phoneNumber !== "string"
    ) {
      return NextResponse.json(
        {
          error:
            "Required fields (firstName, lastName, phoneNumber) are missing or invalid",
        },
        { status: 400 }
      );
    }

    const user = await prisma.user.update({
      where: { id: session.user.id },
      data: {
        firstName,
        lastName,
        name,
        phoneNumber,
        profileImage,
        location,
        biography,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        name: true,
        phoneNumber: true,
        profileImage: true,
        location: true,
        biography: true,
        status: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      id: user.id,
      email: user.email,
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      name:
        user.name ||
        (user.firstName && user.lastName
          ? `${user.firstName} ${user.lastName}`
          : "Unknown User"),
      phoneNumber: user.phoneNumber || "",
      profileImage: user.profileImage || "",
      location: user.location || "",
      biography: user.biography || "",
      status: user.status,
      createdAt: user.createdAt,
    });
  } catch (error) {
    console.error("PUT Error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
