import createMiddleware from "next-intl/middleware";
import { type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);
const dev = process.env.NODE_ENV === "development";

/** Chooses the language and sets a content security policy with a fresh nonce per request. Access control lives in the services, not here. */
export default function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:", "font-src 'self'", `connect-src 'self'${dev ? " ws:" : ""}`, "object-src 'none'", "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com https://checkout.paystack.com", "frame-ancestors 'none'",
  ].join("; ");
  req.headers.set("x-nonce", nonce);
  req.headers.set("content-security-policy", csp);
  const res = intl(req);
  res.headers.set("content-security-policy", csp);
  return res;
}
export const config = { matcher: ["/((?!api|_next|brand|.*\\..*).*)"] };
