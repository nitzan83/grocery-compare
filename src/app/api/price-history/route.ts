import { NextRequest, NextResponse } from "next/server";
import { digitsOnly, stripLeadingZeros } from "@/lib/matching";
import { loadPriceSnapshots, lookupBarcodeHistory } from "@/lib/price-history";
import { STORES } from "@/lib/stores";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("barcode") ?? "";
  const digits = stripLeadingZeros(digitsOnly(raw));
  if (!digits || digits.length > 32) {
    return NextResponse.json({ error: "barcode required" }, { status: 400 });
  }

  const snapshots = loadPriceSnapshots();
  const history = lookupBarcodeHistory(snapshots, digits);
  const names = new Map(STORES.map((store) => [store.id, store.nameHe]));
  return NextResponse.json({
    ...history,
    stores: history.stores.map((store) => ({
      ...store,
      nameHe: names.get(store.storeId) ?? store.storeId,
    })),
  });
}
