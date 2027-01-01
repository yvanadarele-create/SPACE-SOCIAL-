import { fold } from "@/lib/text";

export type Signal = "phone" | "email" | "link" | "handle" | "invitation" | "outside_payment" | "outside_meeting";
export type Assessment = { verdict: "clear" | "flagged" | "blocked"; signals: Signal[] };

/**
 * Looks for an exchange of contact details, or for a payment arranged elsewhere, in English and French.
 * It runs on our own server and sends nothing out. Two levels of certainty:
 *   blocked: there is an actual number, address, link or a plain invitation. The text is not delivered.
 *   flagged: it could be innocent. The text is delivered and a person looks at it.
 * No list of patterns can stop everything. The aim is to make it harder, and to make repeated attempts visible.
 */

const INVISIBLE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff]/g;
/** Letters of other alphabets that look like Latin ones. */
const LOOKALIKE: Record<string, string> = { а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ѕ: "s", ј: "j", к: "k", м: "m", т: "t", в: "b", н: "h", α: "a", ε: "e", ο: "o", ρ: "p", τ: "t", ι: "i", κ: "k", ν: "v" };

/** One plain form for every way of writing the same thing: width, accents, invisible marks, lookalike letters, emoji digits. */
export function normalize(text: string): string {
  const plain = fold(text.normalize("NFKC").replace(INVISIBLE, "").replace(/\u20e3/g, ""));
  return [...plain].map((c) => {
    const d = /\p{Nd}/u.test(c) && !/\d/.test(c) ? digitOf(c) : null;
    return d ?? LOOKALIKE[c] ?? c;
  }).join("").replace(/[’`´]/g, "'").replace(/\bo(?=[\s.-]?\d)/g, "0").replace(/\s+/g, " ").trim();
}
/** Decimal digits of every script come in runs of ten, starting at zero. */
function digitOf(c: string): string {
  let code = c.codePointAt(0)!, n = 0;
  while (n < 9 && /\p{Nd}/u.test(String.fromCodePoint(code - 1))) { code--; n++; }
  return String(n);
}

const NUMBER_WORDS: Record<string, string> = {
  zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  un: "1", deux: "2", trois: "3", quatre: "4", cinq: "5", sept: "7", huit: "8", neuf: "9", dix: "10", onze: "11", douze: "12", treize: "13", quatorze: "14", quinze: "15", seize: "16",
  ten: "10", eleven: "11", twelve: "12", vingt: "20", trente: "30", quarante: "40", cinquante: "50", soixante: "60", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90",
};
/** "zero sept, quarante-deux" and "0 seven 4 two": a long run of numbers and number words written one after another. */
function spelledRun(t: string): number {
  let best = 0, run = 0, words = 0;
  for (const w of t.split(/[^a-z0-9]+/).filter(Boolean)) {
    const word = NUMBER_WORDS[w];
    if (word || /^\d{1,4}$/.test(w)) { run += word ? word.length : w.length; if (word) words++; }
    else if (w === "et" || w === "and" || w === "double") continue;
    else { if (words >= 2) best = Math.max(best, run); run = words = 0; }
  }
  return words >= 2 ? Math.max(best, run) : best;
}

const SEP = "[\\s.\\-_/()*,;:|~+•·]{0,3}";
const DIGITS = new RegExp(`(?<![\\w])(?:\\+|00)?${SEP}\\d(?:${SEP}[\\do]){7,15}(?![\\w])`, "g");
const MONEY = /(?:[$€£]\s?\d[\d\s.,]*)|(?:\d[\d\s.,]*\s?(?:f\s?cfa|fcfa|cfa|xof|francs?|euros?|eur|usd|dollars?|[$€£%]|millions?|milliards?|k\b))/g;
const DATES = /(?<![\d][-/.]?)\b(?:(?:19|20)\d{2}[-/.][01]?\d[-/.][0-3]?\d|[0-3]?\d[-/.][01]?\d[-/.](?:20)?\d{2}|\d{1,2}\s?(?:h|:)\s?\d{2}|(?:19|20)\d{2}\s?[-–/a]\s?(?:19|20)\d{2})\b(?![-/.]?\d)/g;
/** "1 200" or "10 000 000": an amount or a quantity, not a telephone number. */
const THOUSANDS = /(?<![\d.,-]\s?)\b[1-9]\d{0,2}(?:[ .,]\d{3})+\b(?![-.]?\d)/g;
const withoutAmounts = (t: string) => t.replace(DATES, " # ").replace(MONEY, " # ").replace(THOUSANDS, (m) => (m.replace(/\D/g, "").length <= 7 || m.endsWith("000") ? " # " : m));
const CALL_WORDS = /\b(call|ring|text|sms|phone|mobile|cell|tel|telephone|portable|numero|number|num|appel\w*|joindre|joignable|contact\w*|whats?\s?app|wa|reach)\b/;

/** Apps and networks people move to. Talking about them as a subject is normal; the patterns below ask for more than a name. */
const APP = "(?:whats?\\s?app?|watsap+|whatsap+|wh?ats?ap+|wtsp|wzp|telegram|tele\\s?gram|signal|insta(?:gram)?|snap(?:chat)?|messenger|facebook|fb|viber|discord|skype|wechat|tik\\s?tok|linked\\s?in|twitter|imo|threads)";
const MY = "(?:my|mon|ma|mes|your|ton|ta|votre|vos)";

const LINKS = /\b(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|whatsapp\.com|t\.me|telegram\.(?:me|dog|org)|signal\.(?:me|group)|m\.me|messenger\.com|facebook\.com|fb\.(?:me|com)|instagram\.com|ig\.me|instagr\.am|snapchat\.com|discord\.(?:gg|com)|discordapp\.com|viber\.com|line\.me|wechat\.com|tiktok\.com|linktr\.ee|(?:x|twitter)\.com|linkedin\.com|lnkd\.in|calendly\.com|bit\.ly|tinyurl\.com|paypal\.(?:me|com)|cash\.app|wave\.com|pay\.wave\.com|revolut\.me|buy\.stripe\.com|ko-fi\.com|patreon\.com)\b/;
const MEETING_LINKS = /\b(?:meet\.google\.com|(?:[\w-]+\.)?zoom\.(?:us|com)|teams\.(?:microsoft|live)\.com|whereby\.com|meet\.jit\.si|webex\.com)\b/;
const TLD = "(?:com|fr|net|org|ci|sn|ml|bf|tg|bj|cm|ga|io|co|me|info|eu|uk|de|es|it|pt|ca|ch|be|africa|dev|app|xyz|edu|gov|gmail)";
const EMAIL = new RegExp(`[a-z0-9][\\w.+-]*\\s*(?:@|\\(at\\)|\\[at\\]|\\{at\\}|\\barobas[e]?\\b|\\barrobas[e]?\\b|\\s-at-\\s)\\s*[a-z0-9][\\w-]*\\s*(?:\\.|,|\\(dot\\)|\\[dot\\]|\\bdot\\b|\\bpoint\\b)\\s*${TLD}\\b`);
const EMAIL_WORDS = new RegExp(`[a-z0-9][\\w.+-]*\\s+at\\s+[a-z0-9-]+\\s+(?:dot|point)\\s+${TLD}\\b`);
const MAILBOX = /[a-z0-9][\w.+-]{2,}\s*(?:@|at|arobase?|chez|sur|on)\s*(?:g\s?mail|hotmail|yahoo|outlook|icloud|proton\s?mail|live)\b/;
const AT_HANDLE = /(?:^|[\s(:,])@\s?[a-z0-9_][\w.]{2,}/;

const any = (...p: string[]) => new RegExp(p.join("|"));
const INVITE = any(
  // "add me on WhatsApp", "écris-moi sur Insta", "on passe sur Telegram"
  `\\b(?:add|text|write|message|msg|dm|call|contact|reach|ping|find|follow|join|ajoute[zr]?|ecri[sv]\\w*|appelle[zr]?|contacte[zr]?|rejoin\\w*|retrouve[zr]?|suis|suivez|trouve[zr]?)[\\s-]+(?:me|moi|us|nous)\\b.{0,25}\\b${APP}\\b`,
  `\\b(?:let'?s|lets|we can|we could|on (?:peut|pourrait|va|passe|continue|se parle|echange|discute)|passons|continuons|parlons|discutons|echangeons)\\b.{0,35}\\b(?:on|sur|via|par|over|through)\\s+${APP}\\b`,
  // "my WhatsApp is", "mon insta c'est", "ton numéro WhatsApp"
  `\\b${MY}\\s+(?:numero\\s+|number\\s+|compte\\s+|account\\s+)?${APP}\\s*(?:is|number|numero|est|c'?est|:|=|handle|username|id\\b|pseudo)`,
  `\\b${APP}\\s*(?:number|numero|num)?\\s*[:=]\\s*\\S{3,}`,
  // Asking for a number or an address.
  `\\b(?:give|send|share|drop|what(?:'?s| is)|can i (?:have|get)|donne[zr]?|envoie[zr]?|envoye[zr]?|partage[zr]?|passe[zr]?|quel(?:le)? est|c'?est quoi|je peux avoir|puis-je avoir|laisse[zr]?)\\b(?:[\\s-]+(?:me|moi|us|nous|i|have|get|us))*[\\s-]+(?:${MY}|the|le|un|a)\\s+(?:personal\\s+|private\\s+|direct\\s+|phone\\s+|mobile\\s+|email\\s+|e-mail\\s+|cell\\s+)*(?:number|numero|phone|telephone|email|e-mail|mail|contacts?|address mail|adresse (?:e-?)?mail|${APP})\\b(?!\\s+(?:of|de (?:commande|seance|reservation|dossier)|marketing))`,
  `\\b(?:here(?:'?s| is)|voici|voila|take|note[zr]?|prends|prenez)\\s+(?:my|mon|mes)\\s+(?:personal\\s+|private\\s+|phone\\s+)*(?:number|numero|phone|telephone|email|e-mail|mail|contacts?|${APP})\\b`,
  // Leaving the platform, said plainly.
  "\\b(?:talk|chat|speak|continue|meet|work|deal|discuss|parler|parlons|discuter|discutons|continuer|continuons|echanger|echangeons|travailler|voir|organiser)\\b.{0,30}\\b(?:outside|off)\\s+(?:of\\s+)?(?:the\\s+|this\\s+)?(?:platform|site|app|space social)\\b",
  "\\b(?:talk|chat|speak|continue|meet|work|deal|discuss|parler|parlons|discuter|discutons|continuer|continuons|echanger|echangeons|travailler|voir|organiser)\\b.{0,30}\\b(?:en dehors|hors|dehors)\\s+(?:de\\s+)?(?:la\\s+|du\\s+|cette\\s+)?(?:plateforme|plate-forme|site|appli\\w*|space social)\\b",
);
const WALLET = "(?:wave|orange money|mtn(?: momo| money)?|momo|moov(?: money)?|mobile money|paypal|cash ?app|venmo|zelle|western union|moneygram|revolut|wise|virement|bank transfer|wire|crypto|bitcoin|usdt|cash|especes)";
const PAY = "(?:pay\\w*|paie\\w*|paye\\w*|paiement|regle[rz]?|reglement|send (?:me )?(?:the )?money|envoie[sz]?(?:[\\s-]moi)? l'argent|transfer\\w*|depose[rz]?|settle)";
const OUTSIDE_PAY = any(
  `\\b${PAY}\\b.{0,40}\\b(?:directly|direct(?:ement)?(?: a moi| sur mon| to me)|to me directly|outside|off (?:the )?(?:platform|site|app)|en dehors|hors (?:de )?(?:la )?(?:plateforme|plate-forme|site|appli))`,
  `\\b${PAY}[\\s-]+(?:me|moi|nous|us|to me|you|vous|te)\\b.{0,30}\\b(?:by|via|with|on|in|through|par|sur|avec|en)\\s+(?:mon\\s+|my\\s+)?${WALLET}\\b`,
  `\\b(?:my|mon)\\s+(?:compte\\s+|numero\\s+|number\\s+)?${WALLET}\\s*(?:is|number|account|est|c'?est|:|=)`,
  "\\b(?:avoid|skip|without|save|eviter|evitons|sans|contourner|economiser)\\b.{0,20}\\b(?:the |their |platform |les |la |leur |leurs )*(?:fees?|commissions?|frais(?: de (?:la )?plateforme| de service)?)\\b.{0,40}\\b(?:pay\\w*|paie\\w*|paye\\w*|direct\\w*|us|nous|cheaper|moins cher|outside|dehors)\\b",
  "\\b(?:cheaper|moins cher|discount|reduction|remise)\\b.{0,40}\\b(?:outside|off (?:the )?(?:platform|site)|en dehors|hors (?:de )?(?:la )?plateforme|directly|directement|without the (?:platform|commission)|sans (?:la )?(?:plateforme|commission))\\b",
);
/** Could be a teaching subject ("selling on WhatsApp") or an invitation. A person decides. */
const MAYBE_APP = any(`\\b(?:on|sur|via|par)\\s+${APP}\\b`);
const MAYBE_PAY = new RegExp(`\\b${PAY}\\b.{0,25}\\b(?:${WALLET}|directly|directement)\\b`);

const count = (s: string) => s.replace(/o/g, "0").replace(/\D/g, "").length;

/** `before`: what the same person wrote just before in the same conversation, so that a number sent in pieces is seen whole. */
export function assessContact(text: string, before: string[] = []): Assessment {
  const t = normalize(text);
  const sure = new Set<Signal>(), maybe = new Set<Signal>();

  // "wa . me" and "gmail . com" are read as if the spaces were not there.
  const joined = t.replace(/\s*(?:\(dot\)|\[dot\])\s*/g, ".").replace(/(\w)\s*\.\s*(?=(?:me|com|gg|us|be|app)\b)/g, "$1.");
  if (LINKS.test(joined)) sure.add("link");
  if (MEETING_LINKS.test(joined)) maybe.add("outside_meeting");
  if (EMAIL.test(joined) || EMAIL_WORDS.test(t) || MAILBOX.test(t)) sure.add("email");

  const numbers = withoutAmounts(t);
  for (const m of numbers.match(DIGITS) ?? []) {
    const n = count(m), raw = m.trim();
    const like = /^(?:\+|00)/.test(raw) || /^0[\d\s.\-]/.test(raw) || CALL_WORDS.test(t) || /\bme\b|\bmoi\b/.test(t);
    if (n >= 8 && like) sure.add("phone"); else if (n >= 8) maybe.add("phone");
  }
  if (spelledRun(numbers) >= 8) sure.add("phone");
  // Spaced-out digits with other signs in between: "0*7*4*2…", "0 7 - 4 2".
  const spaced = numbers.match(/(?:\b\d{1,2}\b[^a-z0-9#]{1,4}){7,}\d/g);
  if (spaced?.some((m) => count(m) >= 8)) (CALL_WORDS.test(t) || /(?:^|\D)0/.test(spaced[0]) ? sure : maybe).add("phone");

  if (INVITE.test(t)) sure.add("invitation");
  if (AT_HANDLE.test(t) && !sure.has("email")) (new RegExp(`\\b${APP}\\b`).test(t) || /\b(?:dm|follow|suis|suivez|add|ajoute)\b/.test(t) ? sure : maybe).add("handle");
  if (OUTSIDE_PAY.test(t)) sure.add("outside_payment"); else if (MAYBE_PAY.test(t)) maybe.add("outside_payment");
  if (!sure.has("invitation") && MAYBE_APP.test(t)) maybe.add("invitation");

  // A number sent piece by piece: only short messages made mostly of digits are put together.
  if (!sure.has("phone") && before.length) {
    const piece = (s: string) => { const x = withoutAmounts(normalize(s)); const d = x.replace(/\D/g, ""); return d.length && d.length >= x.replace(/[^a-z0-9]/g, "").length * 0.6 ? d : ""; };
    const mine = piece(text);
    if (mine) {
      const all = [...before.map(piece), mine].join("");
      if (all.length >= 8 && all.length > mine.length) sure.add("phone");
    }
  }
  if (sure.size) return { verdict: "blocked", signals: [...sure] };
  return { verdict: maybe.size ? "flagged" : "clear", signals: [...maybe] };
}
