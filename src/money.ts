/**
 * Immutable Money Value Object with integer minor-unit arithmetic and full support
 * for 2-decimal (EGP, SAR, AED, QAR, USD, EUR, GBP) and 3-decimal GCC/MENA currencies
 * (KWD, BHD, OMR, JOD — 1000 fils/baisa per major unit).
 */

export const CURRENCY_CODES = [
  "EGP",
  "SAR",
  "AED",
  "KWD",
  "QAR",
  "BHD",
  "OMR",
  "JOD",
  "USD",
  "EUR",
  "GBP",
] as const;

export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export interface CurrencySpec {
  readonly code: CurrencyCode;
  readonly symbol: string;
  readonly decimals: 2 | 3;
  readonly minorFactor: 100 | 1000;
}

export const CURRENCY_SPECS: Readonly<Record<CurrencyCode, CurrencySpec>> = {
  EGP: { code: "EGP", symbol: "E£", decimals: 2, minorFactor: 100 },
  SAR: { code: "SAR", symbol: "SAR", decimals: 2, minorFactor: 100 },
  AED: { code: "AED", symbol: "AED", decimals: 2, minorFactor: 100 },
  KWD: { code: "KWD", symbol: "KWD", decimals: 3, minorFactor: 1000 },
  QAR: { code: "QAR", symbol: "QAR", decimals: 2, minorFactor: 100 },
  BHD: { code: "BHD", symbol: "BHD", decimals: 3, minorFactor: 1000 },
  OMR: { code: "OMR", symbol: "OMR", decimals: 3, minorFactor: 1000 },
  JOD: { code: "JOD", symbol: "JOD", decimals: 3, minorFactor: 1000 },
  USD: { code: "USD", symbol: "$", decimals: 2, minorFactor: 100 },
  EUR: { code: "EUR", symbol: "€", decimals: 2, minorFactor: 100 },
  GBP: { code: "GBP", symbol: "£", decimals: 2, minorFactor: 100 },
};

const CURRENCY_SET = new Set<string>(CURRENCY_CODES);

export class DomainError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export function isCurrencyCode(value: string): value is CurrencyCode {
  return CURRENCY_SET.has(value.trim().toUpperCase());
}

export function parseCurrencyCode(raw: string): CurrencyCode {
  const upper = raw.trim().toUpperCase();
  if (!isCurrencyCode(upper)) {
    throw new DomainError("INVALID_CURRENCY", `Unsupported currency code: ${raw}`);
  }
  return upper;
}

export interface MoneySnapshot {
  readonly amountMinor: number;
  readonly amount: number;
  readonly currency: CurrencyCode;
  readonly decimals: 2 | 3;
}

/** Explicit FX rate table keyed by ``"FROM->TO"`` (e.g. ``"USD->EGP": 49.5``). */
export class FxRateTable {
  private readonly rates: ReadonlyMap<string, number>;

  constructor(entries: Record<string, number>) {
    const map = new Map<string, number>();
    for (const [pair, rate] of Object.entries(entries)) {
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new DomainError("INVALID_FX_RATE", `Invalid FX rate for ${pair}: ${rate}`);
      }
      map.set(pair.trim().toUpperCase(), rate);
    }
    this.rates = map;
  }

  public getRate(from: CurrencyCode, to: CurrencyCode): number {
    if (from === to) return 1;
    const direct = this.rates.get(`${from}->${to}`);
    if (direct !== undefined) return direct;
    const inverse = this.rates.get(`${to}->${from}`);
    if (inverse !== undefined) return 1 / inverse;
    throw new DomainError("FX_RATE_NOT_FOUND", `No FX rate configured for ${from}->${to}`);
  }
}

/** Immutable integer minor-unit Money Value Object. */
export class Money {
  public readonly amountMinor: number;
  public readonly currency: CurrencyCode;

  private constructor(amountMinor: number, currency: CurrencyCode) {
    if (!Number.isFinite(amountMinor) || !Number.isInteger(amountMinor)) {
      throw new DomainError("INVALID_MONEY", `amountMinor must be an integer, got ${amountMinor}`);
    }
    this.amountMinor = amountMinor;
    this.currency = currency;
    Object.freeze(this);
  }

  public static fromMinor(amountMinor: number, currency: CurrencyCode): Money {
    return new Money(amountMinor, currency);
  }

  public static fromMajor(amount: number, currency: CurrencyCode): Money {
    if (!Number.isFinite(amount)) {
      throw new DomainError("INVALID_MONEY", `amount must be finite, got ${amount}`);
    }
    const factor = CURRENCY_SPECS[currency].minorFactor;
    return new Money(Math.round(amount * factor), currency);
  }

  public static zero(currency: CurrencyCode): Money {
    return new Money(0, currency);
  }

  public get decimals(): 2 | 3 {
    return CURRENCY_SPECS[this.currency].decimals;
  }

  public get amount(): number {
    return this.amountMinor / CURRENCY_SPECS[this.currency].minorFactor;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new DomainError(
        "CURRENCY_MISMATCH",
        `Cannot combine ${this.currency} with ${other.currency} without explicit FX conversion.`,
      );
    }
  }

  public add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor + other.amountMinor, this.currency);
  }

  public subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor - other.amountMinor, this.currency);
  }

  public multiply(factor: number): Money {
    if (!Number.isFinite(factor)) {
      throw new DomainError("INVALID_FACTOR", `Factor must be finite, got ${factor}`);
    }
    return new Money(Math.round(this.amountMinor * factor), this.currency);
  }

  /** Split amount cleanly across integer weights without losing a single minor unit. */
  public allocate(weights: readonly number[]): Money[] {
    if (weights.length === 0) {
      throw new DomainError("INVALID_ALLOCATION", "Weights array must not be empty.");
    }
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
      throw new DomainError("INVALID_ALLOCATION", "Total weight must be > 0.");
    }
    const results: number[] = [];
    let remainder = this.amountMinor;
    for (const w of weights) {
      const share = Math.trunc((this.amountMinor * w) / totalWeight);
      results.push(share);
      remainder -= share;
    }
    const step = remainder >= 0 ? 1 : -1;
    let idx = 0;
    while (remainder !== 0) {
      results[idx] = (results[idx] ?? 0) + step;
      remainder -= step;
      idx = (idx + 1) % results.length;
    }
    return results.map((m) => new Money(m, this.currency));
  }

  public convertTo(target: CurrencyCode, fxTable: FxRateTable): Money {
    if (target === this.currency) return this;
    const rate = fxTable.getRate(this.currency, target);
    return Money.fromMajor(this.amount * rate, target);
  }

  public format(): string {
    const spec = CURRENCY_SPECS[this.currency];
    return `${this.amount.toFixed(spec.decimals)} ${spec.code}`;
  }

  public toSnapshot(): MoneySnapshot {
    return {
      amountMinor: this.amountMinor,
      amount: this.amount,
      currency: this.currency,
      decimals: this.decimals,
    };
  }
}
