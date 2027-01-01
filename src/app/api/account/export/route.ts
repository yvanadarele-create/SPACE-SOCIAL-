import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { exportData } from "@/server/services/privacy";
import { getActor } from "@/server/session";

export async function GET() {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401 });
  try {
    await rateLimit(`export:${actor.id}`, 5, 3600);
  } catch (e) {
    if (e instanceof AppError) return new Response(null, { status: 429 });
    throw e;
  }
  return new Response(JSON.stringify(await exportData(actor), null, 2), {
    headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="space-social-my-data.json"', "cache-control": "no-store" },
  });
}
