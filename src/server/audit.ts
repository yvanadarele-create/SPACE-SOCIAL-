import { db, schema, type Executor } from "@/db";

export async function audit(
  event: string,
  opts: { actorId?: string | null; targetType?: string; targetId?: string; metadata?: Record<string, unknown>; tx?: Executor } = {},
) {
  await (opts.tx ?? db).insert(schema.auditLogs).values({
    event, actorId: opts.actorId ?? null, targetType: opts.targetType, targetId: opts.targetId, metadata: opts.metadata ?? {},
  });
}
