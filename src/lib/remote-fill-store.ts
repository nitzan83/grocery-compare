import { randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { isFillableStoreId, sanitizeFillItems, type FillCartItem, type FillableStoreId } from "./fill-cart";
import {
  emptyRemoteFillProgress,
  isValidRemoteFillCode,
  isValidRemoteFillSecret,
  normalizeRemoteFillCode,
  REMOTE_FILL_CODE_ALPHABET,
  REMOTE_FILL_CODE_LENGTH,
  REMOTE_FILL_SECRET_LENGTH,
  type RemoteFillProgress,
  type RemoteFillStatus,
} from "./remote-fill-code";

export {
  isValidRemoteFillCode,
  isValidRemoteFillSecret,
  normalizeRemoteFillCode,
  REMOTE_FILL_CODE_ALPHABET,
} from "./remote-fill-code";

export const REMOTE_FILL_DIR = "/tmp/gc-remote-fill";
export const REMOTE_FILL_TTL_MS = 2 * 60 * 60 * 1000;
const PATCH_RETRIES = 8;
const MAX_ERROR = 240;
const MAX_CURRENT_ITEM = 200;

export type RemoteFillRecord = {
  code: string;
  pollSecret: string;
  jobId: string | null;
  status: RemoteFillStatus;
  progress: RemoteFillProgress;
  storeId: FillableStoreId | null;
  items: FillCartItem[];
  error: string | null;
  createdAt: string;
  updatedAt: string;
  jobCreatedAt: string | null;
};

export type RemoteFillPublicStatus = {
  code: string;
  jobId: string | null;
  status: RemoteFillStatus;
  progress: RemoteFillProgress;
  storeId: FillableStoreId | null;
  itemCount: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RemoteFillJobPayload = {
  jobId: string;
  storeId: FillableStoreId;
  items: FillCartItem[];
  createdAt: string;
};

export class RemoteFillError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "RemoteFillError";
    this.status = status;
  }
}

type StoredRecord = {
  record: RemoteFillRecord;
  etag: string | null;
};

const localLocks = new Map<string, Promise<unknown>>();

function nowIso(): string {
  return new Date().toISOString();
}

function blobStoreEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function generateRemoteFillCode(): string {
  let code = "";
  for (let i = 0; i < REMOTE_FILL_CODE_LENGTH; i += 1) {
    code += REMOTE_FILL_CODE_ALPHABET[randomInt(REMOTE_FILL_CODE_ALPHABET.length)];
  }
  return code;
}

export function generateRemoteFillSecret(): string {
  return randomBytes(24).toString("base64url").slice(0, REMOTE_FILL_SECRET_LENGTH);
}

export function remoteFillBlobKey(code: string): string {
  const normalized = normalizeRemoteFillCode(code);
  if (!isValidRemoteFillCode(normalized)) {
    throw new RemoteFillError("invalid code", 400);
  }
  return `remote-fill/${normalized}.json`;
}

function localPath(code: string): string {
  const normalized = normalizeRemoteFillCode(code);
  if (!isValidRemoteFillCode(normalized)) {
    throw new RemoteFillError("invalid code", 400);
  }
  return path.join(REMOTE_FILL_DIR, `${normalized}.json`);
}

function secretsEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function cleanError(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim().slice(0, MAX_ERROR);
  return text || null;
}

function cleanCurrentItem(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim().slice(0, MAX_CURRENT_ITEM);
  return text || null;
}

function clampCount(value: unknown, max: number): number {
  const next = Math.floor(Number(value));
  if (!Number.isFinite(next) || next < 0) return 0;
  return Math.min(max, next);
}

export function parseRemoteFillProgress(raw: unknown, totalHint = 0): RemoteFillProgress {
  const fallbackTotal = Math.max(0, Math.floor(totalHint) || 0);
  if (!raw || typeof raw !== "object") return emptyRemoteFillProgress(fallbackTotal);
  const row = raw as Partial<RemoteFillProgress>;
  const total = clampCount(row.total ?? fallbackTotal, 80) || fallbackTotal;
  return {
    done: clampCount(row.done, Math.max(total, 80)),
    total,
    currentItem: cleanCurrentItem(row.currentItem),
  };
}

