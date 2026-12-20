/**
 * Canonical E.164 PhoneNumber Value Object with explicit MENA ambiguity protection.
 *
 * Crucially, local ``05xxxxxxxx`` numbers are valid in BOTH Saudi Arabia (+966) and
 * the UAE (+971). Rather than silently guessing the wrong country, ``resolveMenaPhone``
 * returns ``status: "ambiguous"`` with candidate regions unless ``regionHint`` is provided.
 */

import type { MenaRegionCode } from "./geo.js";
import { toWesternDigits } from "./text.js";

const GARBAGE_TOKENS = new Set(["", "na", "n/a", "none", "null", "undefined", "tbd", "-", "--", "0"]);

export interface ResolvedPhone {
  readonly status: "resolved" | "ambiguous" | "invalid";
  readonly e164?: string;
  readonly countryCode?: string;
  readonly nationalNumber?: string;
  readonly regionCode?: MenaRegionCode;
  readonly candidates?: readonly MenaRegionCode[];
  readonly reason?: string;
}

// Supports both mobile and major landlines (EG 8-10, AE 8-9, JO 8-9, SA 9, KW/QA/BH/OM 8)
const CALLING_CODE_TABLE: ReadonlyArray<readonly [string, MenaRegionCode, number, number]> = [
  ["966", "SA", 9, 9],
  ["971", "AE", 8, 9],
  ["965", "KW", 8, 8],
  ["974", "QA", 8, 8],
  ["973", "BH", 8, 8],
  ["968", "OM", 8, 8],
  ["962", "JO", 8, 9],
  ["20", "EG", 8, 10],
];

/** Resolve a raw Arabic/Western phone string into canonical E.164 with ambiguity safety. */
export function resolveMenaPhone(
  rawInput: string | null | undefined,
  regionHint?: MenaRegionCode,
): ResolvedPhone {
  if (!rawInput) {
    return { status: "invalid", reason: "Empty phone input." };
  }
  const western = toWesternDigits(rawInput).trim();
  if (GARBAGE_TOKENS.has(western.toLowerCase())) {
    return { status: "invalid", reason: "Placeholder or non-phone token." };
  }

  let digits = western.replace(/[^\d+]/g, "");
  const explicitInternational = digits.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("+")) {
    digits = digits.slice(1).replace(/\+/g, "");
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2).replace(/\+/g, "");
  } else {
    digits = digits.replace(/\+/g, "");
  }

  if (!digits || digits.length < 8 || digits.length > 15 || /^0+$/.test(digits)) {
    return { status: "invalid", reason: `Invalid phone digit length or all-zero input (${digits.length}).` };
  }

  // 1. Explicit international calling code
  for (const [cc, region, minLen, maxLen] of CALLING_CODE_TABLE) {
    if (digits.startsWith(cc)) {
      let national = digits.slice(cc.length);
      // Tolerate common +20 010... / +966 05... trunk-zero typo only when full length matches
      if (national.startsWith("0") && national.length >= minLen + 1 && national.length <= maxLen + 1) {
        national = national.slice(1);
      }
      // Reject any remaining leading zero (e.g. truncated trunk-zero number)
      if (national.startsWith("0")) {
        return { status: "invalid", reason: `Truncated or invalid national number after +${cc}.` };
      }
      // Egyptian mobile prefixes (10/11/12/15) must always be exactly 10 digits (never 9)
      if (region === "EG" && /^1[0125]/.test(national) && national.length !== 10) {
        return { status: "invalid", reason: `Truncated Egyptian mobile number after +20 (${national.length} digits).` };
      }
      if (national.length >= minLen && national.length <= maxLen) {
        return {
          status: "resolved",
          e164: `+${cc}${national}`,
          countryCode: cc,
          nationalNumber: national,
          regionCode: region,
        };
      }
    }
  }

  // Never fall through to local domestic rules when explicit '+' or '00' international prefix was supplied
  if (explicitInternational) {
    return { status: "invalid", reason: "Unrecognized or malformed international MENA phone number." };
  }

  // 2. Unambiguous Egyptian local mobile: 010 / 011 / 012 / 015 (11 digits)
  if (/^01[0125]\d{8}$/.test(digits)) {
    const national = digits.slice(1);
    return {
      status: "resolved",
      e164: `+20${national}`,
      countryCode: "20",
      nationalNumber: national,
      regionCode: "EG",
    };
  }

  // 3. Ambiguous 05xxxxxxxx (10 digits): valid in BOTH SA (+966) and AE (+971)
  if (/^05\d{8}$/.test(digits)) {
    if (regionHint === "SA" || regionHint === "AE") {
      const cc = regionHint === "SA" ? "966" : "971";
      const national = digits.slice(1);
      return {
        status: "resolved",
        e164: `+${cc}${national}`,
        countryCode: cc,
        nationalNumber: national,
        regionCode: regionHint,
      };
    }
    return {
      status: "ambiguous",
      candidates: ["SA", "AE"],
      reason: "Local 05xxxxxxxx number matches both Saudi Arabia (+966) and UAE (+971); provide regionHint.",
    };
  }

  // 4. Local numbers with explicit regionHint (JO 07xxxxxxxx 10 digits, KW/QA/BH/OM 8 digits non-zero start)
  if (regionHint === "JO" && /^07[789]\d{7}$/.test(digits)) {
    const national = digits.slice(1);
    return {
      status: "resolved",
      e164: `+962${national}`,
      countryCode: "962",
      nationalNumber: national,
      regionCode: "JO",
    };
  }
  if (regionHint && ["KW", "QA", "BH", "OM"].includes(regionHint) && /^[1-9]\d{7}$/.test(digits)) {
    const ccMap: Record<string, string> = { KW: "965", QA: "974", BH: "973", OM: "968" };
    const cc = ccMap[regionHint]!;
    return {
      status: "resolved",
      e164: `+${cc}${digits}`,
      countryCode: cc,
      nationalNumber: digits,
      regionCode: regionHint,
    };
  }

  return { status: "invalid", reason: "Could not resolve phone to a valid MENA E.164 format." };
}
