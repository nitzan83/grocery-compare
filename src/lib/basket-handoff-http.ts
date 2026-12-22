import { NextResponse } from "next/server";
import { BasketHandoffError } from "./basket-handoff-store";

export const BASKET_HANDOFF_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
  "Cache-Control": "no-store",
} as const;

export function basketHandoffJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: BASKET_HANDOFF_CORS_HEADERS });
}

export function basketHandoffOptions(): NextResponse {
  return new NextResponse(null, { status: 204, headers: BASKET_HANDOFF_CORS_HEADERS });
}

export function basketHandoffError(error: unknown, fallback: string): NextResponse {
  if (error instanceof BasketHandoffError) {
    return basketHandoffJson({ error: error.message }, error.status);
  }
  return basketHandoffJson({ error: fallback }, 500);
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new BasketHandoffError("invalid json", 400);
  }
}