function isJobExpired(record: RemoteFillRecord, now = Date.now()): boolean {
  if (!record.jobId || !record.jobCreatedAt) return false;
  const created = Date.parse(record.jobCreatedAt);
  if (!Number.isFinite(created)) return false;
  return now - created > REMOTE_FILL_TTL_MS;
}

function expireJobIfNeeded(record: RemoteFillRecord, now = Date.now()): RemoteFillRecord {
  if (!isJobExpired(record, now)) return record;
  if (record.status === "pending" || record.status === "running") {
    return {
      ...record,
      status: "error",
      error: "הבקשה פגה אחרי שעתיים",
      updatedAt: nowIso(),
    };
  }
  return record;
}

function emptyRecord(code: string, pollSecret: string): RemoteFillRecord {
  const stamp = nowIso();
  return {
    code,
    pollSecret,
    jobId: null,
    status: "idle",
    progress: emptyRemoteFillProgress(),
    storeId: null,
    items: [],
    error: null,
    createdAt: stamp,
    updatedAt: stamp,
    jobCreatedAt: null,
  };
}

function parseStoredRecord(raw: unknown, code: string): RemoteFillRecord {
  if (!raw || typeof raw !== "object") {
    throw new RemoteFillError("corrupt pairing", 500);
  }
  const row = raw as Partial<RemoteFillRecord>;
  const pollSecret = typeof row.pollSecret === "string" ? row.pollSecret : "";
  if (!isValidRemoteFillSecret(pollSecret)) {
    throw new RemoteFillError("corrupt pairing", 500);
  }
  const items = sanitizeFillItems(row.items) ?? [];
  const status: RemoteFillStatus =
    row.status === "pending" ||
    row.status === "running" ||
    row.status === "done" ||
    row.status === "error"
      ? row.status
      : "idle";
  const storeId = typeof row.storeId === "string" && isFillableStoreId(row.storeId) ? row.storeId : null;
  return expireJobIfNeeded({
    code,
    pollSecret,
    jobId: typeof row.jobId === "string" && row.jobId.trim() ? row.jobId.trim().slice(0, 64) : null,
    status: row.jobId ? status : "idle",
    progress: parseRemoteFillProgress(row.progress, items.length),
    storeId,
    items,
    error: cleanError(row.error),
    createdAt: typeof row.createdAt === "string" ? row.createdAt : nowIso(),
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : nowIso(),
    jobCreatedAt: typeof row.jobCreatedAt === "string" ? row.jobCreatedAt : null,
  });
}

export function toPublicStatus(record: RemoteFillRecord): RemoteFillPublicStatus {
  return {
    code: record.code,
    jobId: record.jobId,
    status: record.status,
    progress: record.progress,
    storeId: record.storeId,
    itemCount: record.items.length,
    error: record.error,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

async function withLocalLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
  const previous = localLocks.get(code) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => current).catch(() => current);
  localLocks.set(code, queued);
  await previous.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (localLocks.get(code) === queued) localLocks.delete(code);
  }
}

async function readLocal(code: string): Promise<StoredRecord | null> {
  try {
    const raw = await readFile(localPath(code), "utf8");
    return { record: parseStoredRecord(JSON.parse(raw) as unknown, code), etag: null };
  } catch (error) {
    const errCode = (error as NodeJS.ErrnoException).code;
    if (errCode === "ENOENT") return null;
    throw error;
  }
}

