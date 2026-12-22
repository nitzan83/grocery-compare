import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OPTIONS as pairOptions, POST as pairPost } from "../src/app/api/remote-fill/pair/route";
import { POST as dispatchPost } from "../src/app/api/remote-fill/dispatch/route";
import { GET as pollGet } from "../src/app/api/remote-fill/poll/route";
import { PATCH as jobPatch } from "../src/app/api/remote-fill/job/route";
import { GET as statusGet } from "../src/app/api/remote-fill/status/route";
import {
  isValidRemoteFillCode,
  isValidRemoteFillSecret,
  remoteFillStatusLabel,
} from "../src/lib/remote-fill-code";
import {
  createRemoteFillPairing,
  dispatchRemoteFillJob,
  generateRemoteFillCode,
  generateRemoteFillSecret,
  getRemoteFillRecord,
  getRemoteFillStatus,
  patchRemoteFillJob,
  pollRemoteFillJob,
  REMOTE_FILL_DIR,
  REMOTE_FILL_TTL_MS,
} from "../src/lib/remote-fill-store";

const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;

const sampleItems = [
  { barcode: "7290000042015", name: "חלב 3%", qty: 1 },
  { barcode: "7290000066318", name: "ביצים L", qty: 2 },
];

function jsonRequest(url: string, method: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("remote fill codes", () => {
  it("generates 6-char codes without confusing characters and 32-char secrets", () => {
    const code = generateRemoteFillCode();
    const secret = generateRemoteFillSecret();
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    expect(code).not.toMatch(/[IO01]/);
    expect(isValidRemoteFillCode(code)).toBe(true);
    expect(isValidRemoteFillSecret(secret)).toBe(true);
    expect(secret).toHaveLength(32);
    expect(isValidRemoteFillCode("abc")).toBe(false);
    expect(isValidRemoteFillCode("IIIIII")).toBe(false);
    expect(isValidRemoteFillCode("../etc")).toBe(false);
  });

  it("formats live phone status labels", () => {
    expect(remoteFillStatusLabel("pending")).toBe("ממתין ל-Chrome במחשב...");
    expect(remoteFillStatusLabel("running", { done: 3, total: 10, currentItem: "חלב 3%" })).toBe(
      "ממלא 3/10 (חלב 3%)...",
    );
    expect(remoteFillStatusLabel("done")).toContain("העגלה כבר מחכה שם");
  });
});

describe("remote fill local store lifecycle", () => {
  beforeEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  afterEach(async () => {
    if (originalBlobToken) process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
    await rm(REMOTE_FILL_DIR, { recursive: true, force: true });
    await mkdtemp(path.join(os.tmpdir(), "gc-remote-fill-"));
  });

  it("runs pair → dispatch → poll → progress patch → status", async () => {
    const pairing = await createRemoteFillPairing();
    expect(isValidRemoteFillCode(pairing.code)).toBe(true);
    expect(isValidRemoteFillSecret(pairing.pollSecret)).toBe(true);

    const dispatched = await dispatchRemoteFillJob({
      code: pairing.code.toLowerCase(),
      storeId: "rami-levy",
      items: sampleItems,
    });
    expect(dispatched.status).toBe("pending");
    expect(dispatched.jobId).toMatch(/^[0-9a-f-]{36}$/i);

    const pending = await getRemoteFillStatus(pairing.code, dispatched.jobId);
    expect(pending.status).toBe("pending");
    expect(pending.itemCount).toBe(2);
    expect(pending).not.toHaveProperty("pollSecret");

    const claimed = await pollRemoteFillJob(pairing.code, pairing.pollSecret);
    expect(claimed?.jobId).toBe(dispatched.jobId);
    expect(claimed?.storeId).toBe("rami-levy");
    expect(claimed?.items).toHaveLength(2);

    const claimedAgain = await pollRemoteFillJob(pairing.code, pairing.pollSecret);
    expect(claimedAgain).toBeNull();

    const running = await getRemoteFillStatus(pairing.code, dispatched.jobId);
    expect(running.status).toBe("running");

    const patched = await patchRemoteFillJob({
      code: pairing.code,
      secret: pairing.pollSecret,
      jobId: dispatched.jobId,
      status: "running",
      progress: { done: 1, total: 2, currentItem: "ביצים L" },
    });
    expect(patched.progress).toEqual({ done: 1, total: 2, currentItem: "ביצים L" });

    const done = await patchRemoteFillJob({
      code: pairing.code,
      secret: pairing.pollSecret,
      jobId: dispatched.jobId,
      status: "done",
    });
    expect(done.status).toBe("done");
    expect(done.progress.done).toBe(2);

    const finalStatus = await getRemoteFillStatus(pairing.code, dispatched.jobId);
    expect(finalStatus.status).toBe("done");
  });

  it("rejects invalid codes, unknown pairings, and wrong secrets", async () => {
    await expect(dispatchRemoteFillJob({ code: "nope", storeId: "shufersal", items: sampleItems })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      dispatchRemoteFillJob({ code: "ZZZZZZ", storeId: "shufersal", items: sampleItems }),
    ).rejects.toMatchObject({ status: 404 });

    const pairing = await createRemoteFillPairing();
    await expect(pollRemoteFillJob(pairing.code, "short")).rejects.toMatchObject({ status: 401 });
    await expect(pollRemoteFillJob(pairing.code, generateRemoteFillSecret())).rejects.toMatchObject({
      status: 401,
    });

    const dispatched = await dispatchRemoteFillJob({
      code: pairing.code,
      storeId: "shufersal",
      items: sampleItems,
    });
    await expect(
      patchRemoteFillJob({
        code: pairing.code,
        secret: generateRemoteFillSecret(),
        jobId: dispatched.jobId,
        status: "done",
      }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(getRemoteFillStatus(pairing.code, "missing-job")).rejects.toMatchObject({ status: 404 });
  });

  it("expires pending jobs after two hours", async () => {
    const pairing = await createRemoteFillPairing();
    const dispatched = await dispatchRemoteFillJob({
      code: pairing.code,
      storeId: "victory",
      items: sampleItems,
    });
    const filePath = path.join(REMOTE_FILL_DIR, `${pairing.code}.json`);
    const stored = JSON.parse(await readFile(filePath, "utf8")) as { jobCreatedAt: string };
    stored.jobCreatedAt = new Date(Date.now() - REMOTE_FILL_TTL_MS - 1000).toISOString();
    await writeFile(filePath, JSON.stringify(stored), "utf8");

    const claimed = await pollRemoteFillJob(pairing.code, pairing.pollSecret);
    expect(claimed).toBeNull();
    const status = await getRemoteFillStatus(pairing.code, dispatched.jobId);
    expect(status.status).toBe("error");
    expect(status.error).toContain("שעתיים");
    const record = await getRemoteFillRecord(pairing.code);
    expect(record?.pollSecret).toBe(pairing.pollSecret);
  });
});

describe("remote fill HTTP routes", () => {
  beforeEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  afterEach(async () => {
    if (originalBlobToken) process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
    await rm(REMOTE_FILL_DIR, { recursive: true, force: true });
  });

  it("exposes CORS and completes the pair/dispatch/poll/patch/status flow", async () => {
    const options = pairOptions();
    expect(options.status).toBe(204);
    expect(options.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const pairRes = await pairPost();
    expect(pairRes.status).toBe(201);
    expect(pairRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(pairRes.headers.get("Cache-Control")).toBe("no-store");
    const pairing = (await pairRes.json()) as { code: string; pollSecret: string };

    const badDispatch = await dispatchPost(
      jsonRequest("http://localhost:3000/api/remote-fill/dispatch", "POST", {
        code: "!!!!!!",
        storeId: "shufersal",
        items: sampleItems,
      }),
    );
    expect(badDispatch.status).toBe(400);

    const dispatchRes = await dispatchPost(
      jsonRequest("http://localhost:3000/api/remote-fill/dispatch", "POST", {
        code: pairing.code,
        storeId: "shufersal",
        items: sampleItems,
      }),
    );
    expect(dispatchRes.status).toBe(200);
    const dispatched = (await dispatchRes.json()) as { jobId: string; status: string };
    expect(dispatched.status).toBe("pending");

    const wrongSecret = await pollGet(
      new NextRequest(
        `http://localhost:3000/api/remote-fill/poll?code=${pairing.code}&secret=${generateRemoteFillSecret()}`,
      ),
    );
    expect(wrongSecret.status).toBe(401);

    const pollRes = await pollGet(
      new NextRequest(
        `http://localhost:3000/api/remote-fill/poll?code=${pairing.code}&secret=${pairing.pollSecret}`,
      ),
    );
    expect(pollRes.status).toBe(200);
    expect(pollRes.headers.get("Cache-Control")).toBe("no-store");
    const polled = (await pollRes.json()) as { job: { jobId: string; items: unknown[] } | null };
    expect(polled.job?.jobId).toBe(dispatched.jobId);
    expect(polled.job?.items).toHaveLength(2);

    const patchRes = await jobPatch(
      jsonRequest("http://localhost:3000/api/remote-fill/job", "PATCH", {
        code: pairing.code,
        secret: pairing.pollSecret,
        jobId: dispatched.jobId,
        status: "running",
        progress: { done: 1, total: 2, currentItem: "חלב 3%" },
      }),
    );
    expect(patchRes.status).toBe(200);

    const statusRes = await statusGet(
      new NextRequest(
        `http://localhost:3000/api/remote-fill/status?code=${pairing.code}&jobId=${dispatched.jobId}`,
      ),
    );
    expect(statusRes.status).toBe(200);
    const status = (await statusRes.json()) as {
      status: string;
      progress: { done: number; currentItem: string | null };
    };
    expect(status.status).toBe("running");
    expect(status.progress.done).toBe(1);
    expect(status.progress.currentItem).toBe("חלב 3%");
  });
});
