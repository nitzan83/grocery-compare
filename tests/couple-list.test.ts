import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyCoupleListOp,
  COUPLE_LIST_DIR,
  createCoupleList,
  generateCoupleListToken,
  getCoupleList,
  isValidCoupleListToken,
  patchCoupleList,
  type CoupleList,
} from "../src/lib/couple-list-store";

const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;

function sampleList(): CoupleList {
  const stamp = "2026-12-20T12:00:00.000Z";
  return {
    token: "abcdefghijkl",
    title: "הקניות שלנו",
    version: 1,
    createdAt: stamp,
    updatedAt: stamp,
    items: [],
  };
}

describe("couple list tokens", () => {
  it("accepts generated base64url tokens and rejects path traversal or short ids", () => {
    const token = generateCoupleListToken();
    expect(token).toMatch(/^[a-zA-Z0-9_-]{12,48}$/);
    expect(isValidCoupleListToken(token)).toBe(true);
    expect(isValidCoupleListToken("short")).toBe(false);
    expect(isValidCoupleListToken("../etc/passwd")).toBe(false);
    expect(isValidCoupleListToken("abc/defghijkl")).toBe(false);
    expect(isValidCoupleListToken("token.with.dots")).toBe(false);
    expect(isValidCoupleListToken("a".repeat(49))).toBe(false);
  });
});

describe("couple list atomic operations", () => {
  it("adds items and bumps quantity for the same unchecked barcode or name", () => {
    let list = applyCoupleListOp(sampleList(), {
      op: "add",
      item: { barcode: "7290000042015", name: "חלב 3%", quantity: 1, addedBy: "ניצן" },
    });
    list = applyCoupleListOp(list, {
      op: "add",
      item: { barcode: "7290000042015", name: "חלב 3%", quantity: 2, addedBy: "דנה" },
    });
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.quantity).toBe(3);
    expect(list.items[0]?.addedBy).toBe("ניצן");
    expect(list.version).toBe(3);

    list = applyCoupleListOp(list, {
      op: "add",
      item: { name: "אבוקדו", quantity: 1, addedBy: "ניצן" },
    });
    list = applyCoupleListOp(list, {
      op: "add",
      item: { name: "אבוקדו", quantity: 1, addedBy: "דנה" },
    });
    expect(list.items.filter((item) => item.name === "אבוקדו")).toHaveLength(1);
    expect(list.items.find((item) => item.name === "אבוקדו")?.quantity).toBe(2);
  });

  it("checks items off, updates quantity, and clears checked rows", () => {
    let list = applyCoupleListOp(sampleList(), {
      op: "add",
      item: { name: "ביצים L", quantity: 1 },
    });
    const id = list.items[0]!.id;
    list = applyCoupleListOp(list, { op: "update", id, checked: true });
    expect(list.items[0]?.checked).toBe(true);

    list = applyCoupleListOp(list, { op: "update", id, checked: false, quantity: 4 });
    expect(list.items[0]?.checked).toBe(false);
    expect(list.items[0]?.quantity).toBe(4);

    list = applyCoupleListOp(list, { op: "update", id, checked: true });
    list = applyCoupleListOp(list, { op: "clear-checked" });
    expect(list.items).toHaveLength(0);
  });

  it("renames the list and merges basket items without dropping existing rows", () => {
    let list = applyCoupleListOp(sampleList(), {
      op: "add",
      item: { name: "בננות", quantity: 1, addedBy: "ניצן" },
    });
    list = applyCoupleListOp(list, { op: "rename", title: "שישי בבית" });
    expect(list.title).toBe("שישי בבית");

    list = applyCoupleListOp(list, {
      op: "sync-from-basket",
      items: [
        { barcode: "7290000042015", name: "חלב 3%", qty: 2 },
        { name: "בננות", quantity: 1 },
      ],
      addedBy: "דנה",
    });
    expect(list.items.some((item) => item.barcode === "7290000042015" && item.quantity === 2)).toBe(
      true,
    );
    expect(list.items.find((item) => item.name === "בננות")?.quantity).toBe(2);
  });
});

describe("couple list local store concurrency", () => {
  beforeEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  afterEach(async () => {
    if (originalBlobToken) process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
    await rm(COUPLE_LIST_DIR, { recursive: true, force: true });
    await mkdtemp(path.join(os.tmpdir(), "gc-couple-lists-"));
  });

  it("keeps both partners' additions when they patch at the same time", async () => {
    const created = await createCoupleList({ title: "הקניות שלנו" });
    expect(isValidCoupleListToken(created.token)).toBe(true);

    await Promise.all([
      patchCoupleList(created.token, {
        op: "add",
        item: { name: "חלב", quantity: 1, addedBy: "ניצן" },
      }),
      patchCoupleList(created.token, {
        op: "add",
        item: { name: "ביצים", quantity: 1, addedBy: "דנה" },
      }),
    ]);

    const merged = await getCoupleList(created.token);
    const names = merged?.items.map((item) => item.name).sort() ?? [];
    expect(names).toEqual(["ביצים", "חלב"]);
    expect(merged?.version).toBeGreaterThanOrEqual(3);
    expect(merged?.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("rejects invalid tokens before touching storage", async () => {
    await expect(getCoupleList("../secret-list")).rejects.toMatchObject({ status: 400 });
    await expect(
      patchCoupleList("nope", { op: "add", item: { name: "חלב", quantity: 1 } }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
