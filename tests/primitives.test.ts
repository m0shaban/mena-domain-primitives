import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DomainError,
  FxRateTable,
  Money,
  computeAccountKey,
  findDuplicateAccounts,
  normalizeCompanyName,
  normalizePersonName,
  resolveMenaPhone,
  resolveMenaRegion,
  toWesternDigits,
} from "../src/index.js";
import { handleJsonRpcMessage } from "../src/mcpServer.js";

describe("Text normalization", () => {
  it("normalizes Arabic-Indic digits, legal suffixes, and honorifics", () => {
    assert.equal(toWesternDigits("٠١٢٣٤٥٦٧٨٩"), "0123456789");
    assert.equal(normalizeCompanyName("شركة النيل للتجارة ش.م.م"), "النيل");
    assert.equal(normalizeCompanyName("Delta Logistics Holding LLC"), "delta logistics");
    assert.equal(normalizePersonName("م. أحمد علي"), "احمد علي");
    assert.equal(normalizePersonName("Dr. Eng. Sara Hassan"), "sara hassan");
  });
});

describe("Money Value Object (2-decimal & 3-decimal GCC)", () => {
  it("preserves exact integer minor units and rejects cross-currency arithmetic", () => {
    const kwd = Money.fromMajor(12.345, "KWD");
    assert.equal(kwd.amountMinor, 12345);
    assert.equal(kwd.format(), "12.345 KWD");

    const egp = Money.fromMajor(100, "EGP");
    assert.throws(() => egp.add(kwd), DomainError);

    const parts = egp.allocate([1, 1, 1]);
    assert.equal(
      parts.reduce((acc, p) => acc + p.amountMinor, 0),
      10000,
    );
    assert.deepEqual(
      parts.map((p) => p.amountMinor),
      [3334, 3333, 3333],
    );

    const fx = new FxRateTable({ "USD->EGP": 49.5 });
    const converted = Money.fromMajor(100, "USD").convertTo("EGP", fx);
    assert.equal(converted.format(), "4950.00 EGP");
  });
});

describe("MENA GeoRegion & ambiguity-safe E.164 PhoneNumber", () => {
  it("resolves Arabic/English regions and flags ambiguous 05 numbers without regionHint", () => {
    assert.equal(resolveMenaRegion("الرياض")?.code, "SA");
    assert.equal(resolveMenaRegion("القاهرة")?.defaultCurrency, "EGP");
    assert.equal(resolveMenaRegion("Kuwait")?.callingCode, "965");

    const eg = resolveMenaPhone("٠١٠١٢٣٤٥٦٧٨");
    assert.equal(eg.status, "resolved");
    assert.equal(eg.e164, "+201012345678");
    assert.equal(eg.regionCode, "EG");

    const egTrunkTypo = resolveMenaPhone("+20 011 2233 4455");
    assert.equal(egTrunkTypo.status, "resolved");
    assert.equal(egTrunkTypo.e164, "+201122334455");

    const ambig = resolveMenaPhone("0501234567");
    assert.equal(ambig.status, "ambiguous");
    assert.deepEqual(ambig.candidates, ["SA", "AE"]);

    const sa = resolveMenaPhone("0501234567", "SA");
    assert.equal(sa.status, "resolved");
    assert.equal(sa.e164, "+966501234567");

    assert.equal(resolveMenaPhone("N/A").status, "invalid");
    // Goldfish regression tests: truncated trunk-zero, +010 fallthrough, all-zero, and valid landlines
    assert.equal(resolveMenaPhone("+20 0101234567").status, "invalid");
    assert.equal(resolveMenaPhone("+01012345678").status, "invalid");
    assert.equal(resolveMenaPhone("00000000", "KW").status, "invalid");
    assert.equal(resolveMenaPhone("+971 4 333 4444").e164, "+97143334444");
    assert.equal(resolveMenaPhone("+20 2 2735 1234").e164, "+20227351234");
  });
});

describe("AccountDeduplicator", () => {
  it("deduplicates by corporate domain, E.164 phone, and fuzzy company name while ignoring Gmail", () => {
    const gmailKey = computeAccountKey({ companyName: "Atlas Co", email: "owner@gmail.com" });
    assert.equal(gmailKey.matchBasis, "company_name");

    const dups = findDuplicateAccounts([
      { id: "1", companyName: "Nile Delta Trading LLC", email: "sales@niledelta.eg" },
      { id: "2", companyName: "شركة النيل دلتا", email: "info@niledelta.eg" },
      { id: "3", companyName: "Red Sea Logistics Group", phone: "01099887766" },
      { id: "4", companyName: "Red Sea Logistics", phone: "+201099887766" },
      { id: "5", companyName: "Cairo Precision Systems LLC" },
      { id: "6", companyName: "Cairo Precision System" },
    ]);

    assert.equal(dups.length, 3);
    assert.equal(dups[0]?.matchBasis, "account_key");
    assert.equal(dups[1]?.accountKey, "tel:+201099887766");
    assert.equal(dups[2]?.matchBasis, "token_fuzzy");
  });
});

describe("MCP JSON-RPC 2.0 server", () => {
  it("handles initialize, tools/list, and tools/call", () => {
    const init = handleJsonRpcMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    assert.ok(init && (init.result as { serverInfo: { name: string } }).serverInfo.name === "mena-domain-primitives");

    const list = handleJsonRpcMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.ok(list && (list.result as { tools: unknown[] }).tools.length === 5);

    const call = handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "resolve_mena_phone", arguments: { phone: "0501234567", regionHint: "AE" } },
    });
    const res = call?.result as { isError: boolean; content: Array<{ text: string }> };
    assert.equal(res.isError, false);
    const parsed = JSON.parse(res.content[0]!.text) as { e164: string };
    assert.equal(parsed.e164, "+971501234567");
  });
});
