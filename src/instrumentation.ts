import type { Instrumentation } from "next";

/** Stops a badly configured server at start, and records every error that reaches a visitor. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("@/server/start-check");
}
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { log } = await import("@/server/log");
  log.error("request.failed", error, { path: request.path.split("?")[0], method: request.method, route: context.routePath, digest: (error as { digest?: string }).digest });
};
