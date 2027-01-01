import { existsSync } from "node:fs";
/** Imported first by every script: reads .env when there is one. Real servers set variables themselves. */
if (existsSync(".env")) process.loadEnvFile(".env");
