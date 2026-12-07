import PusherServer from "pusher";

const appId = process.env.PUSHER_APP_ID!;
const key = process.env.NEXT_PUBLIC_PUSHER_KEY!;
const secret = process.env.PUSHER_SECRET!;
const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER!;

export const pusherServer = new PusherServer({
  appId: appId || "app-id",
  key: key || "key",
  secret: secret || "secret",
  cluster: cluster || "us2",
  useTLS: true,
});
