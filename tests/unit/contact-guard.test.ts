import { describe, expect, it } from "vitest";
import { assessContact } from "@/server/moderation/contact-guard";

const blocked: [string, string][] = [
  ["Call me on +225 07 12 34 56 78", "phone"], ["Mon numéro: 0712345678", "phone"], ["07-12-34-56-78", "phone"], ["07.12.34.56.78 appelle", "phone"],
  ["0 7 1 2 3 4 5 6 7 8", "phone"], ["O7 12 34 56 78", "phone"], ["zéro sept douze trente quatre cinquante six", "phone"], ["zero seven one two three four five six seven eight", "phone"],
  ["0️⃣7️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣", "phone"], ["٠٧١٢٣٤٥٦٧٨", "phone"], ["07\u200b12\u200b34\u200b56\u200b78", "phone"], ["０７１２３４５６７８", "phone"], ["0*7*1*2*3*4*5*6*7*8", "phone"],
  ["write to awa.traore@gmail.com", "email"], ["awa (at) gmail (dot) com", "email"], ["awa arobase gmail point com", "email"], ["awa at gmail dot com", "email"], ["awa.traore chez gmail", "email"],
  ["https://wa.me/22507123456", "link"], ["join t . me / myname", "link"], ["instagram.com/awa", "link"], ["paypal.me/awa", "link"],
  ["Add me on WhatsApp", "invitation"], ["Écris-moi sur WhatsApp stp", "invitation"], ["еcris-moi sur whаtsapp", "invitation"], ["on continue sur telegram ?", "invitation"], ["my insta is awa_t", "invitation"],
  ["Donne-moi ton numéro", "invitation"], ["can I have your phone number?", "invitation"], ["What's your email?", "invitation"], ["Let's talk outside the platform", "invitation"], ["On peut discuter en dehors de la plateforme", "invitation"],
  ["follow @awa_traore on insta", "handle"], ["Pay me directly, it is cheaper", "outside_payment"], ["Paye-moi par Wave", "outside_payment"], ["envoie-moi l'argent directement à moi", "outside_payment"],
  ["Évitons la commission, paie directement", "outside_payment"], ["Moins cher en dehors de la plateforme", "outside_payment"],
];
const clear = [
  "Bonjour, je voudrais ouvrir une boulangerie à Bouaké.", "My budget is 10 000 000 FCFA and rent is 250 000 per month.", "Can we meet on 2027-01-15 at 14:30?", "La séance du 15/01/2027 à 14h30 me convient.",
  "I worked there from 2012 - 2024.", "I want to grow my Instagram account", "How do I build a Telegram bot?", "Quel est le numéro de commande ?", "My shop sells 1 200, 1 500 and 2 000 units.",
  "I have two children, one is five and one is seven.", "Je paie 15 % de TVA.", "Call the supplier first, then compare.", "What is your experience with email marketing?", "The signal is weak at my house.",
  "Thank you, that was very useful!", "J’ai un devis de 3 450 000 francs pour 4 pièces.", "Je gagne 2 000 € et je dépense 1 800 €.", "Let's meet at the time we agreed.", "How much should I pay my first employee?",
];
const flagged = ["I sell clothes on WhatsApp", "My clients pay by mobile money", "https://meet.google.com/abc-defg-hij", "Reference 48213377", "The library is @tanstack/query"];

describe("contact guard", () => {
  it.each(blocked)("stops: %s", (text, signal) => { const a = assessContact(text); expect(a.verdict).toBe("blocked"); expect(a.signals).toContain(signal); });
  it.each(clear)("leaves alone: %s", (text) => expect(assessContact(text)).toEqual({ verdict: "clear", signals: [] }));
  it.each(flagged)("lets through and asks a person: %s", (text) => expect(assessContact(text).verdict).toBe("flagged"));
  it("sees a number that is sent in pieces", () => {
    expect(assessContact("56 78", ["07 12", "34"]).verdict).toBe("blocked");
    expect(assessContact("We need 12 chairs and 34 tables", ["2027"]).verdict).toBe("clear");
  });
});
