import https from "node:https";
import { gunzipSync, inflateSync } from "node:zlib";
import { URL } from "node:url";

export const CHP_ORIGIN = "https://chp.co.il";
export const CHP_TIMEOUT_MS = 8000;

export const CHP_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7",
  Referer: "https://chp.co.il/",
  Accept: "text/html,application/json,*/*",
} as const;

export class ChpHttpError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "ChpHttpError";
    this.status = status;
  }
}

function decodeBody(buffer: Buffer, encoding: string | undefined): string {
  const normalized = (encoding ?? "").toLowerCase();
  if (normalized.includes("gzip")) return gunzipSync(buffer).toString("utf8");
  if (normalized.includes("deflate")) return inflateSync(buffer).toString("utf8");
  return buffer.toString("utf8");
}

export function chpGet(pathAndQuery: string, timeoutMs = CHP_TIMEOUT_MS): Promise<string> {
  const url = new URL(pathAndQuery, CHP_ORIGIN);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: url.hostname,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        minVersion: "TLSv1.2",
        maxVersion: "TLSv1.2",
        headers: { ...CHP_HEADERS },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on("end", () => {
          const status = res.statusCode ?? 0;
          const body = decodeBody(Buffer.concat(chunks), res.headers["content-encoding"]);
          if (status === 429) {
            reject(new ChpHttpError("CHP rate-limited the request", status));
            return;
          }
          if (status < 200 || status >= 300) {
            reject(new ChpHttpError(`CHP returned HTTP ${status}`, status));
            return;
          }
          resolve(body);
        });
      },
    );
    req.on("timeout", () => {
      req.destroy(new ChpHttpError("CHP request timed out"));
    });
    req.on("error", (error) => {
      reject(error instanceof ChpHttpError ? error : new ChpHttpError(error.message));
    });
    req.end();
  });
}
