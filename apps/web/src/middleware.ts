import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@breedhub/shared";

const PUBLIC_PATHS = [
  "/login",
  "/signup",
  "/join",
  "/reset-password",
  "/auth",
  "/terms",
  "/privacy",
  "/marketplace-rules",
  "/breeder-rules",
  "/responsible-breeding",
  "/animal-welfare",
  "/refunds",
  "/community-guidelines",
  "/prohibited-content",
  "/breeds",
  "/listings",
  "/dogs",
  "/users",
  "/posts",
];

const PUBLIC_API = ["/api/stripe/webhook", "/api/referral/resolve", "/api/uploads/policy"];

export async function middleware(request: NextRequest) {
  // ── Canonical host ────────────────────────────────────────────────────────
  // Both `breedhub.cc` and `www.breedhub.cc` are bound to this Worker. The
  // Supabase session cookie is host-scoped, so serving the app on both hosts
  // would leave a user signed in on one and signed out on the other, and every
  // shareable URL would have two valid spellings. Collapse `www` to the apex
  // before any auth work, preserving method, path and query.
  //
  // The workers.dev fallback origin is deliberately NOT redirected: already
  // installed builds call the API on that host, and a cross-origin redirect
  // would drop their Authorization header.
  const host = request.headers.get("host") || "";
  if (host.startsWith("www.")) {
    const url = request.nextUrl.clone();
    url.host = host.slice(4);
    return NextResponse.redirect(url, 308);
  }

  const { pathname } = request.nextUrl;

  const isPublicApi = pathname.startsWith("/api") && PUBLIC_API.some((p) => pathname.startsWith(p));
  const isProtectedApp = pathname.startsWith("/app");
  const isProtectedApi = pathname.startsWith("/api") && !isPublicApi;
  const isProtected = isProtectedApp || isProtectedApi;

  if (!isProtected) {
    return NextResponse.next({ request });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  // ── Bearer tokens ─────────────────────────────────────────────────────────
  // The website authenticates with a session cookie, but every mobile client
  // authenticates with `Authorization: Bearer <access_token>` and has no cookie
  // at all. Validating cookies alone therefore rejected every API call from all
  // four apps with a bare 401 before the handler ran — account initialisation,
  // invitation claiming, messaging, checkout and Stripe Connect onboarding were
  // all unreachable from mobile.
  //
  // The token is verified against Supabase's own user endpoint here, and the
  // route handler independently re-verifies it via `authenticateRequest`, so
  // this is a gate rather than the authorization decision.
  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    const token = authorization.slice(7).trim();
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
      const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        return NextResponse.next({ request });
      }
    } catch {
      // fall through to the 401 below
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options as never);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isProtectedApp) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return response;
}

export const config = {
  matcher: [
    "/app/:path*",
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/|apple-touch-icon.png|robots.txt|sitemap.xml|favicon.svg|.*\\.svg$|.*\\.png$).*)",
  ],
};