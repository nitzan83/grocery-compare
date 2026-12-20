export const CHAIN_TIMEOUT_MS = 6000;

export const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const IPHONE_SAFARI_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

export type CookieJar = Map<string, string>;

export class DeliveryHttpError extends Error {
  status: number | null;
  blocked: boolean;
  constructor(message: string, status: number | null = null, blocked = false) {
    super(message);
    this.name = "DeliveryHttpError";
    this.status = status;
    this.blocked = blocked;
  }
}

export function storeCookies(jar: CookieJar, response: Response): void {
  const raw = response.headers.getSetCookie?.() ?? [];
  for (const cookie of raw) {
    const pair = cookie.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

export function cookieHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

export function looksBlocked(status: number, body: string): boolean {
  if (status === 403 || status === 429) return true;
  const sample = body.slice(0, 800).toLowerCase();
  return (
    sample.includes("attention required") ||
    sample.includes("just a moment") ||
    sample.includes("cf-browser-verification") ||
    sample.includes("maintenance1.jpg") ||
    sample.includes("sorry, you have been blocked")
  );
}

export async function deliveryFetch(
  url: string,
  init: RequestInit & {
    timeoutMs?: number;
    jar?: CookieJar;
    userAgent?: string;
  } = {},
): Promise<Response> {
  const { timeoutMs = CHAIN_TIMEOUT_MS, jar, userAgent = BROWSER_UA, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (!headers.has("User-Agent")) headers.set("User-Agent", userAgent);
  if (!headers.has("Accept-Language")) headers.set("Accept-Language", "he-IL,he;q=0.9,en;q=0.8");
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
    const aborted = error instanceof Error && error.name === "AbortError";
    throw new DeliveryHttpError(
      aborted ? `Timed out fetching ${url}` : `Request failed for ${url}`,
      null,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function readTextResponse(response: Response): Promise<string> {
  return response.text();
}

export async function fetchTextChecked(
  url: string,
  init?: RequestInit & { timeoutMs?: number; jar?: CookieJar; userAgent?: string },
): Promise<{ status: number; text: string; response: Response }> {
  const response = await deliveryFetch(url, init);
  const text = await readTextResponse(response);
  if (looksBlocked(response.status, text) || !response.ok) {
    throw new DeliveryHttpError(
      `HTTP ${response.status} for ${url}`,
      response.status,
      looksBlocked(response.status, text),
    );
  }
  return { status: response.status, text, response };
}

export async function fetchJsonChecked<T>(
  url: string,
  init?: RequestInit & { timeoutMs?: number; jar?: CookieJar; userAgent?: string },
): Promise<T> {
  const { text, status } = await fetchTextChecked(url, init);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new DeliveryHttpError(`Non-JSON response from ${url}`, status, looksBlocked(status, text));
  }
}

export function extractCsrfToken(html: string): string | null {
  const patterns = [
    /<meta[^>]+name=["']_csrf["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']_csrf["']/i,
    /<meta[^>]+name=["']csrftoken["'][^>]+content=["']([^"']+)["']/i,
    /name=["']CSRFToken["'][^>]*value=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new DeliveryHttpError(`${label} timed out`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
