import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  BlobPreconditionFailedError,
  get,
  put,
} from "@vercel/blob";
import { isValidCoupleListToken } from "./couple-list-token";
import { loadDataset } from "./dataset";
import { normalizeHebrewSearch } from "./list-match";

export { COUPLE_LIST_TOKEN_RE, isValidCoupleListToken } from "./couple-list-token";
export const COUPLE_LIST_DIR = "/tmp/gc-couple-lists";
export const DEFAULT_COUPLE_LIST_TITLE = "הקניות שלנו";

const MAX_ITEMS = 80;
const MAX_QTY = 99;
const MAX_NAME = 80;
const MAX_TITLE = 80;
const MAX_NOTE = 120;
const MAX_ADDED_BY = 32;
const MAX_BARCODE = 64;
const PATCH_RETRIES = 8;

export type CoupleListItem = {
  id: string;
  barcode?: string;
  name: string;
  quantity: number;
  checked: boolean;
  addedBy?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
};

export type CoupleList = {
  token: string;
  title: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  items: CoupleListItem[];
};

export type CoupleListAddItem = {
  barcode?: string;
  name: string;
  quantity?: number;
  addedBy?: string;
  note?: string;
};

export type CoupleListBasketSeed = {
  barcode?: string;
  name?: string;
  quantity?: number;
  qty?: number;
};

export type CoupleListOp =
  | { op: "add"; item: CoupleListAddItem }
  | {
      op: "update";
      id: string;
      quantity?: number;
      checked?: boolean;
      barcode?: string | null;
      name?: string;
    }
  | { op: "remove"; id: string }
  | { op: "clear-checked" }
  | { op: "rename"; title: string }
  | { op: "sync-from-basket"; items: CoupleListBasketSeed[]; addedBy?: string };

export class CoupleListError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "CoupleListError";
    this.status = status;
  }
}

type StoredList = {
  list: CoupleList;
  etag: string | null;
};

const localLocks = new Map<string, Promise<unknown>>();

export function generateCoupleListToken(): string {
  return randomBytes(16).toString("base64url");
}

