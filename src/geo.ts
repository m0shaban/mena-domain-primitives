/**
 * Canonical MENA & GCC GeoRegion registry with Arabic & English aliases.
 */

import type { CurrencyCode } from "./money.js";
import { normalizeText } from "./text.js";

export const MENA_REGION_CODES = ["EG", "SA", "AE", "KW", "QA", "BH", "OM", "JO"] as const;
export type MenaRegionCode = (typeof MENA_REGION_CODES)[number];

export interface GeoRegion {
  readonly code: MenaRegionCode;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly callingCode: string;
  readonly defaultCurrency: CurrencyCode;
  readonly cluster: "GCC" | "NORTH_AFRICA" | "LEVANT";
  readonly aliases: readonly string[];
}

export const MENA_REGIONS: Readonly<Record<MenaRegionCode, GeoRegion>> = {
  EG: {
    code: "EG",
    nameEn: "Egypt",
    nameAr: "مصر",
    callingCode: "20",
    defaultCurrency: "EGP",
    cluster: "NORTH_AFRICA",
    aliases: ["eg", "egy", "egypt", "مصر", "جمهوريه مصر العربيه", "القاهره", "الجيزه", "الاسكندريه"],
  },
  SA: {
    code: "SA",
    nameEn: "Saudi Arabia",
    nameAr: "السعودية",
    callingCode: "966",
    defaultCurrency: "SAR",
    cluster: "GCC",
    aliases: ["sa", "ksa", "saudi", "saudi arabia", "السعوديه", "المملكه العربيه السعوديه", "الرياض", "جده"],
  },
  AE: {
    code: "AE",
    nameEn: "United Arab Emirates",
    nameAr: "الإمارات",
    callingCode: "971",
    defaultCurrency: "AED",
    cluster: "GCC",
    aliases: ["ae", "uae", "emirates", "united arab emirates", "الامارات", "دبي", "ابوظبي"],
  },
  KW: {
    code: "KW",
    nameEn: "Kuwait",
    nameAr: "الكويت",
    callingCode: "965",
    defaultCurrency: "KWD",
    cluster: "GCC",
    aliases: ["kw", "kwt", "kuwait", "الكويت"],
  },
  QA: {
    code: "QA",
    nameEn: "Qatar",
    nameAr: "قطر",
    callingCode: "974",
    defaultCurrency: "QAR",
    cluster: "GCC",
    aliases: ["qa", "qat", "qatar", "قطر", "الدوحه"],
  },
  BH: {
    code: "BH",
    nameEn: "Bahrain",
    nameAr: "البحرين",
    callingCode: "973",
    defaultCurrency: "BHD",
    cluster: "GCC",
    aliases: ["bh", "bhr", "bahrain", "البحرين", "المنامه"],
  },
  OM: {
    code: "OM",
    nameEn: "Oman",
    nameAr: "عُمان",
    callingCode: "968",
    defaultCurrency: "OMR",
    cluster: "GCC",
    aliases: ["om", "omn", "oman", "عمان", "سلطنه عمان", "مسقط"],
  },
  JO: {
    code: "JO",
    nameEn: "Jordan",
    nameAr: "الأردن",
    callingCode: "962",
    defaultCurrency: "JOD",
    cluster: "LEVANT",
    aliases: ["jo", "jor", "jordan", "الاردن", "المملكه الاردنيه"],
  },
};

const ALIAS_INDEX = new Map<string, MenaRegionCode>();
for (const region of Object.values(MENA_REGIONS)) {
  for (const alias of region.aliases) {
    ALIAS_INDEX.set(normalizeText(alias), region.code);
  }
}

/** Resolve any Arabic or English country/major-city label into a canonical ``GeoRegion``. */
export function resolveMenaRegion(raw: string | null | undefined): GeoRegion | null {
  if (!raw) return null;
  const key = normalizeText(raw);
  const code = ALIAS_INDEX.get(key);
  return code ? MENA_REGIONS[code] : null;
}
