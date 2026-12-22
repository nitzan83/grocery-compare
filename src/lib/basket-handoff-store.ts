import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { get, put } from "@vercel/blob";
import { compareBasket } from "./compare";
import { loadDataset } from "./dataset";
import {
  isFillableStoreId,
  storeSearchUrl,
} from "./fill-cart";
import { getStore, STORES } from "./stores";
import { isValidBasketHandoffToken } from "./basket-handoff-token";
import { MCP_ENDPOINT_URL, basketHandoffUrl } from "./public-app";

export { BASKET_HANDOFF_TOKEN_RE, isValidBasketHandoffToken } from "./basket-handoff-token";

export const BASKET_HANDOFF_DIR = "/tmp/gc-basket-handoff";
export const BASKET_HANDOFF_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 80;
const MAX_QTY = 99;
const MAX_BARCODE = 64;
const MAX_NAME = 200;

export type BasketHandoffItem = {
  barcode: string;
  name: string;
  quantity: number;
  unitPrice: number | null;
  storeSearchUrl: string;
};

export type BasketHandoff = {
  token: string;
  storeId: string;
  storeName: string;
  deliveryFee: number | null;
  minimumOrder: number | null;
  totalPrice: number | null;
  items: BasketHandoffItem[];
  createdAt: string;
  expiresAt: string;
};

export type BasketHandoffCreateResult = {
  token: string;
  url: string;
  expiresAt: string;
  prompt: string;
  handoff: BasketHandoff;
};

export class BasketHandoffError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "BasketHandoffError";
    this.status = status;
  }
}

function nowIso(now = Date.now()): string {
  return new Date(now).toISOString();
}

function blobStoreEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function generateBasketHandoffToken(): string {
  return randomBytes(16).toString("base64url");
}

export function basketHandoffBlobKey(token: string): string {
  if (!isValidBasketHandoffToken(token)) {
    throw new BasketHandoffError("invalid token", 400);
  }
  return `basket-handoff/${token}.json`;
}

function localPath(token: string): string {
  if (!isValidBasketHandoffToken(token)) {
    throw new BasketHandoffError("invalid token", 400);
  }
  return path.join(BASKET_HANDOFF_DIR, `${token}.json`);
}

function cleanBarcode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const barcode = value.replace(/\s+/g, "").trim().slice(0, MAX_BARCODE);
  return barcode || null;
}

function clampQty(value: unknown): number {
  const qty = Math.round(Number(value));
  if (!Number.isFinite(qty)) return 1;
  return Math.min(MAX_QTY, Math.max(1, qty));
}

function catalogName(barcode: string): string | null {
  const product = loadDataset().catalog.products[barcode];
  return product?.n?.trim() || null;
}

export function handoffStoreSearchUrl(storeId: string, barcode: string): string {
  if (isFillableStoreId(storeId)) return storeSearchUrl(storeId, barcode);
  const store = getStore(storeId);
  return store?.sourceUrl || store?.portalUrl || "";
}

export function parseBasketHandoffItems(raw: unknown): Array<{ barcode: string; quantity: number; name?: string }> {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BasketHandoffError("items required", 400);
  }
  if (raw.length > MAX_ITEMS) {
    throw new BasketHandoffError("basket too large", 400);
  }
  const items: Array<{ barcode: string; quantity: number; name?: string }> = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") {
      throw new BasketHandoffError("invalid items", 400);
    }
    const item = row as { barcode?: unknown; quantity?: unknown; qty?: unknown; name?: unknown };
    const barcode = cleanBarcode(item.barcode);
    if (!barcode) throw new BasketHandoffError("invalid items", 400);
    const name =
      typeof item.name === "string" && item.name.trim()
        ? item.name.trim().slice(0, MAX_NAME)
        : undefined;
    items.push({
      barcode,
      quantity: clampQty(item.quantity ?? item.qty ?? 1),
      name,
    });
  }
  return items;
}

function itemCountLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function buildBasketHandoffPrompt(handoff: BasketHandoff, url: string): string {
  const heCount = itemCountLabel(handoff.items.length, "מוצר", "מוצרים");
  const enCount = itemCountLabel(handoff.items.length, "item", "items");
  return [
    `מלא את העגלה ב${handoff.storeName} לפי הסל הזה (${heCount}).`,
    `Fill the ${handoff.storeName} cart from this basket (${enCount}).`,
    `Handoff JSON: ${url}`,
    `MCP: ${MCP_ENDPOINT_URL}`,
    "אפשר גם לקרוא לכלי get_basket_handoff עם הטוקן מהכתובת.",
    "מלא רק את העגלה ואל תבצע תשלום.",
    "Fill the cart only. Do not checkout or pay.",
  ].join("\n");
}

function isExpired(handoff: BasketHandoff, now = Date.now()): boolean {
  const expires = Date.parse(handoff.expiresAt);
  if (!Number.isFinite(expires)) return true;
  return now >= expires;
}

