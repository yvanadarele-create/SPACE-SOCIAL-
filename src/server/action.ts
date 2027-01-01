import { getLocale, getTranslations } from "next-intl/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Actor } from "./actor";
import { AppError, type ErrorCode } from "./errors";
import { log } from "./log";
import { rateLimit } from "./rate-limit";
import { clientIp, getActor } from "./session";

export type FormState = { ok: boolean; message?: string; fields?: Record<string, string>; data?: unknown; at: number };
type Translate = (key: string, values?: Record<string, string | number>) => string;

/** "name[]" becomes a list, an empty text becomes "not given", and files stay files. */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(fd.keys())) {
    if (key.startsWith("$")) continue;
    if (key.endsWith("[]")) out[key.slice(0, -2)] = fd.getAll(key).filter((v) => v !== "");
    else {
      const v = fd.get(key);
      out[key] = typeof v === "string" ? v.trim() || undefined : v && v.size ? v : undefined;
    }
  }
  return out;
}
function fieldMessage(t: Translate, i: z.core.$ZodIssue): string {
  const input = (i as { input?: unknown }).input;
  if (i.code === "custom" && i.params?.key) return t(`field.${i.params.key}`);
  if (input === undefined || i.code === "invalid_type" || i.code === "invalid_union") return t("field.required");
  if (i.code === "too_small") return i.origin === "string" ? t("field.tooShort", { min: Number(i.minimum) }) : i.origin === "array" ? t("field.chooseOne") : t("field.tooSmall", { min: Number(i.minimum) });
  if (i.code === "too_big") return i.origin === "string" ? t("field.tooLong", { max: Number(i.maximum) }) : i.origin === "array" ? t("field.tooMany", { max: Number(i.maximum) }) : t("field.tooLarge", { max: Number(i.maximum) });
  if (i.code === "invalid_format") return t(i.format === "email" ? "field.email" : i.format === "url" ? "field.url" : "field.invalid");
  return t("field.invalid");
}

type Done = { message?: string; to?: string; data?: unknown } | void;
type Options = { public?: boolean; limit?: [max: number, seconds: number] };

/**
 * Every form in the product passes through here: check the input, find out who is asking, count the request,
 * then call the service, which decides whether this person may do it.
 */
export function action<S extends z.ZodType>(name: string, schema: S, handler: (input: z.infer<S>, actor: Actor) => Promise<Done>, opts?: Options & { public?: false }): (prev: FormState, fd: FormData) => Promise<FormState>;
export function action<S extends z.ZodType>(name: string, schema: S, handler: (input: z.infer<S>, actor: Actor | null) => Promise<Done>, opts: Options & { public: true }): (prev: FormState, fd: FormData) => Promise<FormState>;
export function action<S extends z.ZodType>(name: string, schema: S, handler: (input: z.infer<S>, actor: never) => Promise<Done>, opts: Options = {}) {
  return async (_prev: FormState, fd: FormData): Promise<FormState> => {
    const t = (await getTranslations()) as unknown as Translate;
    const fail = (code: ErrorCode): FormState => ({ ok: false, message: t(`errors.${code}`), at: Date.now() });
    let done: Done;
    try {
      const actor = await getActor();
      if (!actor && !opts.public) return fail("unauthenticated");
      const [max, seconds] = opts.limit ?? [60, 60];
      await rateLimit(`${name}:${actor?.id ?? (await clientIp())}`, max, seconds);
      const parsed = schema.safeParse(formToObject(fd), { reportInput: true });
      if (!parsed.success) {
        const fields: Record<string, string> = {};
        for (const i of parsed.error.issues) fields[String(i.path[0] ?? "form")] ??= fieldMessage(t, i);
        return { ok: false, message: t("errors.invalid_input"), fields, at: Date.now() };
      }
      done = await handler(parsed.data, actor as never);
    } catch (e) {
      unstable_rethrow(e);
      if (e instanceof AppError) return fail(e.code);
      log.error("action.failed", e, { action: name });
      return fail("unexpected");
    }
    if (done?.to) {
      if (/^https?:/.test(done.to)) (await import("next/navigation")).redirect(done.to);
      redirect({ href: done.to, locale: await getLocale() });
    }
    return { ok: true, message: done?.message ? t(`done.${done.message}`) : undefined, data: done?.data, at: Date.now() };
  };
}
