/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { useSession } from "next-auth/react";
import { getPusherClient } from "@/lib/pusher-client";
import type PusherClient from "pusher-js";
import type { Channel, PresenceChannel } from "pusher-js";
import { WSMessage, VideoCallSignal, Notification } from "@/modules/messaging/types/websocket";
import type { ChatMessage } from "@/modules/messaging/types/chat";

interface UseWebSocketOptions {
  conversationId?: string;
  onMessage?: (data: WSMessage) => void;
  onNewMessage?: (message: ChatMessage) => void;
  onEditMessage?: (messageId: string, updatedText: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  onTyping?: (userId: string) => void;
  onNotification?: (notification: Notification) => void;
  onVideoCallSignal?: (signal: VideoCallSignal) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onError?: (error: any) => void;
  onOnlineStatusChange?: (userId: string, isOnline: boolean) => void;
  enabled?: boolean;
}

interface UseWebSocketReturn {
  isConnected: boolean;
  connectionError: string | null;
  send: (data: object) => void; // Deprecated, kept for compat
  sendTyping: () => void;
  joinConversation: (conversationId: string) => void; // Deprecated
  sendNotification: (
    targetUserId: string,
    type: Notification["type"],
    content: string,
    relatedId?: string
  ) => void; // Unused mostly
  sendHeartbeat: () => void; // Unused
  reconnect: () => void;
  // Video call methods
  sendVideoInvite: (
    targetUserId: string,
    sessionId: string,
    senderName: string,
    appointmentId?: string
  ) => void;
  sendVideoAccept: (
    targetUserId: string,
    sessionId: string,
    senderName: string
  ) => void;
  sendVideoDecline: (
    targetUserId: string,
    sessionId: string,
    senderName: string
  ) => void;
  sendVideoEnd: (targetUserId: string, sessionId: string) => void;
  sendVideoJoin: (
    targetUserId: string,
    sessionId: string,
    senderName: string
  ) => void;
}

const channelRefCounts = new Map<string, number>();

function retainChannel(pusher: PusherClient, channelName: string): Channel {
  const current = channelRefCounts.get(channelName) || 0;
  channelRefCounts.set(channelName, current + 1);
  return pusher.channel(channelName) ?? pusher.subscribe(channelName);
}

function releaseChannel(pusher: PusherClient, channelName: string): void {
  const next = (channelRefCounts.get(channelName) || 1) - 1;
  if (next <= 0) {
    channelRefCounts.delete(channelName);
    pusher.unsubscribe(channelName);
  } else {
    channelRefCounts.set(channelName, next);
  }
}

export function useWebSocket(
  options: UseWebSocketOptions = {}
): UseWebSocketReturn {
  const { data: session, status } = useSession();

  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const conversationChannelRef = useRef<PresenceChannel | null>(null);
  const userChannelRef = useRef<Channel | null>(null);
  const lastTypingSentRef = useRef(0);

  const {
    conversationId,
    onMessage,
    onNewMessage,
    onEditMessage,
    onDeleteMessage,
    onTyping,
    onNotification,
    onVideoCallSignal,
    onConnect,
    onDisconnect,
    onError,
    onOnlineStatusChange,
    enabled = true,
  } = options;

  const callbacksRef = useRef({
    onMessage,
    onNewMessage,
    onEditMessage,
    onDeleteMessage,
    onTyping,
    onNotification,
    onVideoCallSignal,
    onConnect,
    onDisconnect,
    onError,
    onOnlineStatusChange,
  });

  callbacksRef.current = {
    onMessage,
    onNewMessage,
    onEditMessage,
    onDeleteMessage,
    onTyping,
    onNotification,
    onVideoCallSignal,
    onConnect,
    onDisconnect,
    onError,
    onOnlineStatusChange,
  };

  useEffect(() => {
    if (status !== "authenticated" || !enabled || !session?.user?.id) return;

    const pusher = getPusherClient();
    if (!pusher) return;

    const handleConnected = () => {
      setIsConnected(true);
      setConnectionError(null);
      callbacksRef.current.onConnect?.();
    };

    const handleDisconnected = () => {
      setIsConnected(false);
      callbacksRef.current.onDisconnect?.();
    };

    const handleError = (err: any) => {
      setConnectionError(err?.message || "Pusher error");
      callbacksRef.current.onError?.(err);
    };

    if (pusher.connection.state === "connected") {
      setIsConnected(true);
    }

    pusher.connection.bind("connected", handleConnected);
    pusher.connection.bind("disconnected", handleDisconnected);
    pusher.connection.bind("error", handleError);

    const privateChannelName = `private-user-${session.user.id}`;
    const userChannel = retainChannel(pusher, privateChannelName);
    userChannelRef.current = userChannel;

    const handleNotification = (data: { type: string; notification: Notification }) => {
      callbacksRef.current.onNotification?.(data.notification);
    };

    const handleVideoSignal = (data: { videoSignal: VideoCallSignal }) => {
      callbacksRef.current.onVideoCallSignal?.(data.videoSignal);
    };

    userChannel.bind("notification", handleNotification);
    userChannel.bind("videoCallSignal", handleVideoSignal);

    let convChannelName: string | null = null;
    let convChannel: PresenceChannel | null = null;
    let handleNewMessage: ((data: { type: string; message: ChatMessage }) => void) | null = null;
    let handleEditMessage: ((data: { messageId: string; updatedText: string }) => void) | null = null;
    let handleDeleteMessage: ((data: { messageId: string }) => void) | null = null;
    let handleTyping: ((data: { userId: string }) => void) | null = null;
    let handleMemberAdded: ((member: any) => void) | null = null;
    let handleMemberRemoved: ((member: any) => void) | null = null;

    if (conversationId) {
      convChannelName = `presence-conversation-${conversationId}`;
      convChannel = retainChannel(pusher, convChannelName) as PresenceChannel;
      conversationChannelRef.current = convChannel;

      handleNewMessage = (data: { type: string; message: ChatMessage }) => {
        callbacksRef.current.onMessage?.({ type: "newMessage", message: data.message } as WSMessage);
        callbacksRef.current.onNewMessage?.(data.message);
      };
      handleEditMessage = (data: { messageId: string; updatedText: string }) => {
        callbacksRef.current.onEditMessage?.(data.messageId, data.updatedText);
      };
      handleDeleteMessage = (data: { messageId: string }) => {
        callbacksRef.current.onDeleteMessage?.(data.messageId);
      };
      handleTyping = (data: { userId: string }) => {
        callbacksRef.current.onTyping?.(data.userId);
      };
      handleMemberAdded = (member: any) => {
        callbacksRef.current.onOnlineStatusChange?.(member.id, true);
      };
      handleMemberRemoved = (member: any) => {
        callbacksRef.current.onOnlineStatusChange?.(member.id, false);
      };

      convChannel.bind("newMessage", handleNewMessage);
      convChannel.bind("editMessage", handleEditMessage);
      convChannel.bind("deleteMessage", handleDeleteMessage);
      convChannel.bind("client-typing", handleTyping);
      convChannel.bind("pusher:member_added", handleMemberAdded);
      convChannel.bind("pusher:member_removed", handleMemberRemoved);
    }

    return () => {
      pusher.connection.unbind("connected", handleConnected);
      pusher.connection.unbind("disconnected", handleDisconnected);
      pusher.connection.unbind("error", handleError);

      userChannel.unbind("notification", handleNotification);
      userChannel.unbind("videoCallSignal", handleVideoSignal);
      releaseChannel(pusher, privateChannelName);
      userChannelRef.current = null;

      if (convChannel && convChannelName) {
        if (handleNewMessage) convChannel.unbind("newMessage", handleNewMessage);
        if (handleEditMessage) convChannel.unbind("editMessage", handleEditMessage);
        if (handleDeleteMessage) convChannel.unbind("deleteMessage", handleDeleteMessage);
        if (handleTyping) convChannel.unbind("client-typing", handleTyping);
        if (handleMemberAdded) convChannel.unbind("pusher:member_added", handleMemberAdded);
        if (handleMemberRemoved) convChannel.unbind("pusher:member_removed", handleMemberRemoved);
        releaseChannel(pusher, convChannelName);
        conversationChannelRef.current = null;
      }
    };
  }, [status, enabled, session?.user?.id, conversationId]);

  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSentRef.current < 2000) return;

