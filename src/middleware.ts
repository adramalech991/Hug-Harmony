import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

const PUBLIC_ROUTES = [
  "/login",
  "/register",
  "/",
  "/reset-password",
  "/verify-email",
  "/resend-verification",
  "/verification-pending",
  "/auth/error",
  "/admin",
  "/terms",
  "/privacy",
];

const PUBLIC_API_ROUTES = [
  "/api/users/check-username",
  "/api/auth/register",
  "/api/auth/verify-email",
  "/api/auth/resend-verification",
  "/api/auth/reset-password",
  "/api/cron/",
  "/api/webhooks/stripe",
  "/api/upload",
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const rawToken = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  const token = rawToken && !rawToken.revoked ? rawToken : null;

  // 1. Check if route is public
  const isPublicApi = PUBLIC_API_ROUTES.some((r) => pathname.startsWith(r));
  const isPublicPage = PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));

  // Allow next-auth core API routes natively
  if (pathname.startsWith("/api/auth/")) {
    return NextResponse.next();
  }

  // 2. Redirect authenticated users away from auth pages
  if (token && (pathname === "/login" || pathname === "/register" || pathname === "/")) {
    const dest = token.isAdmin || token.isModerator ? "/admin/dashboard" : "/dashboard";
    return NextResponse.redirect(new URL(dest, req.url));
  }

  // 3. Admin API routes protection
  if (pathname.startsWith("/api/admin/")) {
    if (!token) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }
    if (!token.isAdmin && !token.isModerator) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }
  }

  // 4. Admin pages protection
  if (pathname.startsWith("/admin") && pathname !== "/admin") {
    if (!token) {
      return NextResponse.redirect(new URL("/admin", req.url));
    }
    if (!token.isAdmin && !token.isModerator) {
      return NextResponse.redirect(new URL("/admin", req.url));
    }
  }

  // 5. Require authentication for everything else
  if (!isPublicApi && !isPublicPage && !token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }
    const signInUrl = new URL("/login", req.url);
    signInUrl.searchParams.set("callbackUrl", req.url);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|hh-icon.png|service-worker.js|custom-sw.js|sw.js|workbox-.*\\.js).*)",
  ],
};
