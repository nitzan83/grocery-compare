import {
  getBasketHandoff,
  publicBasketHandoffPayload,
} from "./basket-handoff-store";
import { compareBasket, type ComparedLine, type StoreComparison } from "./compare";
import { loadDataset } from "./dataset";
import { lookupDeliverySlots } from "./delivery-slots/lookup";
import { minOrderGap } from "./min-order";
import { MCP_ENDPOINT_URL, PUBLIC_APP_ORIGIN } from "./public-app";
import { searchProducts } from "./search";

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_NAME = "grocery-compare";
export const MCP_SERVER_VERSION = "0.1.0";

export const MCP_TOOLS = [
  {
    name: "search_products",
    description:
      "Search the live Israeli grocery catalog by Hebrew name, brand, or barcode. Returns barcodes, Hebrew names, brand, unit/weight, and the price range across chains.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Hebrew product name, brand, or barcode" },
        limit: { type: "number", description: "Max results, 1-20. Default 10." },
      },
      required: ["query"],
    },
  },
  {
    name: "compare_basket",
    description:
      "Compare a basket across all live Israeli online chains using official Price Transparency prices. Returns ranked stores with true totals (items after promos + delivery fee), minimum-order gap, missing items, and data freshness timestamps.",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          description: "Basket lines matched only by barcode",
          items: {
            type: "object",
            properties: {
              barcode: { type: "string" },
              quantity: { type: "number" },
              qty: { type: "number" },
            },
            required: ["barcode"],
          },
        },
        includeSubstitutes: {
          type: "boolean",
          description: "When true, include strict substitute suggestions for missing items.",
        },
      },
      required: ["items"],
    },
  },
  {
    name: "check_delivery_slots",
    description:
      "Check live delivery coverage and next slots for Israeli grocery chains at a city/street address. Does not invent times.",
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string", description: "Israeli city name" },
        street: { type: "string", description: "Optional street name" },
      },
      required: ["city"],
    },
  },
  {
    name: "get_basket_handoff",
    description:
      "Fetch a 24-hour basket handoff created in the Grocery Compare UI. Returns the exact store, barcodes, quantities, Hebrew names, and direct store search URLs. Fill the cart only — never checkout or pay without the user.",
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "Handoff token from /api/basket-handoff/<token>" },
      },
      required: ["token"],
    },
  },
] as const;

export type JsonRpcId = string | number | null;

export type JsonRpcSuccess = {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result: unknown;
};

export type JsonRpcFailure = {
  jsonrpc: "2.0";
  id: JsonRpcId;
  error: { code: number; message: string; data?: unknown };
};

export type McpHandleResult =
  | { kind: "notification" }
  | { kind: "response"; body: JsonRpcSuccess | JsonRpcFailure };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcFailure {
  return { jsonrpc: "2.0", id, error: data === undefined ? { code, message } : { code, message, data } };
}

function rpcResult(id: JsonRpcId, result: unknown): JsonRpcSuccess {
  return { jsonrpc: "2.0", id, result };
}

function toolText(payload: unknown, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError,
  };
}

function clampLimit(value: unknown, fallback = 10): number {
  const limit = Math.round(Number(value));
  if (!Number.isFinite(limit)) return fallback;
  return Math.min(20, Math.max(1, limit));
}

function priceRange(barcode: string): { lowestPrice: number | null; highestPrice: number | null } {
  const data = loadDataset();
  let lowest: number | null = null;
  let highest: number | null = null;
  for (const storePrices of Object.values(data.prices.prices)) {
    const row = storePrices[barcode];
    if (!row) continue;
    lowest = lowest == null ? row[0] : Math.min(lowest, row[0]);
    highest = highest == null ? row[0] : Math.max(highest, row[0]);
  }
  return { lowestPrice: lowest, highestPrice: highest };
}

