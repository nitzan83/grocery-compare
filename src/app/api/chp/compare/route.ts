import { NextRequest, NextResponse } from "next/server";
import { compareChpBasket, dedupeBasket } from "@/lib/chp/compare";
import type { ChpAddress, ChpBasketItem } from "@/lib/chp/types";

export const runtime = "nodejs";
export const maxDuration = 60;

function parseAddress(raw: unknown): ChpAddress | null {
  if (!raw || typeof raw !== "object") return null;
  const address = raw as { label?: unknown; cityId?: unknown; streetId?: unknown };
  if (typeof address.label !== "string" || typeof address.cityId !== "string" || typeof address.streetId !== "string") {
    return null;
  }
  const label = address.label.trim().slice(0, 120);
  const cityId = address.cityId.trim();
  const streetId = address.streetId.trim();
  if (!label || !/^\d+$/.test(cityId) || !/^\d+$/.test(streetId)) return null;
  return { label, cityId, streetId };
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const address = parseAddress((body as { address?: unknown }).address);
  if (!address) {
    return NextResponse.json({ error: "invalid address" }, { status: 400 });
  }
  const items = Array.isArray((body as { items?: unknown }).items)
    ? ((body as { items: ChpBasketItem[] }).items ?? [])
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
  const result = await compareChpBasket(address, dedupeBasket(cleaned));
  return NextResponse.json(result);
}
