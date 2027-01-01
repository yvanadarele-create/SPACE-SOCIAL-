export const LEGAL = ["privacy", "terms", "guidelines", "mentor-terms", "booking", "payments", "cookies", "ai"] as const;
export type LegalSlug = (typeof LEGAL)[number];
export const isLegal = (s: string): s is LegalSlug => (LEGAL as readonly string[]).includes(s);