export function coupleListBlobKey(token: string): string {
  if (!isValidCoupleListToken(token)) {
    throw new CoupleListError("invalid token", 400);
  }
  return `couple-lists/${token}.json`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function clampQty(value: unknown): number {
  const qty = Math.round(Number(value));
  if (!Number.isFinite(qty)) return 1;
  return Math.min(MAX_QTY, Math.max(1, qty));
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanBarcode(value: unknown): string | undefined {
  const barcode = cleanText(value, MAX_BARCODE);
  return barcode || undefined;
}

function catalogName(barcode: string): string | null {
  const product = loadDataset().catalog.products[barcode];
  return product?.n?.trim() || null;
}

function namesMatch(a: string, b: string): boolean {
  const left = normalizeHebrewSearch(a);
  const right = normalizeHebrewSearch(b);
  return Boolean(left) && left === right;
}

function findOpenDuplicate(
  items: CoupleListItem[],
  incoming: { barcode?: string; name: string },
): CoupleListItem | undefined {
  return items.find((item) => {
    if (item.checked) return false;
    if (incoming.barcode && item.barcode && incoming.barcode === item.barcode) return true;
    return namesMatch(item.name, incoming.name);
  });
}

function bumpList(list: CoupleList, items: CoupleListItem[], title = list.title): CoupleList {
  return {
    ...list,
    title,
    items,
    version: list.version + 1,
    updatedAt: nowIso(),
  };
}

function normalizeAddItem(raw: CoupleListAddItem): Required<Pick<CoupleListAddItem, "name" | "quantity">> &
  CoupleListAddItem {
  const barcode = cleanBarcode(raw.barcode);
  const name = cleanText(raw.name, MAX_NAME) || (barcode ? catalogName(barcode) : "") || "";
  if (!name) {
    throw new CoupleListError("item name required", 400);
  }
  return {
    barcode,
    name,
    quantity: clampQty(raw.quantity ?? 1),
    addedBy: cleanText(raw.addedBy, MAX_ADDED_BY) || undefined,
    note: cleanText(raw.note, MAX_NOTE) || undefined,
  };
}

function addItemToList(list: CoupleList, raw: CoupleListAddItem): CoupleList {
  if (list.items.length >= MAX_ITEMS) {
    const incoming = normalizeAddItem(raw);
    if (!findOpenDuplicate(list.items, incoming)) {
      throw new CoupleListError("list is full", 400);
    }
  }
  const incoming = normalizeAddItem(raw);
  const stamp = nowIso();
  const existing = findOpenDuplicate(list.items, incoming);
  if (existing) {
    const items = list.items.map((item) =>
      item.id === existing.id
        ? {
            ...item,
            quantity: Math.min(MAX_QTY, item.quantity + incoming.quantity),
            barcode: item.barcode || incoming.barcode,
            name: item.barcode || !incoming.barcode ? item.name : incoming.name,
            addedBy: item.addedBy || incoming.addedBy,
            note: incoming.note || item.note,
            updatedAt: stamp,
          }
        : item,
    );
    return bumpList(list, items);
  }
  const item: CoupleListItem = {
    id: randomUUID(),
    barcode: incoming.barcode,
    name: incoming.name,
    quantity: incoming.quantity,
    checked: false,
    addedBy: incoming.addedBy,
    note: incoming.note,
    createdAt: stamp,
    updatedAt: stamp,
  };
  return bumpList(list, [...list.items, item]);
}

export function applyCoupleListOp(list: CoupleList, op: CoupleListOp): CoupleList {
  switch (op.op) {
    case "add":
      return addItemToList(list, op.item);
    case "update": {
      const id = cleanText(op.id, 64);
      const current = list.items.find((item) => item.id === id);
      if (!current) throw new CoupleListError("item not found", 404);
      if (op.quantity != null && Math.round(Number(op.quantity)) <= 0) {
        return bumpList(
          list,
          list.items.filter((item) => item.id !== id),
        );
      }
      const stamp = nowIso();
      const items = list.items.map((item) => {
        if (item.id !== id) return item;
        const barcode =
          op.barcode === undefined ? item.barcode : cleanBarcode(op.barcode ?? "") || undefined;
        const name = op.name != null ? cleanText(op.name, MAX_NAME) || item.name : item.name;
        return {
          ...item,
          quantity: op.quantity != null ? clampQty(op.quantity) : item.quantity,
          checked: op.checked != null ? Boolean(op.checked) : item.checked,
          barcode,
          name,
          updatedAt: stamp,
        };
      });
      return bumpList(list, items);
    }
    case "remove": {
      const id = cleanText(op.id, 64);
      if (!list.items.some((item) => item.id === id)) {
        throw new CoupleListError("item not found", 404);
      }
      return bumpList(
        list,
        list.items.filter((item) => item.id !== id),
      );
    }
    case "clear-checked":
      return bumpList(
        list,
        list.items.filter((item) => !item.checked),
      );
    case "rename": {
      const title = cleanText(op.title, MAX_TITLE);
      if (!title) throw new CoupleListError("title required", 400);
      return bumpList(list, list.items, title);
    }
    case "sync-from-basket": {
      if (!Array.isArray(op.items)) throw new CoupleListError("items required", 400);
      let next = list;
      for (const seed of op.items.slice(0, MAX_ITEMS)) {
        const barcode = cleanBarcode(seed.barcode);
        const name = cleanText(seed.name, MAX_NAME) || (barcode ? catalogName(barcode) : "") || barcode || "";
        if (!name) continue;
        next = addItemToList(next, {
          barcode,
          name,
          quantity: seed.quantity ?? seed.qty ?? 1,
          addedBy: op.addedBy,
        });
      }
      return next;
    }
    default:
      throw new CoupleListError("unknown operation", 400);
  }
}

export function parseCoupleListOp(body: unknown): CoupleListOp {
  if (!body || typeof body !== "object") {
    throw new CoupleListError("invalid operation", 400);
  }
  const raw = body as Record<string, unknown>;
  const op = raw.op;
  if (op === "add") {
    const item = raw.item;
    if (!item || typeof item !== "object") throw new CoupleListError("item required", 400);
    const row = item as Record<string, unknown>;
    return {
      op: "add",
      item: {
        barcode: typeof row.barcode === "string" ? row.barcode : undefined,
        name: typeof row.name === "string" ? row.name : "",
        quantity: row.quantity != null ? Number(row.quantity) : 1,
        addedBy: typeof row.addedBy === "string" ? row.addedBy : undefined,
        note: typeof row.note === "string" ? row.note : undefined,
      },
    };
  }
  if (op === "update") {
    if (typeof raw.id !== "string" || !raw.id.trim()) {
      throw new CoupleListError("id required", 400);
    }
    return {
      op: "update",
      id: raw.id,
      quantity: raw.quantity != null ? Number(raw.quantity) : undefined,
      checked: typeof raw.checked === "boolean" ? raw.checked : undefined,
      barcode:
        raw.barcode === null ? null : typeof raw.barcode === "string" ? raw.barcode : undefined,
      name: typeof raw.name === "string" ? raw.name : undefined,
    };
  }
  if (op === "remove") {
    if (typeof raw.id !== "string" || !raw.id.trim()) {
      throw new CoupleListError("id required", 400);
    }
    return { op: "remove", id: raw.id };
  }
  if (op === "clear-checked") return { op: "clear-checked" };
  if (op === "rename") {
    if (typeof raw.title !== "string") throw new CoupleListError("title required", 400);
    return { op: "rename", title: raw.title };
  }
  if (op === "sync-from-basket") {
    if (!Array.isArray(raw.items)) throw new CoupleListError("items required", 400);
    return {
      op: "sync-from-basket",
      items: raw.items as CoupleListBasketSeed[],
      addedBy: typeof raw.addedBy === "string" ? raw.addedBy : undefined,
    };
  }
  throw new CoupleListError("unknown operation", 400);
}

function emptyList(token: string, title: string): CoupleList {
  const stamp = nowIso();
  return {
    token,
    title,
    version: 1,
    createdAt: stamp,
    updatedAt: stamp,
    items: [],
  };
}

function parseStoredList(raw: unknown, token: string): CoupleList {
  if (!raw || typeof raw !== "object") {
    throw new CoupleListError("corrupt list", 500);
  }
  const row = raw as Partial<CoupleList>;
  const items = Array.isArray(row.items) ? row.items : [];
  return {
    token,
    title: cleanText(row.title, MAX_TITLE) || DEFAULT_COUPLE_LIST_TITLE,
    version: Math.max(1, Math.round(Number(row.version) || 1)),
    createdAt: typeof row.createdAt === "string" ? row.createdAt : nowIso(),
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : nowIso(),
    items: items
      .filter((item): item is CoupleListItem => Boolean(item && typeof item === "object"))
      .map((item) => ({
        id: cleanText(item.id, 64) || randomUUID(),
        barcode: cleanBarcode(item.barcode),
        name: cleanText(item.name, MAX_NAME) || "פריט",
        quantity: clampQty(item.quantity),
        checked: Boolean(item.checked),
        addedBy: cleanText(item.addedBy, MAX_ADDED_BY) || undefined,
        note: cleanText(item.note, MAX_NOTE) || undefined,
        createdAt: typeof item.createdAt === "string" ? item.createdAt : nowIso(),
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : nowIso(),
      }))
      .slice(0, MAX_ITEMS),
  };
}

function blobStoreEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function localPath(token: string): string {
  if (!isValidCoupleListToken(token)) {
    throw new CoupleListError("invalid token", 400);
  }
  return path.join(COUPLE_LIST_DIR, `${token}.json`);
}

async function withLocalLock<T>(token: string, fn: () => Promise<T>): Promise<T> {
  const previous = localLocks.get(token) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => current).catch(() => current);
  localLocks.set(token, queued);
  await previous.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (localLocks.get(token) === queued) localLocks.delete(token);
  }
}

