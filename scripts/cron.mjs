// Runs the scheduled jobs once. Call it every 15 minutes.
if (!process.env.APP_URL || !process.env.CRON_SECRET) { console.error("Set APP_URL and CRON_SECRET."); process.exit(1); }
const r = await fetch(new URL("/api/cron", process.env.APP_URL), { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(120_000) });
console.log(r.status, await r.text());
process.exit(r.ok ? 0 : 1);