    if (conversationChannelRef.current) {
      try {
        conversationChannelRef.current.trigger("client-typing", {
          userId: session?.user?.id,
        });
        lastTypingSentRef.current = now;
      } catch {
        // Client events may throw if not authorized yet
      }
    }
  }, [session?.user?.id]);

  // Video call signaling over API (which uses Pusher backend)
  const sendVideoSignal = useCallback(async (targetUserId: string, action: string, data: any) => {
    try {
      await fetch("/api/video/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId,
          action,
          ...data,
        }),
      });
    } catch (e) {
      console.error("Failed to send video signal", e);
    }
  }, []);

  const sendVideoInvite = useCallback((targetUserId: string, sessionId: string, senderName: string, appointmentId?: string) => {
    sendVideoSignal(targetUserId, "video_invite", { sessionId, senderName, appointmentId });
  }, [sendVideoSignal]);

  const sendVideoAccept = useCallback((targetUserId: string, sessionId: string, senderName: string) => {
    sendVideoSignal(targetUserId, "video_accept", { sessionId, senderName });
  }, [sendVideoSignal]);

  const sendVideoDecline = useCallback((targetUserId: string, sessionId: string, senderName: string) => {
    sendVideoSignal(targetUserId, "video_decline", { sessionId, senderName });
  }, [sendVideoSignal]);

  const sendVideoEnd = useCallback((targetUserId: string, sessionId: string) => {
    sendVideoSignal(targetUserId, "video_end", { sessionId });
  }, [sendVideoSignal]);

  const sendVideoJoin = useCallback((targetUserId: string, sessionId: string, senderName: string) => {
    sendVideoSignal(targetUserId, "video_join", { sessionId, senderName });
  }, [sendVideoSignal]);

  // Deprecated/Unused legacy methods
  const send = useCallback(() => {}, []);
  const joinConversation = useCallback(() => {}, []);
  const sendNotification = useCallback(() => {}, []);
  const sendHeartbeat = useCallback(() => {}, []);
  const reconnect = useCallback(() => {}, []);

  return {
    isConnected,
    connectionError,
    send,
    sendTyping,
    joinConversation,
    sendNotification,
    sendHeartbeat,
    reconnect,
    sendVideoInvite,
    sendVideoAccept,
    sendVideoDecline,
    sendVideoEnd,
    sendVideoJoin,
  };
}
