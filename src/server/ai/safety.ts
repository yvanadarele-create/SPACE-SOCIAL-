import { fold } from "@/lib/text";

export type SafetyFinding = { reason: "threats" | "harassment" | "fraud"; signal: string; severity: 1 | 2 | 3 };

/**
 * Agent 5, first pass. Plain patterns in English and French, run on our own server:
 * private messages are never sent to an outside AI provider. A match asks a person to look, nothing more.
 */
const RULES: { reason: SafetyFinding["reason"]; signal: string; severity: 1 | 2 | 3; pattern: RegExp }[] = [
  { reason: "threats", signal: "threat", severity: 3, pattern: /\b(i('| wi)ll (kill|hurt|find) you|kill yourself|je vais te (tuer|frapper|retrouver)|tu vas mourir|suicide[- ]toi)\b/ },
  { reason: "harassment", signal: "insult_or_pressure", severity: 2, pattern: /\b(send (me )?(nudes|naked)|envoie( moi)? (des )?(nudes|photos? nues?)|bitch|whore|slut|salope|sale pute|connard|connasse)\b/ },
  { reason: "fraud", signal: "asks_for_credentials", severity: 3, pattern: /\b(send|give|share|envoie[sz]?|donne[sz]?)\b.{0,30}\b(password|pin|otp|cvv|card number|mot de passe|code (secret|pin|otp)|numero de (ta |votre )?carte)\b/ },
  { reason: "fraud", signal: "payment_outside_platform", severity: 2, pattern: /\b(pay(ment)?|paye[rz]?|paiement|regle[rz]?)\b.{0,40}\b(outside|off (the )?platform|directly to me|en dehors|hors (de la )?plateforme|directement (sur|a) mo[in])\b/ },
  { reason: "fraud", signal: "risky_payment_method", severity: 1, pattern: /\b(western union|moneygram|gift cards?|cartes? cadeaux?|bitcoin|usdt|crypto)\b/ },
];
export function assessText(text: string): SafetyFinding | null {
  const t = fold(text).replace(/\s+/g, " ");
  const found = RULES.filter((r) => r.pattern.test(t)).sort((a, b) => b.severity - a.severity)[0];
  return found ? { reason: found.reason, signal: found.signal, severity: found.severity } : null;
}