async function writeLocal(record: RemoteFillRecord): Promise<void> {
  await mkdir(REMOTE_FILL_DIR, { recursive: true });
  const filePath = localPath(record.code);
  const tmpPath = `${filePath}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tmpPath, JSON.stringify(record), "utf8");
  await rename(tmpPath, filePath);
}

async function readBlob(code: string): Promise<StoredRecord | null> {
  const result = await get(remoteFillBlobKey(code), {
    access: "private",
    useCache: false,
  });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const text = await new Response(result.stream).text();
  return {
    record: parseStoredRecord(JSON.parse(text) as unknown, code),
    etag: result.blob.etag || null,
  };
}

async function writeBlob(record: RemoteFillRecord, etag: string | null): Promise<void> {
  await put(remoteFillBlobKey(record.code), JSON.stringify(record), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
    ...(etag ? { ifMatch: etag } : {}),
  });
}

async function readStored(code: string): Promise<StoredRecord | null> {
  const normalized = normalizeRemoteFillCode(code);
  if (!isValidRemoteFillCode(normalized)) {
    throw new RemoteFillError("invalid code", 400);
  }
  return blobStoreEnabled() ? readBlob(normalized) : readLocal(normalized);
}

async function writeStored(record: RemoteFillRecord, etag: string | null): Promise<void> {
  if (blobStoreEnabled()) await writeBlob(record, etag);
  else await writeLocal(record);
}

async function mutateRecord(
  code: string,
  mutator: (record: RemoteFillRecord) => RemoteFillRecord,
): Promise<RemoteFillRecord> {
  const normalized = normalizeRemoteFillCode(code);
  if (!isValidRemoteFillCode(normalized)) {
    throw new RemoteFillError("invalid code", 400);
  }

  const run = async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < PATCH_RETRIES; attempt += 1) {
      try {
        const stored = await readStored(normalized);
        if (!stored) throw new RemoteFillError("pairing not found", 404);
        const next = mutator(stored.record);
        await writeStored(next, stored.etag);
        return next;
      } catch (error) {
        lastError = error;
        if (error instanceof BlobPreconditionFailedError) continue;
        throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new RemoteFillError("concurrent update failed", 409);
  };

  if (blobStoreEnabled()) return run();
  return withLocalLock(normalized, run);
}

function requireSecret(record: RemoteFillRecord, secret: unknown): void {
  if (!isValidRemoteFillSecret(secret) || !secretsEqual(record.pollSecret, secret)) {
    throw new RemoteFillError("invalid secret", 401);
  }
}

export async function createRemoteFillPairing(): Promise<{ code: string; pollSecret: string }> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateRemoteFillCode();
    const pollSecret = generateRemoteFillSecret();
    const record = emptyRecord(code, pollSecret);
    try {
      if (blobStoreEnabled()) {
        const existing = await readBlob(code);
        if (existing) continue;
        await writeBlob(record, null);
      } else {
        await withLocalLock(code, async () => {
          const existing = await readLocal(code);
          if (existing) throw new RemoteFillError("code collision", 409);
          await writeLocal(record);
        });
      }
      return { code, pollSecret };
    } catch (error) {
      if (error instanceof RemoteFillError && error.status === 409) continue;
      throw error;
    }
  }
  throw new RemoteFillError("could not allocate pairing", 500);
}

export async function dispatchRemoteFillJob(input: {
  code: unknown;
  storeId: unknown;
  items: unknown;
}): Promise<{ jobId: string; status: "pending" }> {
  const code = normalizeRemoteFillCode(input.code);
  if (!isValidRemoteFillCode(code)) throw new RemoteFillError("invalid code", 400);
  if (typeof input.storeId !== "string" || !isFillableStoreId(input.storeId)) {
    throw new RemoteFillError("unsupported store", 400);
  }
  const items = sanitizeFillItems(input.items);
  if (!items) throw new RemoteFillError("invalid items", 400);

  const jobId = randomUUID();
  const stamp = nowIso();
  await mutateRecord(code, (record) => ({
    ...record,
    jobId,
    status: "pending",
    progress: emptyRemoteFillProgress(items.length),
    storeId: input.storeId as FillableStoreId,
    items,
    error: null,
    updatedAt: stamp,
    jobCreatedAt: stamp,
  }));
  return { jobId, status: "pending" };
}

export async function getRemoteFillStatus(code: unknown, jobId: unknown): Promise<RemoteFillPublicStatus> {
  const normalized = normalizeRemoteFillCode(code);
  if (!isValidRemoteFillCode(normalized)) throw new RemoteFillError("invalid code", 400);
  if (typeof jobId !== "string" || !jobId.trim()) throw new RemoteFillError("jobId required", 400);

  const stored = await readStored(normalized);
  if (!stored) throw new RemoteFillError("pairing not found", 404);
  const record = stored.record;
  if (!record.jobId || record.jobId !== jobId.trim()) {
    throw new RemoteFillError("job not found", 404);
  }
  if (isJobExpired(record) && (record.status === "pending" || record.status === "running" || record.status === "error")) {
    const expired = expireJobIfNeeded(record);
    if (expired.status !== record.status || expired.error !== record.error) {
      await mutateRecord(normalized, () => expired).catch(() => expired);
    }
    return toPublicStatus(expired);
  }
  return toPublicStatus(record);
}

export async function pollRemoteFillJob(code: unknown, secret: unknown): Promise<RemoteFillJobPayload | null> {
  const normalized = normalizeRemoteFillCode(code);
  if (!isValidRemoteFillCode(normalized)) throw new RemoteFillError("invalid code", 400);
  if (!isValidRemoteFillSecret(secret)) throw new RemoteFillError("invalid secret", 401);

  let payload: RemoteFillJobPayload | null = null;
  await mutateRecord(normalized, (record) => {
    requireSecret(record, secret);
    payload = null;
    if (isJobExpired(record)) {
      return expireJobIfNeeded(record);
    }
    if (record.status !== "pending" || !record.jobId || !record.storeId || record.items.length === 0) {
      return record;
    }
    const next: RemoteFillRecord = {
      ...record,
      status: "running",
      progress: {
        done: 0,
        total: record.items.length,
        currentItem: record.items[0]?.name ?? null,
      },
      error: null,
      updatedAt: nowIso(),
    };
    payload = {
      jobId: next.jobId as string,
      storeId: next.storeId as FillableStoreId,
      items: next.items,
      createdAt: next.jobCreatedAt || next.updatedAt,
    };
    return next;
  });

  return payload;
}

export async function patchRemoteFillJob(input: {
  code: unknown;
  secret: unknown;
  jobId: unknown;
  status?: unknown;
  progress?: unknown;
  error?: unknown;
}): Promise<RemoteFillPublicStatus> {
  const code = normalizeRemoteFillCode(input.code);
  if (!isValidRemoteFillCode(code)) throw new RemoteFillError("invalid code", 400);
  if (!isValidRemoteFillSecret(input.secret)) throw new RemoteFillError("invalid secret", 401);
  if (typeof input.jobId !== "string" || !input.jobId.trim()) {
    throw new RemoteFillError("jobId required", 400);
  }

  const nextStatus =
    input.status === "running" || input.status === "done" || input.status === "error"
      ? input.status
      : null;
  if (input.status != null && !nextStatus) {
    throw new RemoteFillError("invalid status", 400);
  }

  const updated = await mutateRecord(code, (record) => {
    requireSecret(record, input.secret);
    if (!record.jobId || record.jobId !== String(input.jobId).trim()) {
      throw new RemoteFillError("job not found", 404);
    }
    if (isJobExpired(record)) {
      return expireJobIfNeeded(record);
    }
    const progress =
      input.progress === undefined
        ? record.progress
        : parseRemoteFillProgress(input.progress, record.items.length);
    const status = nextStatus ?? record.status;
    return {
      ...record,
      status,
      progress:
        status === "done"
          ? { done: record.items.length, total: record.items.length, currentItem: null }
          : progress,
      error: status === "error" ? cleanError(input.error) || record.error || "המילוי נכשל" : null,
      updatedAt: nowIso(),
    };
  });

  return toPublicStatus(updated);
}

export async function getRemoteFillRecord(code: unknown): Promise<RemoteFillRecord | null> {
  const stored = await readStored(normalizeRemoteFillCode(code));
  return stored?.record ?? null;
}
