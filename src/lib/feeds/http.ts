export class HttpError extends Error {
  status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
  }
}

export type CookieJar = Map<string, string>;

function storeCookies(jar: CookieJar, response: Response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  for (const cookie of raw) {
    const pair = cookie.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

function cookieHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit & { timeoutMs?: number; jar?: CookieJar } = {},
): Promise<Response> {
  const { timeoutMs = 25000, jar, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (!headers.has("User-Agent")) {
    headers.set(
      "User-Agent",
      "GroceryCompare/1.0 (Israeli price transparency ingest; +https://github.com/nitzan83/grocery-compare)",
    );
  }
  if (jar && jar.size > 0) headers.set("Cookie", cookieHeader(jar));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...rest,
      headers,
      redirect: rest.redirect ?? "follow",
      signal: controller.signal,
    });
    if (jar) storeCookies(jar, response);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const cause =
      error instanceof Error && error.cause instanceof Error
        ? error.cause.message
        : error instanceof Error && error.cause
          ? String(error.cause)
          : "";
    throw new HttpError(
      `Request failed for ${url}: ${message}${cause ? ` (${cause})` : ""}`,
      null,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchText(
  url: string,
  init?: RequestInit & { timeoutMs?: number; jar?: CookieJar },
): Promise<{ status: number; text: string; url: string }> {
  const response = await fetchWithTimeout(url, init);
  const text = await response.text();
  if (!response.ok) {
    throw new HttpError(`HTTP ${response.status} for ${url}`, response.status);
  }
  return { status: response.status, text, url: response.url };
}

export async function fetchBuffer(
  url: string,
  init?: RequestInit & { timeoutMs?: number; jar?: CookieJar },
): Promise<{ status: number; buffer: Buffer }> {
  const response = await fetchWithTimeout(url, { timeoutMs: 60000, ...init });
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!response.ok) {
    throw new HttpError(`HTTP ${response.status} for ${url}`, response.status);
  }
  return { status: response.status, buffer };
}

export function extractCsrf(html: string): string | null {
  const match = html.match(/name="csrftoken"\s+content="([^"]+)"/);
  return match?.[1] ?? null;
}
