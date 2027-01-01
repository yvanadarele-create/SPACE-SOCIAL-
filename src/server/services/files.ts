import { randomUUID } from "node:crypto";
import { and, eq, or } from "drizzle-orm";
import sharp from "sharp";
import { db, schema } from "@/db";
import { assertRole, isAdmin, type Actor } from "../actor";
import { storage } from "../adapters/storage";
import { audit } from "../audit";
import { AppError } from "../errors";
import { listed } from "./discovery";

export const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 40;

/** Decides from the file's own first bytes. The name and type sent by the browser are ignored. */
export function sniff(buf: Buffer): "application/pdf" | "image/png" | "image/jpeg" | "image/webp" | null {
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export async function storeUpload(actor: Actor, file: File, purpose: "avatar" | "evidence") {
  if (purpose === "evidence") assertRole(actor, "mentor");
  if (!file.size) throw new AppError("file_type");
  if (file.size > MAX_BYTES) throw new AppError("file_size");
  const owned = await db.select({ id: schema.files.id }).from(schema.files).where(eq(schema.files.ownerId, actor.id));
  if (owned.length >= MAX_FILES) throw new AppError("too_many_requests_open");
  let body: Buffer = Buffer.from(await file.arrayBuffer());
  let mime: string | null = sniff(body);
  if (!mime || (purpose === "avatar" && mime === "application/pdf")) throw new AppError("file_type");
  if (mime !== "application/pdf") {
    // Re-drawing the picture drops hidden data such as GPS position, and anything that is not really an image.
    try {
      const img = sharp(body, { limitInputPixels: 50_000_000 }).rotate();
      body = await (purpose === "avatar" ? img.resize(512, 512, { fit: "cover" }) : img.resize(2400, 2400, { fit: "inside", withoutEnlargement: true })).webp({ quality: 85 }).toBuffer();
      mime = "image/webp";
    } catch { throw new AppError("file_type"); }
  }
  const key = `${purpose}/${actor.id}/${randomUUID()}`;
  await storage().put(key, body, mime);
  const name = file.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(-100) || "file";
  const [row] = await db.insert(schema.files).values({ ownerId: actor.id, purpose, storageKey: key, originalName: name, mimeType: mime, sizeBytes: body.length }).returning();
  return row;
}

export async function setAvatar(actor: Actor, file: File) {
  const row = await storeUpload(actor, file, "avatar");
  await db.update(schema.profiles).set({ avatarFileId: row.id }).where(eq(schema.profiles.userId, actor.id));
  if (actor.avatarFileId) await deleteFile(actor.avatarFileId);
}
export async function removeAvatar(actor: Actor) {
  await db.update(schema.profiles).set({ avatarFileId: null }).where(eq(schema.profiles.userId, actor.id));
  if (actor.avatarFileId) await deleteFile(actor.avatarFileId);
}
export async function deleteFile(id: string) {
  const [f] = await db.delete(schema.files).where(eq(schema.files.id, id)).returning();
  if (f) await storage().remove(f.storageKey);
}

/** Evidence: its owner and administrators only. Photos: also visitors when the mentor is listed, and people already in contact. */
export async function readFileFor(actor: Actor | null, id: string) {
  const [f] = await db.select().from(schema.files).where(eq(schema.files.id, id));
  if (!f) throw new AppError("not_found");
  let allowed = actor?.id === f.ownerId || isAdmin(actor);
  if (!allowed && f.purpose === "avatar") {
    const [pub] = await db.select({ id: schema.users.id }).from(schema.mentorProfiles).innerJoin(schema.users, eq(schema.users.id, schema.mentorProfiles.userId)).where(and(eq(schema.users.id, f.ownerId), listed()));
    allowed = !!pub;
    if (!allowed && actor) {
      const [pair] = await db.select({ id: schema.conversations.id }).from(schema.conversations).where(eq(schema.conversations.pairKey, [actor.id, f.ownerId].sort().join(":")));
      const b = schema.bookings;
      const [shared] = pair ? [pair] : await db.select({ id: b.id }).from(b).where(or(and(eq(b.seekerId, actor.id), eq(b.mentorId, f.ownerId)), and(eq(b.mentorId, actor.id), eq(b.seekerId, f.ownerId)))).limit(1);
      allowed = !!shared;
    }
  }
  if (!allowed) throw new AppError("not_found");
  if (f.purpose === "evidence" && actor && actor.id !== f.ownerId) await audit("evidence.viewed", { actorId: actor.id, targetType: "file", targetId: f.id });
  return { file: f, body: await storage().get(f.storageKey) };
}
