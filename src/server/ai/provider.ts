import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "../log";

/**
 * The only door to an outside AI company. Assistants ask for data in a fixed shape and
 * always have a rule-based answer ready, so null (no provider, error, refusal) is never fatal.
 */
export interface AiProvider {
  id: string;
  complete<T>(req: { system: string; input: string; schema: z.ZodType<T> }): Promise<T | null>;
}

const anthropic: AiProvider = {
  id: "anthropic",
  async complete({ system, input, schema }) {
    const client = new Anthropic({ apiKey: env().AI_API_KEY, baseURL: env().AI_BASE_URL, timeout: 30_000, maxRetries: 1 });
    const res = await client.messages.parse({
      model: env().AI_MODEL!, max_tokens: 4000, system, messages: [{ role: "user", content: input }],
      output_config: { format: zodOutputFormat(schema), effort: "low" },
    });
    return res.stop_reason === "end_turn" ? (res.parsed_output ?? null) : null;
  },
};

/** Any service that speaks the widely copied "chat completions" format, including self-hosted models. */
const openai: AiProvider = {
  id: "openai",
  async complete({ system, input, schema }) {
    const res = await fetch(`${env().AI_BASE_URL ?? "https://api.openai.com/v1"}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${env().AI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: env().AI_MODEL, messages: [{ role: "system", content: system }, { role: "user", content: input }],
        response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: z.toJSONSchema(schema) } },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`AI provider answered ${res.status}`);
    const text = (await res.json()).choices?.[0]?.message?.content;
    const parsed = schema.safeParse(JSON.parse(text ?? "null"));
    return parsed.success ? parsed.data : null;
  },
};

let override: AiProvider | null | undefined;
/** Tests replace the provider here. */
export const setAiProvider = (p: AiProvider | null | undefined) => { override = p; };
export function aiProvider(): AiProvider | null {
  if (override !== undefined) return override;
  return { rules: null, anthropic, openai }[env().AI_PROVIDER];
}

/** Email addresses, phone numbers and links add nothing to a request, so they never leave. */
export const redact = (s: string) =>
  s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]").replace(/https?:\/\/\S+/g, "[link]").replace(/\+?\d[\d\s().-]{7,}\d/g, "[phone]");

export async function ask<T>(allowed: boolean, req: { system: string; input: string; schema: z.ZodType<T> }): Promise<{ data: T; provider: string } | null> {
  const p = allowed ? aiProvider() : null;
  if (!p) return null;
  try {
    const data = await p.complete({ ...req, input: redact(req.input).slice(0, 6000) });
    return data ? { data, provider: p.id } : null;
  } catch (e) {
    log.error("ai.failed", e, { provider: p.id });
    return null;
  }
}
