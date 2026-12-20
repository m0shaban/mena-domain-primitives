#!/usr/bin/env node
/**
 * Zero-dependency Model Context Protocol (MCP) stdio server for mena-domain-primitives.
 */

import * as readline from "node:readline";
import { pathToFileURL } from "node:url";
import { findDuplicateAccounts, type AccountInput } from "./dedup.js";
import { resolveMenaRegion, type MenaRegionCode } from "./geo.js";
import { FxRateTable, Money, parseCurrencyCode } from "./money.js";
import { resolveMenaPhone } from "./phone.js";
import { normalizeCompanyName, normalizePersonName, normalizeText } from "./text.js";

const VERSION = "0.1.0";
const MCP_PROTOCOL_VERSION = "2024-11-05";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export const TOOLS = [
  {
    name: "normalize_mena_text",
    description:
      "Normalize Arabic/English text, company names (stripping LLC/ش.م.م legal suffixes), or person names (stripping Dr./Eng./د./م. honorifics).",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        mode: { type: "string", enum: ["general", "company", "person"], default: "general" },
      },
      required: ["text"],
    },
  },
  {
    name: "resolve_mena_phone",
    description:
      "Resolve Arabic/Western phone strings into canonical E.164 with MENA ambiguity safety (refuses to silently guess 05... between SA +966 and AE +971 without regionHint).",
    inputSchema: {
      type: "object",
      properties: {
        phone: { type: "string" },
        regionHint: { type: "string", enum: ["EG", "SA", "AE", "KW", "QA", "BH", "OM", "JO"] },
      },
      required: ["phone"],
    },
  },
  {
    name: "convert_mena_money",
    description:
      "Convert an amount using exact integer minor-unit arithmetic (supporting 2-decimal EGP/SAR/AED/USD and 3-decimal KWD/BHD/OMR/JOD).",
    inputSchema: {
      type: "object",
      properties: {
        amount: { type: "number" },
        from: { type: "string" },
        to: { type: "string" },
        rate: { type: "number", description: "Explicit FX rate for from->to (required when from != to)." },
      },
      required: ["amount", "from", "to"],
    },
  },
  {
    name: "resolve_mena_region",
    description: "Resolve Arabic/English MENA/GCC country or major city labels into canonical GeoRegion metadata.",
    inputSchema: {
      type: "object",
      properties: { label: { type: "string" } },
      required: ["label"],
    },
  },
  {
    name: "deduplicate_accounts",
    description:
      "Detect exact corporate-domain/E.164-phone duplicates and fuzzy company-name duplicates across B2B accounts.",
    inputSchema: {
      type: "object",
      properties: {
        accounts: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              companyName: { type: "string" },
              email: { type: "string" },
              phone: { type: "string" },
              regionHint: { type: "string" },
            },
            required: ["id", "companyName"],
          },
        },
        fuzzyThreshold: { type: "number", default: 0.86 },
      },
      required: ["accounts"],
    },
  },
];

function callTool(name: string, args: Record<string, unknown>): unknown {
  if (name === "normalize_mena_text") {
    const text = String(args["text"] ?? "");
    const mode = String(args["mode"] ?? "general");
    const normalized =
      mode === "company"
        ? normalizeCompanyName(text)
        : mode === "person"
          ? normalizePersonName(text)
          : normalizeText(text);
    return { mode, normalized };
  }

  if (name === "resolve_mena_phone") {
    const hint = typeof args["regionHint"] === "string" ? (args["regionHint"] as MenaRegionCode) : undefined;
    return resolveMenaPhone(String(args["phone"] ?? ""), hint);
  }

  if (name === "convert_mena_money") {
    const from = parseCurrencyCode(String(args["from"] ?? ""));
    const to = parseCurrencyCode(String(args["to"] ?? ""));
    const money = Money.fromMajor(Number(args["amount"]), from);
    if (from === to) {
      return { formatted: money.format(), snapshot: money.toSnapshot() };
    }
    const rate = Number(args["rate"]);
    const fx = new FxRateTable({ [`${from}->${to}`]: rate });
    const converted = money.convertTo(to, fx);
    return { formatted: converted.format(), snapshot: converted.toSnapshot() };
  }

  if (name === "resolve_mena_region") {
    return { region: resolveMenaRegion(String(args["label"] ?? "")) };
  }

  if (name === "deduplicate_accounts") {
    const accounts = (args["accounts"] as AccountInput[]) ?? [];
    const fuzzyThreshold = typeof args["fuzzyThreshold"] === "number" ? args["fuzzyThreshold"] : 0.86;
    const matches = findDuplicateAccounts(accounts, { fuzzyThreshold });
    return { count: matches.length, matches };
  }

  throw new Error(`Unknown tool: ${name}`);
}

export function handleJsonRpcMessage(msg: JsonRpcRequest): JsonRpcResponse | null {
  const id = msg.id ?? null;
  const method = msg.method ?? "";
  const params = msg.params ?? {};

  if (msg.id === undefined && method.startsWith("notifications/")) {
    return null;
  }

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "mena-domain-primitives", version: VERSION },
      },
    };
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }

  if (method === "tools/call") {
    const toolName = String(params["name"] ?? "");
    const args = (params["arguments"] as Record<string, unknown> | undefined) ?? {};
    try {
      const payload = callTool(toolName, args);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload) }],
          isError: false,
        },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

export function serveStdio(): void {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (rawLine) => {
    const line = rawLine.replace(/^\uFEFF/, "").trim();
    if (!line) return;
    try {
      const req = JSON.parse(line) as JsonRpcRequest;
      const resp = handleJsonRpcMessage(req);
      if (resp !== null) {
        process.stdout.write(`${JSON.stringify(resp)}\n`);
      }
    } catch (err) {
      const errResp: JsonRpcResponse = {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : String(err)}` },
      };
      process.stdout.write(`${JSON.stringify(errResp)}\n`);
    }
  });
}

const isEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  serveStdio();
}
