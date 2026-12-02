// The app sells nothing, but a few server messages written for the website
// point at Umamin Pro (for example the image-posting gate). Showing those in
// the app would be an upsell with nowhere to go, and App Review reads any
// mention of buying elsewhere as steering. Strip the Pro part and keep the
// rest of the message.
const PRO_SENTENCE = /[^.!?]*\bUmamin Pro\b[^.!?]*[.!?]?/gi;
// ", or get it now with Umamin Pro" / ", or included with Umamin Pro"
const PRO_CLAUSE = /,?\s*\b(or|and)\b[^,.!?]*?\bUmamin Pro\b/gi;

export function friendlyError(message: string): string {
  if (!/\bUmamin Pro\b/i.test(message)) return message;
  const withoutClause = message.replace(PRO_CLAUSE, "");
  if (!/\bUmamin Pro\b/i.test(withoutClause)) return tidy(withoutClause);
  const withoutSentence = withoutClause.replace(PRO_SENTENCE, "");
  return tidy(withoutSentence) || "This isn't available right now.";
}

function tidy(s: string) {
  return s
    .replace(/\s+([.,!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}
