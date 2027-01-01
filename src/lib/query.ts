export type Query = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
/** A number from the address bar, or nothing when it makes no sense there. */
export const num = (v: string | string[] | undefined, min: number, max: number) => {
  const n = Number(one(v));
  return one(v) !== undefined && Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};
export const withQuery = (path: string, q: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();
  return s ? `${path}?${s}` : path;
};
