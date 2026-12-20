# mena-domain-primitives

[![CI](https://github.com/m0shaban/mena-domain-primitives/actions/workflows/ci.yml/badge.svg)](https://github.com/m0shaban/mena-domain-primitives/actions/workflows/ci.yml)
[![Node 20+](https://img.shields.io/badge/node-20%2B-green.svg)](https://nodejs.org/)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-strict-blue.svg)](tsconfig.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#installation)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![MCP Ready](https://img.shields.io/badge/MCP-stdio%20JSON--RPC%202.0-purple.svg)](#mcp-server)
[![m0shaban/mena-domain-primitives MCP server](https://glama.ai/mcp/servers/m0shaban/mena-domain-primitives/badges/score.svg)](https://glama.ai/mcp/servers/m0shaban/mena-domain-primitives)

**Zero-dependency TypeScript DDD primitives** built for MENA & GCC enterprise software, ERP/CRM integrations, and AI agents — plus a built-in **Model Context Protocol (MCP)** stdio server.

## Why This Exists

Enterprise systems across Egypt and the GCC hit recurring domain bugs that generic Western libraries ignore:

1. **3-Decimal Currencies & Floating-Point Drift** — Kuwait (`KWD`), Bahrain (`BHD`), Oman (`OMR`), and Jordan (`JOD`) use **1,000 minor units (fils/baisa)**, while Egypt (`EGP`), Saudi (`SAR`), and UAE (`AED`) use **100**. `Money` stores exact integer minor units, rejects cross-currency addition without explicit FX, and splits totals via `allocate()` without losing a single fils.
2. **MENA Phone Ambiguity (`05xxxxxxxx`)** — Local `05...` numbers are valid in **both** Saudi Arabia (`+966`) and the UAE (`+971`). `resolveMenaPhone()` handles Eastern Arabic digits (`٠١٠...`), trunk-zero typos (`+20 010...`), and explicitly returns `status: "ambiguous"` instead of silently routing a lead to the wrong country.
3. **Arabic/English Entity Normalization** — `normalizeCompanyName()` and `normalizePersonName()` strip diacritics, unify Alef/Yeh/Teh Marbuta, and strip regional legal suffixes (`ش.م.م`, `ذ.م.م`, `LLC`, `Trading`) and honorifics (`د.`, `م.`, `Eng.`, `Dr.`).
4. **Deterministic B2B Account Deduplication** — `findDuplicateAccounts()` builds canonical keys prioritizing corporate email domains (ignoring `gmail.com`/`outlook.com`), E.164 phones, and inverted-token-index fuzzy matching.

## Installation

```bash
npm install mena-domain-primitives
```

Or from source:

```bash
git clone https://github.com/m0shaban/mena-domain-primitives.git
cd mena-domain-primitives
npm install
npm test
```

## Quick Start

```ts
import {
  FxRateTable,
  Money,
  findDuplicateAccounts,
  normalizeCompanyName,
  resolveMenaPhone,
  resolveMenaRegion,
} from "mena-domain-primitives";

// 1. Exact minor-unit Money (2-decimal & 3-decimal GCC currencies)
const kwd = Money.fromMajor(12.345, "KWD"); // amountMinor = 12345 (3 decimals)
const [a, b, c] = Money.fromMajor(100, "EGP").allocate([1, 1, 1]);
// 33.34 EGP, 33.33 EGP, 33.33 EGP — zero lost piastres!

const fx = new FxRateTable({ "USD->EGP": 49.5 });
const egp = Money.fromMajor(100, "USD").convertTo("EGP", fx); // 4950.00 EGP

// 2. Ambiguity-safe MENA E.164 phone resolution
resolveMenaPhone("٠١٠١٢٣٤٥٦٧٨");          // { status: "resolved", e164: "+201012345678", regionCode: "EG" }
resolveMenaPhone("0501234567");           // { status: "ambiguous", candidates: ["SA", "AE"] }
resolveMenaPhone("0501234567", "SA");     // { status: "resolved", e164: "+966501234567", regionCode: "SA" }

// 3. Arabic/English company & region normalization
normalizeCompanyName("شركة النيل للتجارة ش.م.م"); // "النيل"
resolveMenaRegion("الرياض")?.code;                  // "SA"

// 4. B2B account deduplication
const dups = findDuplicateAccounts([
  { id: "1", companyName: "Nile Delta Trading LLC", email: "sales@niledelta.eg" },
  { id: "2", companyName: "شركة النيل دلتا", email: "info@niledelta.eg" },
]);
// [{ primaryId: "1", duplicateId: "2", matchBasis: "account_key", accountKey: "dom:niledelta.eg" }]
```

## MCP Server

Exposes 5 tools over zero-dependency JSON-RPC 2.0 `stdio` (`normalize_mena_text`, `resolve_mena_phone`, `convert_mena_money`, `resolve_mena_region`, `deduplicate_accounts`):

```json
{
  "mcpServers": {
    "mena-domain-primitives": {
      "command": "mena-domain-primitives-mcp"
    }
  }
}
```

## Enterprise & Commercial Support

Built by **Mohamed Shaban** at [Nisronix](https://nisronix.com).  
Need custom MENA ERP/CRM integration, deterministic pricing engines, or enterprise AI automation? Contact `m.shaban@nisronix.com`.
