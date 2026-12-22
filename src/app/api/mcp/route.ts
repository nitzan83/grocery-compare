import { NextRequest } from "next/server";
import { mcpEmpty, mcpJson, mcpOptions } from "@/lib/mcp-http";
import { handleMcpPayload, mcpDiscoveryDocument } from "@/lib/mcp-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export function OPTIONS() {
  return mcpOptions();
}

export async function GET(request: NextRequest) {
  const accept = request.headers.get("accept") || "";
  if (accept.includes("text/event-stream") && !accept.includes("application/json")) {
    return mcpEmpty(405);
  }
  return mcpJson(mcpDiscoveryDocument());
}

export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    payload = JSON.parse(await request.text()) as unknown;
  } catch {
    return mcpJson(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      400,
    );
  }

  const handled = await handleMcpPayload(payload);
  if (handled.kind === "notification") {
    return mcpEmpty(202);
  }
  if (handled.kind === "batch") {
    return mcpJson(handled.body);
  }
  return mcpJson(handled.body);
}
