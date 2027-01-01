import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { createTranslator } from "next-intl";
import { db, schema } from "@/db";
import { loadMessages, normalizeLocale } from "@/i18n/messages";
import { env } from "@/lib/env";
import { sendEmail } from "./adapters/email";
import { audit } from "./audit";
import { provisionUser } from "./services/account";

async function mail(userId: string, to: string, kind: "verify" | "reset", url: string) {
  const [p] = await db.select({ locale: schema.profiles.locale, name: schema.profiles.displayName }).from(schema.profiles).where(eq(schema.profiles.userId, userId));
  const locale = normalizeLocale(p?.locale);
  const t = createTranslator({ locale, messages: loadMessages(locale) as never }) as unknown as (k: string, v?: Record<string, string>) => string;
  await sendEmail({ to, subject: t(`email.${kind}Subject`), text: [t("email.hello", { name: p?.name ?? "" }), t(`email.${kind}Body`), url, t("email.ignore")].join("\n\n") });
}

function create() {
  return betterAuth({
    appName: "Space Social",
    baseURL: env().APP_URL,
    secret: env().AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema: { user: schema.users, session: schema.sessions, account: schema.accounts, verification: schema.verifications } }),
    advanced: {
      database: { generateId: () => crypto.randomUUID() },
      cookiePrefix: "space",
      useSecureCookies: env().APP_URL.startsWith("https://"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
    },
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    emailAndPassword: {
      enabled: true, minPasswordLength: 10, maxPasswordLength: 128, autoSignIn: true, revokeSessionsOnPasswordReset: true, resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: async ({ user, url }) => mail(user.id, user.email, "reset", url),
      onPasswordReset: async ({ user }) => audit("auth.password_reset", { actorId: user.id, targetType: "user", targetId: user.id }),
    },
    emailVerification: {
      sendOnSignUp: false, autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => mail(user.id, user.email, "verify", url),
    },
    // Every form goes through our own server actions, which apply the limits in rate-limit.ts.
    rateLimit: { enabled: false },
    databaseHooks: {
      user: { create: { after: async (u) => provisionUser(u.id, u.name) } },
      session: {
        create: {
          before: async (s) => {
            const [u] = await db.select({ status: schema.users.status }).from(schema.users).where(eq(schema.users.id, s.userId));
            if (u?.status === "suspended" || u?.status === "deleted") throw new APIError("FORBIDDEN", { message: "account_suspended" });
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}
type Auth = ReturnType<typeof create>;
let instance: Auth | undefined;
export const auth = (): Auth => (instance ??= create());
