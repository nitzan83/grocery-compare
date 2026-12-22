import { NextResponse } from "next/server";
import { loadPharmaDataset } from "@/lib/pharma/catalog";
import { PHARMA_STORES } from "@/lib/pharma/stores";

export const runtime = "nodejs";

export async function GET() {
  const data = loadPharmaDataset();
  return NextResponse.json({
    syncedAt: data.status.syncedAt,
    stores: PHARMA_STORES.map((store) => {
      const status = data.status.stores.find((row) => row.storeId === store.id);
      const meta = data.catalog.stores.find((row) => row.id === store.id);
      return {
        id: store.id,
        nameHe: store.nameHe,
        channel: store.channel,
        ok: status?.ok ?? false,
        itemCount: status?.itemCount ?? 0,
        promoCount: status?.promoCount ?? 0,
        branchId: status?.branchId ?? store.branchId,
        error: status?.error ?? null,
        updatedAt: meta?.updatedAt || status?.updatedAt || "",
        source: status?.source ?? null,
      };
    }),
  });
}
