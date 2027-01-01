import createMiddleware from "next-intl/middleware";
import { type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);
const dev = process.env.NODE_ENV === "development";

/** Chooses the language and sets a content security policy with a fresh nonce per request. Access control lives in the services, not here. */
export default function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  // The video page is the only one that may talk to the video service.
  const server = /^\/(?:fr\/)?bookings\/[\w-]+\/room$/.test(req.nextUrl.pathname) ? /^ws(s?:\/\/[^/]+)/.exec(process.env.LIVEKIT_URL ?? "")?.[1] : undefined;
  const video = server ? ` ws${server} http${server}` : "";
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:", "font-src 'self'", `connect-src 'self'${dev ? " ws:" : ""}${video}`, "media-src 'self' blob:", "object-src 'none'", "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com https://checkout.paystack.com", "frame-ancestors 'none'",
  ].join("; ");
  req.headers.set("x-nonce", nonce);
  req.headers.set("content-security-policy", csp);
  // A link into the other dashboard also brings the matching menu. Permissions are checked elsewhere.
  const view = /^\/(?:fr\/)?(seeker|mentor)(?:\/|$)/.exec(req.nextUrl.pathname)?.[1];
  req.headers.delete("x-space-view");
  if (view) req.headers.set("x-space-view", view);
  const res = intl(req);
  const prefetch = req.headers.has("next-router-prefetch") || req.headers.get("purpose") === "prefetch";
  if (view && !prefetch) res.cookies.set("space_view", view, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 31_536_000 });
  res.headers.set("content-security-policy", csp);
  return res;
}
export const config = { matcher: ["/((?!api|_next|brand|.*\\..*).*)"] };
