import { z } from "zod";
import { AppError } from "@/server/errors";
import { readFileFor } from "@/server/services/files";
import { getActor } from "@/server/session";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response(null, { status: 404 });
  try {
    const { file, body } = await readFileFor(await getActor(), id.data);
    const isImage = file.mimeType.startsWith("image/");
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": file.mimeType,
        "content-disposition": isImage ? "inline" : `attachment; filename="evidence.pdf"`,
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
        "cache-control": file.purpose === "avatar" ? "private, max-age=3600" : "private, no-store",
      },
    });
  } catch (e) {
    // A file that storage no longer has is "not found" too.
    if (e instanceof AppError || ["ENOENT", "NoSuchKey"].some((n) => n === (e as NodeJS.ErrnoException).code || n === (e as Error).name)) return new Response(null, { status: 404 });
    throw e;
  }
}
