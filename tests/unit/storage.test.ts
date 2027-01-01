import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

it("keeps uploads in the chosen folder when its address is absolute", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "space-files-"));
  vi.resetModules(); vi.stubEnv("STORAGE_LOCAL_DIR", dir);
  const { storage } = await import("@/server/adapters/storage");
  await storage().put("avatar/a", Buffer.from("photo"), "image/webp");
  expect(existsSync(path.join(dir, "avatar/a"))).toBe(true);
  expect(String(await storage().get("avatar/a"))).toBe("photo");
  vi.unstubAllEnvs(); await rm(dir, { recursive: true });
});
