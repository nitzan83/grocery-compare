import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as handoffGet, OPTIONS as handoffGetOptions } from "../src/app/api/basket-handoff/[token]/route";
import { OPTIONS as handoffPostOptions, POST as handoffPost } from "../src/app/api/basket-handoff/route";
import {
  BASKET_HANDOFF_DIR,
  createBasketHandoff,
  generateBasketHandoffToken,
  getBasketHandoff,
  isValidBasketHandoffToken,
} from "../src/lib/basket-handoff-store";

const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;
const sampleItems = [
  { barcode: "7290000042435", quantity: 1 },
  { barcode: "7290000066318", quantity: 2 },
];

function jsonRequest(url: string, method: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("basket handoff tokens", () => {
  it("accepts generated tokens and rejects path traversal", () => {
    const token = generateBasketHandoffToken();
    expect(isValidBasketHandoffToken(token)).toBe(true);
    expect(isValidBasketHandoffToken("../etc/passwd")).toBe(false);
    expect(isValidBasketHandoffToken("short")).toBe(false);
  });
});

describe("basket handoff HTTP routes", () => {
  beforeEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  afterEach(async () => {
    if (originalBlobToken) process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
    await rm(BASKET_HANDOFF_DIR, { recursive: true, force: true });
  });

  it("creates a 24h handoff from the live catalog and reads it back", async () => {
    const options = handoffPostOptions();
    expect(options.status).toBe(204);
    expect(options.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(handoffGetOptions().headers.get("Access-Control-Allow-Origin")).toBe("*");

    const createdRes = await handoffPost(
      jsonRequest("http://localhost:3000/api/basket-handoff", "POST", {
        storeId: "shufersal",
        items: sampleItems,
      }),
    );
    expect(createdRes.status).toBe(201);
    expect(createdRes.headers.get("Cache-Control")).toBe("no-store");
    expect(createdRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const created = (await createdRes.json()) as {
      token: string;
      url: string;
      expiresAt: string;
      prompt: string;
    };
    expect(isValidBasketHandoffToken(created.token)).toBe(true);
    expect(created.url).toContain(`/api/basket-handoff/${created.token}`);
    expect(created.prompt).toContain("מלא רק את העגלה ואל תבצע תשלום");
    expect(created.prompt).toContain("2 מוצרים");
    expect(created.prompt).toContain("2 items");
    expect(created.prompt).toContain(created.url);
    expect(Date.parse(created.expiresAt)).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);

    const readRes = await handoffGet(new NextRequest(created.url), {
      params: Promise.resolve({ token: created.token }),
    });
    expect(readRes.status).toBe(200);
    expect(readRes.headers.get("Cache-Control")).toBe("no-store");
    expect(readRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const payload = (await readRes.json()) as {
      storeId: string;
      storeName: string;
      items: Array<{ barcode: string; name: string; quantity: number; storeSearchUrl: string; unitPrice: number | null }>;
      totalPrice: number | null;
    };
    expect(payload.storeId).toBe("shufersal");
    expect(payload.storeName).toContain("שופרסל");
    expect(payload.items).toHaveLength(2);
    expect(payload.items[0]?.barcode).toBe("7290000042435");
    expect(payload.items[0]?.name).not.toBe("7290000042435");
    expect(payload.items[0]?.storeSearchUrl).toContain("shufersal.co.il");
    expect(payload.items[1]?.quantity).toBe(2);
    expect(payload.totalPrice).toBeGreaterThan(0);
  }, 20_000);

  it("returns 404 for missing, invalid, and expired tokens", async () => {
    const missing = await handoffGet(new NextRequest("http://localhost:3000/api/basket-handoff/abcdefghijkl"), {
      params: Promise.resolve({ token: "abcdefghijkl" }),
    });
    expect(missing.status).toBe(404);

    const invalid = await handoffGet(new NextRequest("http://localhost:3000/api/basket-handoff/../secret"), {
      params: Promise.resolve({ token: "../secret" }),
    });
    expect(invalid.status).toBe(404);

    const created = await createBasketHandoff({ storeId: "rami-levy", items: sampleItems });
    await mkdir(BASKET_HANDOFF_DIR, { recursive: true });
    await writeFile(
      path.join(BASKET_HANDOFF_DIR, `${created.token}.json`),
      JSON.stringify({
        ...created.handoff,
        expiresAt: "2020-01-01T00:00:00.000Z",
      }),
      "utf8",
    );
    expect(await getBasketHandoff(created.token)).toBeNull();
    const expired = await handoffGet(new NextRequest(created.url), {
      params: Promise.resolve({ token: created.token }),
    });
    expect(expired.status).toBe(404);
  });

  it("rejects an unknown store or empty basket", async () => {
    const badStore = await handoffPost(
      jsonRequest("http://localhost:3000/api/basket-handoff", "POST", {
        storeId: "not-a-store",
        items: sampleItems,
      }),
    );
    expect(badStore.status).toBe(400);

    const empty = await handoffPost(
      jsonRequest("http://localhost:3000/api/basket-handoff", "POST", {
        storeId: "shufersal",
        items: [],
      }),
    );
    expect(empty.status).toBe(400);
  });
});