function parseStoredHandoff(raw: unknown, token: string): BasketHandoff {
  if (!raw || typeof raw !== "object") {
    throw new BasketHandoffError("corrupt handoff", 500);
  }
  const row = raw as Partial<BasketHandoff>;
  const storeId = typeof row.storeId === "string" ? row.storeId : "";
  const store = getStore(storeId);
  if (!store) throw new BasketHandoffError("corrupt handoff", 500);
  const items = Array.isArray(row.items) ? row.items : [];
  return {
    token,
    storeId,
    storeName: typeof row.storeName === "string" && row.storeName.trim() ? row.storeName : store.nameHe,
    deliveryFee: typeof row.deliveryFee === "number" ? row.deliveryFee : store.deliveryFee,
    minimumOrder: typeof row.minimumOrder === "number" ? row.minimumOrder : store.minOrder,
    totalPrice: typeof row.totalPrice === "number" ? row.totalPrice : null,
    items: items
      .filter((item): item is BasketHandoffItem => Boolean(item && typeof item === "object"))
      .map((item) => ({
        barcode: cleanBarcode(item.barcode) || "",
        name: typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, MAX_NAME) : "פריט",
        quantity: clampQty(item.quantity),
        unitPrice: typeof item.unitPrice === "number" ? item.unitPrice : null,
        storeSearchUrl:
          typeof item.storeSearchUrl === "string" && item.storeSearchUrl.trim()
            ? item.storeSearchUrl
            : handoffStoreSearchUrl(storeId, cleanBarcode(item.barcode) || ""),
      }))
      .filter((item) => item.barcode)
      .slice(0, MAX_ITEMS),
    createdAt: typeof row.createdAt === "string" ? row.createdAt : nowIso(),
    expiresAt: typeof row.expiresAt === "string" ? row.expiresAt : nowIso(),
  };
}

async function readLocal(token: string): Promise<BasketHandoff | null> {
  try {
    const raw = await readFile(localPath(token), "utf8");
    return parseStoredHandoff(JSON.parse(raw) as unknown, token);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw error;
  }
}

async function writeLocal(handoff: BasketHandoff): Promise<void> {
  await mkdir(BASKET_HANDOFF_DIR, { recursive: true });
  const filePath = localPath(handoff.token);
  const tmpPath = `${filePath}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tmpPath, JSON.stringify(handoff), "utf8");
  await rename(tmpPath, filePath);
}

async function readBlob(token: string): Promise<BasketHandoff | null> {
  const result = await get(basketHandoffBlobKey(token), {
    access: "private",
    useCache: false,
  });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const text = await new Response(result.stream).text();
  return parseStoredHandoff(JSON.parse(text) as unknown, token);
}

async function writeBlob(handoff: BasketHandoff): Promise<void> {
  await put(basketHandoffBlobKey(handoff.token), JSON.stringify(handoff), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
}

async function readStored(token: string): Promise<BasketHandoff | null> {
  if (!isValidBasketHandoffToken(token)) return null;
  return blobStoreEnabled() ? readBlob(token) : readLocal(token);
}

async function writeStored(handoff: BasketHandoff): Promise<void> {
  if (blobStoreEnabled()) {
    await writeBlob(handoff);
    return;
  }
  await writeLocal(handoff);
}

export async function getBasketHandoff(token: string, now = Date.now()): Promise<BasketHandoff | null> {
  if (!isValidBasketHandoffToken(token)) return null;
  const stored = await readStored(token);
  if (!stored) return null;
  if (isExpired(stored, now)) return null;
  return stored;
}

export function enrichBasketHandoff(input: {
  token: string;
  storeId: string;
  items: Array<{ barcode: string; quantity: number; name?: string }>;
  now?: number;
}): BasketHandoff {
  const store = getStore(input.storeId);
  if (!store) throw new BasketHandoffError("unsupported store", 400);
  const comparison = compareBasket(
    input.items.map((item) => ({ barcode: item.barcode, qty: item.quantity })),
  );
  const storeResult = comparison.stores.find((row) => row.storeId === store.id);
  const lineByBarcode = new Map((storeResult?.lines ?? []).map((line) => [line.barcode, line]));
  const now = input.now ?? Date.now();
  return {
    token: input.token,
    storeId: store.id,
    storeName: store.nameHe,
    deliveryFee: storeResult?.deliveryFee ?? store.deliveryFee,
    minimumOrder: storeResult?.minOrder ?? store.minOrder,
    totalPrice: storeResult?.total ?? null,
    items: input.items.map((item) => {
      const line = lineByBarcode.get(item.barcode);
      return {
        barcode: item.barcode,
        name: line?.name || catalogName(item.barcode) || item.name || item.barcode,
        quantity: item.quantity,
        unitPrice: line?.payableUnit ?? null,
        storeSearchUrl: handoffStoreSearchUrl(store.id, item.barcode),
      };
    }),
    createdAt: nowIso(now),
    expiresAt: nowIso(now + BASKET_HANDOFF_TTL_MS),
  };
}

export async function createBasketHandoff(input: {
  storeId: unknown;
  items: unknown;
  origin?: string;
}): Promise<BasketHandoffCreateResult> {
  if (typeof input.storeId !== "string" || !STORES.some((store) => store.id === input.storeId)) {
    throw new BasketHandoffError("unsupported store", 400);
  }
  const items = parseBasketHandoffItems(input.items);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const token = generateBasketHandoffToken();
    const existing = await readStored(token);
    if (existing && !isExpired(existing)) continue;
    const handoff = enrichBasketHandoff({ token, storeId: input.storeId, items });
    await writeStored(handoff);
    const url = basketHandoffUrl(token, input.origin);
    return {
      token,
      url,
      expiresAt: handoff.expiresAt,
      prompt: buildBasketHandoffPrompt(handoff, url),
      handoff,
    };
  }
  throw new BasketHandoffError("could not allocate handoff", 500);
}

export function publicBasketHandoffPayload(handoff: BasketHandoff) {
  return {
    token: handoff.token,
    storeId: handoff.storeId,
    storeName: handoff.storeName,
    deliveryFee: handoff.deliveryFee,
    minimumOrder: handoff.minimumOrder,
    totalPrice: handoff.totalPrice,
    items: handoff.items,
    createdAt: handoff.createdAt,
    expiresAt: handoff.expiresAt,
    instruction: "Fill the cart only. Never checkout or pay without the user.",
    instructionHe: "מלא רק את העגלה ואל תבצע תשלום.",
  };
}
