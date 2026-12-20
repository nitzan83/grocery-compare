import { NextRequest, NextResponse } from "next/server";
import { compareBasket, type BasketItemInput } from "@/lib/compare";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const items = Array.isArray((body as { items?: unknown }).items)
    ? ((body as { items: BasketItemInput[] }).items ?? [])
    : [];
  if (items.length > 80) {
    return NextResponse.json({ error: "basket too large" }, { status: 400 });
  }
  const cleaned = items
    .filter((item) => item && typeof item.barcode === "string")
    .map((item) => ({
      barcode: item.barcode.slice(0, 64),
      qty: Math.min(99, Math.max(1, Number(item.qty) || 1)),
    }));
  const comparison = compareBasket(cleaned);
  return NextResponse.json({
    ...comparison,
    priceHistory: {
      snapshotCount: comparison.snapshotCount,
    },
  });
}