async function readLocal(token: string): Promise<StoredList | null> {
  try {
    const raw = await readFile(localPath(token), "utf8");
    return { list: parseStoredList(JSON.parse(raw) as unknown, token), etag: null };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw error;
  }
}

async function writeLocal(list: CoupleList): Promise<void> {
  await mkdir(COUPLE_LIST_DIR, { recursive: true });
  const filePath = localPath(list.token);
  const tmpPath = `${filePath}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tmpPath, JSON.stringify(list), "utf8");
  await rename(tmpPath, filePath);
}

async function readBlob(token: string): Promise<StoredList | null> {
  const result = await get(coupleListBlobKey(token), {
    access: "private",
    useCache: false,
  });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const text = await new Response(result.stream).text();
  return {
    list: parseStoredList(JSON.parse(text) as unknown, token),
    etag: result.blob.etag || null,
  };
}

async function writeBlob(list: CoupleList, etag: string | null): Promise<void> {
  await put(coupleListBlobKey(list.token), JSON.stringify(list), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
    ...(etag ? { ifMatch: etag } : {}),
  });
}

async function readStored(token: string): Promise<StoredList | null> {
  if (!isValidCoupleListToken(token)) {
    throw new CoupleListError("invalid token", 400);
  }
  return blobStoreEnabled() ? readBlob(token) : readLocal(token);
}

export async function getCoupleList(token: string): Promise<CoupleList | null> {
  const stored = await readStored(token);
  return stored?.list ?? null;
}

export async function createCoupleList(input?: {
  title?: string;
  items?: CoupleListBasketSeed[];
  addedBy?: string;
}): Promise<CoupleList> {
  const title = cleanText(input?.title, MAX_TITLE) || DEFAULT_COUPLE_LIST_TITLE;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const token = generateCoupleListToken();
    let list = emptyList(token, title);
    if (input?.items?.length) {
      list = applyCoupleListOp(list, {
        op: "sync-from-basket",
        items: input.items,
        addedBy: input.addedBy,
      });
      list = { ...list, version: 1 };
    }
    try {
      if (blobStoreEnabled()) {
        const existing = await readBlob(token);
        if (existing) continue;
        await writeBlob(list, null);
      } else {
        await withLocalLock(token, async () => {
          const existing = await readLocal(token);
          if (existing) throw new CoupleListError("token collision", 409);
          await writeLocal(list);
        });
      }
      return list;
    } catch (error) {
      if (error instanceof CoupleListError && error.status === 409) continue;
      throw error;
    }
  }
  throw new CoupleListError("could not allocate list", 500);
}

async function patchOnce(token: string, op: CoupleListOp): Promise<CoupleList> {
  const stored = await readStored(token);
  if (!stored) throw new CoupleListError("list not found", 404);
  const next = applyCoupleListOp(stored.list, op);
  if (blobStoreEnabled()) {
    await writeBlob(next, stored.etag);
  } else {
    await writeLocal(next);
  }
  return next;
}

export async function patchCoupleList(token: string, op: CoupleListOp): Promise<CoupleList> {
  if (!isValidCoupleListToken(token)) {
    throw new CoupleListError("invalid token", 400);
  }

  const run = async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < PATCH_RETRIES; attempt += 1) {
      try {
        return await patchOnce(token, op);
      } catch (error) {
        lastError = error;
        if (error instanceof BlobPreconditionFailedError) continue;
        throw error;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new CoupleListError("concurrent update failed", 409);
  };

  if (blobStoreEnabled()) return run();
  return withLocalLock(token, run);
}

export function coupleListToBasketItems(
  list: CoupleList,
): Array<{ barcode: string; qty: number; name: string }> {
  return list.items
    .filter((item) => !item.checked && item.barcode)
    .map((item) => ({
      barcode: item.barcode as string,
      qty: item.quantity,
      name: item.name,
    }));
}
