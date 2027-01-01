import { auth } from "@/server/auth";

/** Only the links sent by email land here. Everything else goes through our forms, which apply limits and record consent. */
const ALLOWED = /^\/api\/auth\/(verify-email|reset-password\/[\w-]+)$/;
export async function GET(req: Request) {
  return ALLOWED.test(new URL(req.url).pathname) ? auth().handler(req) : new Response(null, { status: 404 });
}
