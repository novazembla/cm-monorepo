/**
 * anonymise(feed) – replace personal contact data (test plan §6 step 3, Q13):
 *   any key ending in "telefon" (incl. plain `telefon` of venues/organisers) -> "+49 30 0000000"
 *   any key ending in "ansprechpartner"                                      -> "Kontakt Person"
 *   event_email (and any other key ending in "email")                        -> "kontakt@example.org"
 *   event_datei_copyright (any key ending in "copyright" or containing "fotograf"/"photograph")
 *                                                                           -> "Foto: Fotograf*in"
 * Empty values stay empty. Titles, descriptions (incl. phone numbers of
 * institutions inside them), organisation and venue names, address fields such
 * as `adresszusatz` stay: business data (Q13). Returns a new object plus the list of replaced key names (for base.meta.json).
 */
export const PHONE = "+49 30 0000000";
export const CONTACT = "Kontakt Person";
export const EMAIL = "kontakt@example.org";
export const PHOTO_CREDIT = "Foto: Fotograf*in";

export function anonymise<T>(feed: T): { feed: T; replacedKeys: string[] } {
  const replaced = new Set<string>();
  const walk = (v: any): any => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    const out: any = {};
    for (const [k, val] of Object.entries(v)) {
      const lk = k.toLowerCase();
      const nonEmpty = typeof val === "string" ? val.trim() !== "" : val !== null && val !== undefined;
      if (lk.endsWith("telefon") && typeof val !== "object") {
        out[k] = nonEmpty ? PHONE : val;
        if (nonEmpty) replaced.add(k);
      } else if (lk.endsWith("ansprechpartner") && typeof val !== "object") {
        out[k] = nonEmpty ? CONTACT : val;
        if (nonEmpty) replaced.add(k);
      } else if ((lk.endsWith("copyright") || lk.includes("fotograf") || lk.includes("photograph")) && typeof val !== "object") {
        out[k] = nonEmpty ? PHOTO_CREDIT : val;
        if (nonEmpty) replaced.add(k);
      } else if (lk.endsWith("email") && typeof val !== "object") {
        out[k] = nonEmpty ? EMAIL : val;
        if (nonEmpty) replaced.add(k);
      } else {
        out[k] = walk(val);
      }
    }
    return out;
  };
  return { feed: walk(feed), replacedKeys: [...replaced].sort() };
}
