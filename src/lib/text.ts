/** Lowercase, accents removed, so "ingénierie" and "ingenierie" match. */
export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const slugify = (s: string) => fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

const STOP = new Set((
  "a an and are as at be by can do for from get help how i in is it me my need of on or our someone that the to want wants we what who will with you your learn about " +
  "au aux avec besoin ce comment dans de des du elle en est et il j je la le les leur ma mes moi mon ne nous on ou par pas pour que qui quelqu sa se ses son sur un une veux vous aide aider apprendre"
).split(" "));

export function terms(q: string): string[] {
  return [...new Set(fold(q).split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w)))].slice(0, 12);
}