function parseCompareItems(raw: unknown): Array<{ barcode: string; qty: number }> {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error("items required");
  }
  if (raw.length > 80) throw new Error("basket too large");
  const items: Array<{ barcode: string; qty: number }> = [];
  for (const row of raw) {
    if (!isRecord(row) || typeof row.barcode !== "string" || !row.barcode.trim()) {
      throw new Error("invalid items");
    }
    const qty = Math.min(99, Math.max(1, Math.floor(Number(row.quantity ?? row.qty) || 1)));
    items.push({ barcode: row.barcode.trim().slice(0, 64), qty });
  }
  return items;
}

function slimLine(line: ComparedLine, includeSubstitutes: boolean) {
  return {
    barcode: line.barcode,
    name: line.name,
    qty: line.qty,
    found: line.found,
    payableUnit: line.payableUnit,
    payableTotal: line.payableTotal,
    promoDescription: line.promoDescription,
    clubPromoDescription: line.clubPromoDescription,
    unitPriceText: line.unitPriceText,
    substitutes: includeSubstitutes ? line.substitutes : undefined,
    swapCandidate: includeSubstitutes ? line.swapCandidate : undefined,
  };
}

function slimStore(store: StoreComparison, includeSubstitutes: boolean, syncedAt: string | null) {
  return {
    storeId: store.storeId,
    nameHe: store.nameHe,
    available: store.available,
    coverage: store.coverage,
    basketSize: store.basketSize,
    fullCoverage: store.fullCoverage,
    coverageLabel: `${store.coverage}/${store.basketSize} מוצרים נמצאו`,
    itemsSubtotal: store.itemsSubtotal,
    regularSubtotal: store.regularSubtotal,
    promoSavings: store.promoSavings,
    deliveryFee: store.deliveryFee,
    deliveryFeeStatus: store.deliveryFeeStatus,
    minOrder: store.minOrder,
    minOrderGap: minOrderGap(store.minOrder, store.itemsSubtotal),
    belowMinOrder: store.belowMinOrder,
    total: store.total,
    cheapestComplete: store.cheapestComplete,
    missing: store.missing,
    lines: includeSubstitutes ? store.lines.map((line) => slimLine(line, true)) : undefined,
    substitutes: includeSubstitutes
      ? store.lines
          .filter((line) => !line.found)
          .map((line) => ({ barcode: line.barcode, name: line.name, substitutes: line.substitutes }))
      : undefined,
    syncedAt,
    priceHistory: store.priceHistory,
  };
}

async function callTool(name: string, args: Record<string, unknown>) {
  if (name === "search_products") {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (query.length < 2) throw new Error("query must be at least 2 characters");
    if (query.length > 80) throw new Error("query too long");
    const hits = searchProducts(query, clampLimit(args.limit)).map((hit) => ({
      ...hit,
      ...priceRange(hit.barcode),
      brand: hit.manufacturer,
    }));
    return toolText({
      query,
      count: hits.length,
      updatedAt: loadDataset().catalog.updatedAt,
      results: hits,
    });
  }

  if (name === "compare_basket") {
    const items = parseCompareItems(args.items);
    const includeSubstitutes = args.includeSubstitutes === true;
    const comparison = compareBasket(items);
    const status = loadDataset().status;
    return toolText({
      updatedAt: comparison.updatedAt,
      snapshotCount: comparison.snapshotCount,
      itemCount: items.length,
      stores: comparison.stores.map((store) =>
        slimStore(
          store,
          includeSubstitutes,
          status.stores.find((row) => row.storeId === store.storeId)?.syncedAt || comparison.updatedAt,
        ),
      ),
    });
  }

  if (name === "check_delivery_slots") {
    const city = typeof args.city === "string" ? args.city.trim() : "";
    if (!city) throw new Error("city is required");
    if (city.length > 80) throw new Error("city too long");
    const street = typeof args.street === "string" ? args.street.trim() : undefined;
    const result = await lookupDeliverySlots({ city, street });
    return toolText(result);
  }

  if (name === "get_basket_handoff") {
    const token = typeof args.token === "string" ? args.token.trim() : "";
    if (!token) throw new Error("token required");
    const handoff = await getBasketHandoff(token);
    if (!handoff) {
      return toolText(
        {
          error: "handoff not found or expired",
          instruction: "Fill the cart only. Never checkout or pay without the user.",
        },
        true,
      );
    }
    return toolText({
      ...publicBasketHandoffPayload(handoff),
      instruction:
        "Fill the cart only with these barcodes and quantities. Never checkout or pay without the user.",
      instructionHe: "מלא רק את העגלה לפי הברקודים והכמויות. אל תבצע תשלום בלי המשתמש.",
    });
  }

  throw new Error(`unknown tool: ${name}`);
}

