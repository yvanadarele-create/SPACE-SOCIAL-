import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { del, get, put } from "@vercel/blob";
import { env } from "@/lib/env";

/** Private by design: there is no public URL. Files are only served through /api/files after an access check. */
type Storage = { put(key: string, body: Buffer, mime: string): Promise<void>; get(key: string): Promise<Buffer>; remove(key: string): Promise<void> };

// `resolve`, not `join`: an absolute folder must be used as it is, not placed inside the build, which is replaced at every release.
const inFolder = (key: string) => path.resolve(/* turbopackIgnore: true */ process.cwd(), env().STORAGE_LOCAL_DIR, key);

const local: Storage = {
  async put(key, body) {
    const file = inFolder(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body, { mode: 0o600 });
  },
  get: (key) => readFile(inFolder(key)),
  remove: (key) => rm(inFolder(key), { force: true }),
};

let client: S3Client | undefined;
const s3c = () => (client ??= new S3Client({
  region: env().S3_REGION, endpoint: env().S3_ENDPOINT, forcePathStyle: !!env().S3_ENDPOINT,
  credentials: env().S3_ACCESS_KEY_ID ? { accessKeyId: env().S3_ACCESS_KEY_ID!, secretAccessKey: env().S3_SECRET_ACCESS_KEY! } : undefined,
}));
const s3: Storage = {
  async put(Key, Body, ContentType) { await s3c().send(new PutObjectCommand({ Bucket: env().S3_BUCKET, Key, Body, ContentType })); },
  async get(Key) {
    const r = await s3c().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  },
  async remove(Key) { await s3c().send(new DeleteObjectCommand({ Bucket: env().S3_BUCKET, Key })); },
};
/** A private Vercel Blob store. Its credentials come from the connection between the store and the project. */
const blob: Storage = {
  async put(key, body, contentType) { await put(key, body, { access: "private", contentType }); },
  async get(key) {
    const r = await get(key, { access: "private", useCache: false });
    if (r?.statusCode !== 200) throw new Error("The stored file is missing");
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  },
  remove: (key) => del(key),
};
export const storage = (): Storage => ({ local, s3, "vercel-blob": blob })[env().STORAGE_PROVIDER];
