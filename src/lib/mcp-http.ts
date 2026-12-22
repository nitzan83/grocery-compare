import { NextResponse } from "next/server";

export const MCP_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
  "Cache-Control": "no-store",
} as const;

export function mcpJson(body: unknown, status = 200, extraHeaders?: HeadersInit): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...MCP_CORS_HEADERS, ...extraHeaders },
  });
}

export function mcpEmpty(status: number): NextResponse {
  return new NextResponse(null, { status, headers: MCP_CORS_HEADERS });
}

export function mcpOptions(): NextResponse {
  return mcpEmpty(204);
}
