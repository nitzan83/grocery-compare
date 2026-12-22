import { rm } from "node:fs/promises";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as handoffPost } from "../src/app/api/basket-handoff/route";
import { GET as mcpGet, OPTIONS as mcpOptions, POST as mcpPost } from "../src/app/api/mcp/route";
import { BASKET_HANDOFF_DIR } from "../src/lib/basket-handoff-store";
import { MCP_ENDPOINT_URL } from "../src/lib/public-app";

const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;

function rpcRequest(body: unknown) {
  return new NextRequest("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
}

describe("MCP HTTP endpoint", () => {
  beforeEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  afterEach(async () => {
    if (originalBlobToken) process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
    await rm(BASKET_HANDOFF_DIR, { recursive: true, force: true });
  });

  it("returns discovery JSON and CORS preflight headers", async () => {
    const options = mcpOptions();
    expect(options.status).toBe(204);
    expect(options.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const discovery = await mcpGet(new NextRequest("http://localhost:3000/api/mcp"));
    expect(discovery.status).toBe(200);
    expect(discovery.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const body = (await discovery.json()) as {
      name: string;
      protocolVersion: string;
      endpoint: string;
      tools: Array<{ name: string }>;
    };
    expect(body.name).toBe("grocery-compare");
    expect(body.protocolVersion).toBe("2025-03-26");
    expect(body.endpoint).toBe(MCP_ENDPOINT_URL);
    expect(body.tools.map((tool) => tool.name)).toEqual([
      "search_products",
      "compare_basket",
      "check_delivery_slots",
      "get_basket_handoff",
    ]);
  });

  it("handles initialize, tools/list, and notifications", async () => {
    const initialized = await mcpPost(
      rpcRequest({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test-client", version: "0.0.1" },
        },
      }),
    );
    expect(initialized.status).toBe(200);
    const initBody = (await initialized.json()) as {
      result: { protocolVersion: string; serverInfo: { name: string }; capabilities: { tools: unknown } };
    };
    expect(initBody.result.protocolVersion).toBe("2025-03-26");
    expect(initBody.result.serverInfo.name).toBe("grocery-compare");
    expect(initBody.result.capabilities.tools).toBeTruthy();

    const note = await mcpPost(
      rpcRequest({
        jsonrpc: "2.0",
        method: "notifications/initialized",
      }),
    );
    expect(note.status).toBe(202);

    const listed = await mcpPost(rpcRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
    const listBody = (await listed.json()) as { result: { tools: Array<{ name: string }> } };
    expect(listBody.result.tools.map((tool) => tool.name)).toContain("compare_basket");
  });

  it("calls search_products and compare_basket against the live catalog", async () => {
    const searchRes = await mcpPost(
      rpcRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "search_products", arguments: { query: "חלב", limit: 5 } },
      }),
    );
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: { results: Array<{ barcode: string; name: string; lowestPrice: number | null; highestPrice: number | null }> };
      };
    };
    expect(searchBody.result.isError).toBe(false);
    expect(searchBody.result.structuredContent.results.length).toBeGreaterThan(0);
    expect(searchBody.result.structuredContent.results[0]?.barcode).toMatch(/^\d+$/);
    expect(searchBody.result.structuredContent.results[0]?.name).toBeTruthy();

    const compareRes = await mcpPost(
      rpcRequest({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "compare_basket",
          arguments: {
            items: [
              { barcode: "7290000042435", quantity: 1 },
              { barcode: "7290000066318", quantity: 1 },
            ],
          },
        },
      }),
    );
    const compareBody = (await compareRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: {
          updatedAt: string;
          stores: Array<{
            storeId: string;
            total: number | null;
            coverageLabel: string;
            missing: unknown[];
            syncedAt: string;
            minOrderGap: number | null;
          }>;
        };
      };
    };
    expect(compareBody.result.isError).toBe(false);
    expect(compareBody.result.structuredContent.stores.length).toBe(10);
    expect(compareBody.result.structuredContent.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const ranked = compareBody.result.structuredContent.stores.find((store) => store.total != null);
    expect(ranked?.coverageLabel).toMatch(/\d+\/\d+ מוצרים נמצאו/);
    expect(ranked?.syncedAt).toBeTruthy();
  }, 20_000);

  it("returns a saved basket handoff and a JSON-RPC error for unknown methods", async () => {
    const createdRes = await handoffPost(
      new NextRequest("http://localhost:3000/api/basket-handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: "carrefour",
          items: [{ barcode: "7290000042435", quantity: 1 }],
        }),
      }),
    );
    const created = (await createdRes.json()) as { token: string };

    const handoffRes = await mcpPost(
      rpcRequest({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "get_basket_handoff", arguments: { token: created.token } },
      }),
    );
    const handoffBody = (await handoffRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: {
          storeId: string;
          items: Array<{ barcode: string; storeSearchUrl: string }>;
          instruction: string;
        };
      };
    };
    expect(handoffBody.result.isError).toBe(false);
    expect(handoffBody.result.structuredContent.storeId).toBe("carrefour");
    expect(handoffBody.result.structuredContent.items[0]?.barcode).toBe("7290000042435");
    expect(handoffBody.result.structuredContent.items[0]?.storeSearchUrl).toContain("carrefour.co.il");
    expect(handoffBody.result.structuredContent.instruction).toMatch(/never checkout or pay/i);

    const unknown = await mcpPost(
      rpcRequest({
        jsonrpc: "2.0",
        id: 6,
        method: "resources/list",
      }),
    );
    const unknownBody = (await unknown.json()) as { error: { code: number; message: string } };
    expect(unknownBody.error.code).toBe(-32601);
    expect(unknownBody.error.message).toMatch(/method not found/i);
  }, 20_000);
});
