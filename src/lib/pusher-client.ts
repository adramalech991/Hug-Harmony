import PusherClient from "pusher-js";

const key = process.env.NEXT_PUBLIC_PUSHER_KEY || "";
const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER || "us2";

declare global {
  interface Window {
    pusherClient?: PusherClient;
  }
}

export const getPusherClient = (): PusherClient | null => {
  if (typeof window === "undefined") {
    return null;
  }

  if (!window.pusherClient) {
    window.pusherClient = new PusherClient(key, {
      cluster,
      authEndpoint: "/api/pusher/auth",
    });
  }

  return window.pusherClient;
};
