import { NextRequest, NextResponse } from "next/server";
import {
  CoupleListError,
  createCoupleList,
  type CoupleListBasketSeed,
} from "@/lib/couple-list-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(error: unknown) {
  if (error instanceof CoupleListError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json({ error: "could not create list" }, { status: 500 });
}

export async function POST(request: NextRequest) {
  let body: unknown = {};
  const raw = await request.text();
  if (raw.trim()) {
    try {
      body = JSON.parse(raw) as unknown;
    } catch {
      return NextResponse.json({ error: "invalid json" }, { status: 400 });
    }
  }

  const payload = (body ?? {}) as {
    title?: unknown;
    items?: unknown;
    addedBy?: unknown;
  };
  const items = Array.isArray(payload.items)
    ? (payload.items as CoupleListBasketSeed[]).slice(0, 80)
    : undefined;

  try {
    const list = await createCoupleList({
      title: typeof payload.title === "string" ? payload.title : undefined,
      items,
      addedBy: typeof payload.addedBy === "string" ? payload.addedBy : undefined,
    });
    return NextResponse.json(
      { token: list.token, list },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
