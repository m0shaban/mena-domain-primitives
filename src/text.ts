/**
 * Arabic & English text normalization utilities for MENA entity resolution.
 */

const HARAKAT_AND_TATWEEL_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const BIDI_CONTROLS_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

const PERSON_HONORIFICS = new Set([
  "dr",
  "eng",
  "mr",
  "mrs",
  "ms",
  "prof",
  "sir",
  "د",
  "دكتور",
  "دكتوره",
  "م",
  "مهندس",
  "مهندسه",
  "ا",
  "استاذ",
  "استاذه",
]);

const COMPANY_LEGAL_STOPWORDS = new Set([
  "llc",
  "ltd",
  "limited",
  "inc",
  "corp",
  "corporation",
  "co",
  "company",
  "group",
  "holding",
  "trading",
  "industries",
  "industrial",
  "sae",
  "wll",
  "fzco",
  "fze",
  "شركة",
  "شركه",
  "مجموعة",
  "مجموعه",
  "القابضة",
  "القابضه",
  "للتجارة",
  "للتجاره",
  "للصناعة",
  "للصناعه",
  "شمم",
  "ذمم",
  "شم",
]);

/** Convert Eastern Arabic-Indic (٠-٩) and Extended Arabic-Indic (۰-۹) digits to ASCII 0-9. */
export function toWesternDigits(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x0660 && code <= 0x0669) {
      out += String.fromCharCode(0x30 + (code - 0x0660));
    } else if (code >= 0x06f0 && code <= 0x06f9) {
      out += String.fromCharCode(0x30 + (code - 0x06f0));
    } else {
      out += input[i] ?? "";
    }
  }
  return out;
}

/** Normalize Arabic/English text for deterministic matching (Alef/Yeh/Teh Marbuta/digits/spacing). */
export function normalizeText(input: string): string {
  if (!input) return "";
  return toWesternDigits(input)
    .replace(BIDI_CONTROLS_RE, "")
    .replace(HARAKAT_AND_TATWEEL_RE, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalize a company name by removing Arabic/English legal suffixes (LLC, ش.م.م, شركة, etc.). */
export function normalizeCompanyName(input: string): string {
  const collapsed = input.replace(/ش\s*\.\s*م\s*\.\s*م/gu, " شم ").replace(/ذ\s*\.\s*م\s*\.\s*م/gu, " ذمم ");
  const tokens = normalizeText(collapsed)
    .split(" ")
    .filter((tok) => tok.length > 0 && !COMPANY_LEGAL_STOPWORDS.has(tok));
  return tokens.join(" ");
}

/** Normalize a person name by stripping common Arabic/English honorific prefixes. */
export function normalizePersonName(input: string): string {
  const tokens = normalizeText(input)
    .split(" ")
    .filter((tok) => tok.length > 0);
  while (tokens.length > 1 && tokens[0] && PERSON_HONORIFICS.has(tokens[0])) {
    tokens.shift();
  }
  return tokens.join(" ");
}

/** Compute Sørensen–Dice token/bigram similarity in [0, 1]. */
export function diceSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) return 0;

  const bigrams = (s: string): Map<string, number> => {
    const map = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      map.set(bg, (map.get(bg) ?? 0) + 1);
    }
    return map;
  };

  const mapA = bigrams(na);
  const mapB = bigrams(nb);
  let overlap = 0;
  for (const [bg, countA] of mapA) {
    const countB = mapB.get(bg);
    if (countB !== undefined) {
      overlap += Math.min(countA, countB);
    }
  }
  const total = na.length - 1 + (nb.length - 1);
  return total === 0 ? 0 : (2 * overlap) / total;
}
