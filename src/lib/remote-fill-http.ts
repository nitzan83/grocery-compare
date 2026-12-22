import { NextResponse } from "next/server";
import { RemoteFillError } from "./remote-fill-store";

export const REMOTE_FILL_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
} as const;

export function remoteFillJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: REMOTE_FILL_CORS_HEADERS });
}

export function remoteFillOptions(): NextResponse {
  return new NextResponse(null, { status: 204, headers: REMOTE_FILL_CORS_HEADERS });
}

export function remoteFillError(error: unknown, fallback: string): NextResponse {
  if (error instanceof RemoteFillError) {
    return remoteFillJson({ error: error.message }, error.status);
  }
  return remoteFillJson({ error: fallback }, 500);
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new RemoteFillError("invalid json", 400);
  }
}
