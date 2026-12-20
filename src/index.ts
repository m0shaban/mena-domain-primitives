export {
  computeAccountKey,
  extractCorporateDomain,
  findDuplicateAccounts,
  type AccountInput,
  type AccountKeyResult,
  type DuplicateMatch,
} from "./dedup.js";
export {
  MENA_REGIONS,
  MENA_REGION_CODES,
  resolveMenaRegion,
  type GeoRegion,
  type MenaRegionCode,
} from "./geo.js";
export {
  CURRENCY_CODES,
  CURRENCY_SPECS,
  DomainError,
  FxRateTable,
  Money,
  isCurrencyCode,
  parseCurrencyCode,
  type CurrencyCode,
  type CurrencySpec,
  type MoneySnapshot,
} from "./money.js";
export { resolveMenaPhone, type ResolvedPhone } from "./phone.js";
export {
  diceSimilarity,
  normalizeCompanyName,
  normalizePersonName,
  normalizeText,
  toWesternDigits,
} from "./text.js";
