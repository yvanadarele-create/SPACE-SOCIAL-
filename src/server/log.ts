const SECRET = /pass|secret|token|authorization|cookie|key/i;

/** One JSON object per line, which every hosting provider can index. Never log message bodies or personal details. */
function write(level: "info" | "warn" | "error", event: string, data: Record<string, unknown> = {}) {
  if (process.env.APP_ENV === "test" && level === "info") return;
  const safe = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, SECRET.test(k) ? "[hidden]" : v]));
  console[level === "info" ? "log" : level](JSON.stringify({ level, event, at: new Date().toISOString(), ...safe }));
}
/** Tells the team in a chat channel. Only the kind of error leaves the server, at most once every 10 minutes for each kind. */
const told = new Map<string, number>();
function alert(event: string) {
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url || Date.now() - (told.get(event) ?? 0) < 600_000) return;
  told.set(event, Date.now());
  const text = `Space Social (${process.env.APP_ENV ?? "development"}): error "${event}". Details are in the server log.`;
  void fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(5000) }).catch(() => {});
}
export const log = {
  info: (event: string, data?: Record<string, unknown>) => write("info", event, data),
  warn: (event: string, data?: Record<string, unknown>) => write("warn", event, data),
  error: (event: string, error: unknown, data?: Record<string, unknown>) => {
    write("error", event, { ...data, message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined });
    alert(event);
  },
};
