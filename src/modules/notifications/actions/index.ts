"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";
import { Prisma } from "@prisma/client";

export async function getUnreadNotificationCount() {
  try {
    const session = await requireAuth();
    const count = await prisma.notification.count({
      where: {
        userId: session.user.id,
        unread: true,
      },
    });
    return { success: true, count };
  } catch (error) {
    console.error("Error fetching unread count:", error);
    return { success: false, error: "Failed to fetch unread count" };
  }
}

export async function getNotifications(typeFilter?: string | null, unreadOnly?: boolean) {
  try {
    const session = await requireAuth();
    
    let where: Prisma.NotificationWhereInput = { userId: session.user.id };
    
    if (typeFilter) {
      where.type = typeFilter;
    }
    
    if (unreadOnly) {
      where.unread = true;
    }

    const notifications = await prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50, // Limit to recent 50
    });
    
    const unreadCount = await prisma.notification.count({
      where: { userId: session.user.id, unread: true }
    });

    return { success: true, notifications: notifications.map(n => ({ ...n, timestamp: n.createdAt.toISOString(), unreadBool: n.unread, unread: n.unread ? "true" : "false", createdAt: n.createdAt.toISOString() })), unreadCount };
  } catch (error) {
    console.error("Error fetching notifications:", error);
    return { success: false, error: "Failed to fetch notifications" };
  }
}

export async function markNotificationsAsRead() {
  try {
    const session = await requireAuth();
    const count = await prisma.notification.updateMany({
      where: { userId: session.user.id, unread: true },
      data: { unread: false },
    });
    return { success: true, count: count.count };
  } catch (error) {
    console.error("Error marking notifications as read:", error);
    return { success: false, error: "Failed to mark notifications" };
  }
}

export async function markNotificationAsRead(id: string) {
  try {
    const session = await requireAuth();
    const notification = await prisma.notification.findUnique({ where: { id } });
    
    if (!notification || notification.userId !== session.user.id) {
      return { success: false, error: "Unauthorized" };
    }
    
    await prisma.notification.update({
      where: { id },
      data: { unread: false },
    });
    return { success: true };
  } catch (error) {
    console.error("Error marking notification:", error);
    return { success: false, error: "Failed to mark notification" };
  }
}