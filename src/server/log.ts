const SECRET = /pass|secret|token|authorization|cookie|key/i;

/** One JSON object per line, which every hosting provider can index. Never log message bodies or personal details. */
function write(level: "info" | "warn" | "error", event: string, data: Record<string, unknown> = {}) {
  if (process.env.APP_ENV === "test" && level === "info") return;
  const safe = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, SECRET.test(k) ? "[hidden]" : v]));
  console[level === "info" ? "log" : level](JSON.stringify({ level, event, at: new Date().toISOString(), ...safe }));
}
export const log = {
  info: (event: string, data?: Record<string, unknown>) => write("info", event, data),
  warn: (event: string, data?: Record<string, unknown>) => write("warn", event, data),
  error: (event: string, error: unknown, data?: Record<string, unknown>) =>
    write("error", event, { ...data, message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined }),
};
