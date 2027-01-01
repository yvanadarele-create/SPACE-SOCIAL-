import { z } from "zod";

/** Every setting the server reads, validated once. Nothing here may be imported by client components. */
const blank = (v: unknown) => (v === "" ? undefined : v);
const opt = z.preprocess(blank, z.string().optional());

/** On Vercel the site's own address is known, so APP_URL is only needed for a domain that differs from it. */
const siteUrl = (v: unknown) => blank(v) ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);

const schema = z.object({
  APP_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  APP_URL: z.preprocess(siteUrl, z.string().url().default("http://localhost:3000")),
  DATABASE_URL: z.string().min(1),
  /** The direct address, when DATABASE_URL goes through a connection pooler. Live updates and migrations need it. */
  DATABASE_URL_UNPOOLED: opt,
  DATABASE_SSL: z.enum(["true", "false"]).default("false"),
  AUTH_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "must be 64 hex characters"),
  CRON_SECRET: z.string().min(16),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),

  PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(5000).default(1500),
  MENTOR_REVIEW_REQUIRED: z.enum(["true", "false"]).default("true"),

  PAYMENT_PROVIDERS: z.string().default("test"),
  PAYSTACK_SECRET_KEY: opt,
  PAYSTACK_WEBHOOK_SECRET: opt,
  STRIPE_SECRET_KEY: opt,
  STRIPE_WEBHOOK_SECRET: opt,

  EMAIL_PROVIDER: z.enum(["log", "smtp", "brevo"]).default("log"),
  EMAIL_FROM: z.string().default("Space Social <no-reply@localhost.test>"),
  SMTP_URL: opt,
  BREVO_API_KEY: opt,

  STORAGE_PROVIDER: z.enum(["local", "s3", "vercel-blob"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./.storage"),
  S3_BUCKET: opt,
  S3_REGION: z.string().default("auto"),
  S3_ENDPOINT: opt,
  S3_ACCESS_KEY_ID: opt,
  S3_SECRET_ACCESS_KEY: opt,

  MEETING_PROVIDER: z.enum(["manual", "jitsi", "livekit"]).default("manual"),
  MEETING_BASE_URL: z.string().url().default("https://meet.jit.si"),

  LIVEKIT_URL: z.preprocess(blank, z.string().regex(/^wss?:\/\//, "must start with wss://").optional()),
  LIVEKIT_API_KEY: opt,
  LIVEKIT_API_SECRET: opt,

  AI_PROVIDER: z.enum(["rules", "anthropic", "openai"]).default("rules"),
  AI_MODEL: opt,
  AI_API_KEY: opt,
  AI_BASE_URL: opt,

  /** A Slack, Discord or Mattermost incoming webhook that is told about server errors. */
  ERROR_WEBHOOK_URL: z.preprocess(blank, z.string().url().optional()),

  OPERATOR_NAME: opt,
  OPERATOR_ADDRESS: opt,
  CONTACT_EMAIL: opt,
  /** Removes the "draft" note from the legal pages. Only for the day a lawyer has approved the texts. */
  LEGAL_REVIEWED: z.enum(["true", "false"]).default("false"),
  /** Set by the demo seed script's instructions: shows a notice on every page that the profiles are invented. */
  SHOW_DEMO_NOTICE: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${names}`);
  }
  const e = parsed.data;
  const problems: string[] = [];
  const providers = e.PAYMENT_PROVIDERS.split(",").map((p) => p.trim()).filter(Boolean);
  if (e.APP_ENV === "production") {
    if (e.SHOW_DEMO_NOTICE) problems.push("demo data cannot be used in production");
    if (providers.includes("test")) problems.push("the test payment provider cannot run in production");
    if (!e.APP_URL.startsWith("https://")) problems.push("APP_URL must use https in production");
    if (e.EMAIL_PROVIDER === "log") problems.push("EMAIL_PROVIDER must send real email in production");
    if (!e.OPERATOR_NAME || !e.CONTACT_EMAIL) problems.push("OPERATOR_NAME and CONTACT_EMAIL are required in production");
  }
  if (providers.includes("paystack") && (!e.PAYSTACK_SECRET_KEY || !e.PAYSTACK_WEBHOOK_SECRET)) problems.push("Paystack keys are missing");
  if (providers.includes("stripe") && (!e.STRIPE_SECRET_KEY || !e.STRIPE_WEBHOOK_SECRET)) problems.push("Stripe keys are missing");
  if (e.EMAIL_PROVIDER === "smtp" && !e.SMTP_URL) problems.push("SMTP_URL is missing");
  if (e.EMAIL_PROVIDER === "brevo" && !e.BREVO_API_KEY) problems.push("BREVO_API_KEY is missing");
  if (e.STORAGE_PROVIDER === "s3" && !e.S3_BUCKET) problems.push("S3_BUCKET is missing");
  if (process.env.VERCEL && e.STORAGE_PROVIDER === "local") problems.push("STORAGE_PROVIDER must be vercel-blob or s3 on Vercel, where the disk is not kept");
  if (e.AI_PROVIDER !== "rules" && (!e.AI_API_KEY || !e.AI_MODEL)) problems.push("AI_API_KEY and AI_MODEL are required");
  if (e.MEETING_PROVIDER === "livekit") {
    if (!e.LIVEKIT_URL || !e.LIVEKIT_API_KEY || !e.LIVEKIT_API_SECRET) problems.push("LiveKit settings are missing");
    else if (e.APP_ENV === "production" && !e.LIVEKIT_URL.startsWith("wss://")) problems.push("LIVEKIT_URL must use wss:// in production");
  }
  if (problems.length) throw new Error(`Invalid environment: ${problems.join("; ")}`);
  cached = e;
  return e;
}
