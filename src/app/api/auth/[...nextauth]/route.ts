// src\app\api\auth\[...nextauth]\route.ts
import { authOptions } from "@/modules/auth/lib/auth";
import NextAuth from "next-auth";

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
