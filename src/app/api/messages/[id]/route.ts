import { z } from "zod";
import { AppError } from "@/server/errors";
import { hasNewMessages } from "@/server/services/messaging";
import { getActor } from "@/server/session";

/** An open conversation asks here every few seconds whether it should refresh. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401 });
  const id = z.uuid().safeParse((await params).id), since = z.iso.datetime().safeParse(new URL(req.url).searchParams.get("since"));
  if (!id.success || !since.success) return new Response(null, { status: 404 });
  try {
    return Response.json({ fresh: await hasNewMessages(actor, id.data, new Date(since.data)) });
  } catch (e) {
    if (e instanceof AppError) return new Response(null, { status: 404 });
    throw e;
  }
}
