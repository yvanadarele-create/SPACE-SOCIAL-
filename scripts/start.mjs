// Runs the built server. The standalone build leaves static files beside it, so they are linked in first.
import { cpSync, existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
if (!existsSync(".next/standalone/server.js")) { console.error("Run `npm run build` first."); process.exit(1); }
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
cpSync("public", ".next/standalone/public", { recursive: true });
// The server changes its working folder, so local files must keep an absolute address.
process.env.STORAGE_LOCAL_DIR = new URL(process.env.STORAGE_LOCAL_DIR || "./.storage", `file://${process.cwd()}/`).pathname;
// Many systems set HOSTNAME to the machine name, which Next.js would use as the address to listen on.
process.env.HOSTNAME = process.env.BIND_ADDRESS || "0.0.0.0";
await import("../.next/standalone/server.js");
