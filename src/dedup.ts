/**
 * Deterministic B2B Account Key builder & O(N) inverted-index duplicate finder.
 */

import type { MenaRegionCode } from "./geo.js";
import { resolveMenaPhone } from "./phone.js";
import { diceSimilarity, normalizeCompanyName } from "./text.js";

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "yandex.com",
]);

export interface AccountInput {
  readonly id: string;
  readonly companyName: string;
  readonly email?: string;
  readonly phone?: string;
  readonly regionHint?: MenaRegionCode;
}

export interface AccountKeyResult {
  readonly accountKey: string;
  readonly normalizedCompanyName: string;
  readonly corporateDomain?: string;
  readonly e164Phone?: string;
  readonly matchBasis: "corporate_domain" | "phone_e164" | "company_name" | "unresolved";
}

export interface DuplicateMatch {
  readonly primaryId: string;
  readonly duplicateId: string;
  readonly similarity: number;
  readonly matchBasis: "account_key" | "token_fuzzy";
  readonly accountKey: string;
}

export function extractCorporateDomain(email?: string): string | undefined {
  if (!email) return undefined;
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf("@");
  if (atIdx <= 0 || atIdx === trimmed.length - 1) return undefined;
  const domain = trimmed.slice(atIdx + 1);
  if (!domain.includes(".") || FREE_EMAIL_DOMAINS.has(domain)) return undefined;
  return domain;
}

export function computeAccountKey(input: Omit<AccountInput, "id">): AccountKeyResult {
  const normalizedCompanyName = normalizeCompanyName(input.companyName);
  const corporateDomain = extractCorporateDomain(input.email);
  const phoneRes = input.phone ? resolveMenaPhone(input.phone, input.regionHint) : undefined;
  const e164Phone = phoneRes?.status === "resolved" ? phoneRes.e164 : undefined;

  const base = {
    normalizedCompanyName,
    ...(corporateDomain !== undefined ? { corporateDomain } : {}),
    ...(e164Phone !== undefined ? { e164Phone } : {}),
  };

  if (corporateDomain) {
    return { ...base, accountKey: `dom:${corporateDomain}`, matchBasis: "corporate_domain" };
  }
  if (e164Phone) {
    return { ...base, accountKey: `tel:${e164Phone}`, matchBasis: "phone_e164" };
  }
  if (normalizedCompanyName) {
    return { ...base, accountKey: `org:${normalizedCompanyName}`, matchBasis: "company_name" };
  }
  return { ...base, accountKey: "unresolved", matchBasis: "unresolved" };
}

/** Find exact account-key duplicates and token-indexed fuzzy company duplicates. */
export function findDuplicateAccounts(
  accounts: readonly AccountInput[],
  options?: { fuzzyThreshold?: number },
): DuplicateMatch[] {
  const threshold = options?.fuzzyThreshold ?? 0.86;
  const matches: DuplicateMatch[] = [];
  const seenKeyPrimary = new Map<string, string>();
  const matchedIds = new Set<string>();

  const keyed = accounts.map((acc) => ({ acc, key: computeAccountKey(acc) }));

  // Pass 1: Exact deterministic account key matches
  for (const { acc, key } of keyed) {
    if (key.matchBasis === "unresolved") continue;
    const existing = seenKeyPrimary.get(key.accountKey);
    if (existing !== undefined) {
      matches.push({
        primaryId: existing,
        duplicateId: acc.id,
        similarity: 1.0,
        matchBasis: "account_key",
        accountKey: key.accountKey,
      });
      matchedIds.add(acc.id);
    } else {
      seenKeyPrimary.set(key.accountKey, acc.id);
    }
  }

  // Pass 2: Inverted-token-index fuzzy match on remaining normalized company names
  const tokenIndex = new Map<string, number[]>();
  for (let i = 0; i < keyed.length; i++) {
    const item = keyed[i]!;
    if (matchedIds.has(item.acc.id) || item.key.normalizedCompanyName.length < 4) continue;
    const tokens = item.key.normalizedCompanyName.split(" ").filter((t) => t.length >= 3);
    const candidateIndices = new Set<number>();
    for (const tok of tokens) {
      const list = tokenIndex.get(tok);
      if (list) {
        for (const idx of list) candidateIndices.add(idx);
      }
    }

    let bestIdx = -1;
    let bestSim = 0;
    for (const cIdx of candidateIndices) {
      const other = keyed[cIdx]!;
      const sim = diceSimilarity(item.key.normalizedCompanyName, other.key.normalizedCompanyName);
      if (sim >= threshold && sim > bestSim) {
        bestSim = sim;
        bestIdx = cIdx;
      }
    }

    if (bestIdx >= 0) {
      const primary = keyed[bestIdx]!;
      matches.push({
        primaryId: primary.acc.id,
        duplicateId: item.acc.id,
        similarity: Number(bestSim.toFixed(4)),
        matchBasis: "token_fuzzy",
        accountKey: primary.key.accountKey,
      });
      matchedIds.add(item.acc.id);
    } else {
      for (const tok of tokens) {
        const list = tokenIndex.get(tok);
        if (list) list.push(i);
        else tokenIndex.set(tok, [i]);
      }
    }
  }

  return matches;
}
