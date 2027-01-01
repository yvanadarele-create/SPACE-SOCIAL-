import { notFound } from "next/navigation";
import { z } from "zod";
import { AppError } from "./errors";

/** Something the person may not see looks exactly like something that does not exist. */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try { return await p; } catch (e) {
    if (e instanceof AppError && ["not_found", "forbidden"].includes(e.code)) notFound();
    throw e;
  }
}
export function uuidOr404(v: string): string {
  if (!z.uuid().safeParse(v).success) notFound();
  return v;
}
