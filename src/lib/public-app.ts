export const PUBLIC_APP_ORIGIN = "https://grocery-compare-xi-virid.vercel.app";
export const MCP_ENDPOINT_URL = `${PUBLIC_APP_ORIGIN}/api/mcp`;

export function basketHandoffUrl(token: string, origin = PUBLIC_APP_ORIGIN): string {
  return `${origin.replace(/\/$/, "")}/api/basket-handoff/${token}`;
}

export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedHost) {
    const proto = forwardedProto || url.protocol.replace(":", "") || "https";
    return `${proto}://${forwardedHost}`;
  }
  return url.origin;
}