export function mcpDiscoveryDocument() {
  return {
    name: MCP_SERVER_NAME,
    protocolVersion: MCP_PROTOCOL_VERSION,
    transport: "streamable-http",
    endpoint: MCP_ENDPOINT_URL,
    origin: PUBLIC_APP_ORIGIN,
    tools: MCP_TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description,
    })),
    setup: {
      claude: `Add a remote MCP server with URL ${MCP_ENDPOINT_URL}`,
      chatgpt: `Add a custom connector / MCP server pointing at ${MCP_ENDPOINT_URL}`,
      grok: `Connect Grok Bot or any MCP client to ${MCP_ENDPOINT_URL}`,
    },
    notes: [
      "POST JSON-RPC 2.0 to this endpoint: initialize, tools/list, tools/call.",
      "Basket handoffs live 24 hours at /api/basket-handoff/<token>.",
      "Fill carts only. Never checkout or pay without the user.",
    ],
  };
}

export async function handleMcpMessage(message: unknown): Promise<McpHandleResult> {
  if (!isRecord(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    const id = isRecord(message) && (typeof message.id === "string" || typeof message.id === "number" || message.id === null)
      ? (message.id as JsonRpcId)
      : null;
    return { kind: "response", body: rpcError(id, -32600, "Invalid Request") };
  }

  const method = message.method;
  const hasId = Object.prototype.hasOwnProperty.call(message, "id");
  const id: JsonRpcId =
    typeof message.id === "string" || typeof message.id === "number" || message.id === null
      ? message.id
      : null;
  const params = isRecord(message.params) ? message.params : {};

  if (!hasId || method.startsWith("notifications/")) {
    return { kind: "notification" };
  }

  if (method === "initialize") {
    return {
      kind: "response",
      body: rpcResult(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
        instructions:
          "Israeli grocery comparison MCP. Use search_products, compare_basket, check_delivery_slots, and get_basket_handoff. Fill carts only — never checkout or pay without the user.",
      }),
    };
  }

  if (method === "ping") {
    return { kind: "response", body: rpcResult(id, {}) };
  }

  if (method === "tools/list") {
    return { kind: "response", body: rpcResult(id, { tools: MCP_TOOLS }) };
  }

  if (method === "tools/call") {
    const name = typeof params.name === "string" ? params.name : "";
    const args = isRecord(params.arguments) ? params.arguments : {};
    if (!name) {
      return { kind: "response", body: rpcError(id, -32602, "Invalid params", "tool name required") };
    }
    if (!MCP_TOOLS.some((tool) => tool.name === name)) {
      return { kind: "response", body: rpcError(id, -32602, "Unknown tool", name) };
    }
    try {
      const result = await callTool(name, args);
      return { kind: "response", body: rpcResult(id, result) };
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "tool failed";
      return { kind: "response", body: rpcResult(id, toolText({ error: messageText }, true)) };
    }
  }

  return { kind: "response", body: rpcError(id, -32601, "Method not found", method) };
}

export async function handleMcpPayload(payload: unknown): Promise<McpHandleResult | { kind: "batch"; body: unknown[] }> {
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return { kind: "response", body: rpcError(null, -32600, "Invalid Request") };
    }
    const responses: unknown[] = [];
    let sawRequest = false;
    for (const entry of payload) {
      const handled = await handleMcpMessage(entry);
      if (handled.kind === "response") {
        sawRequest = true;
        responses.push(handled.body);
      }
    }
    if (!sawRequest) return { kind: "notification" };
    return { kind: "batch", body: responses };
  }
  return handleMcpMessage(payload);
}
