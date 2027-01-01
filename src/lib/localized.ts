/** Names stored in the database carry one entry per language. */
export const localized = (v: Record<string, string>, l: string) => v[l] ?? v.en ?? Object.values(v)[0] ?? "";
