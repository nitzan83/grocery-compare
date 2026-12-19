import { NextResponse } from "next/server";
import { loadDataset } from "@/lib/dataset";
import { STORES } from "@/lib/stores";

export const runtime = "nodejs";

export async function GET() {
  const data = loadDataset();
  return NextResponse.json({
    syncedAt: data.status.syncedAt,
    stores: STORES.map((store) => {
      const status = data.status.stores.find((row) => row.storeId === store.id);
      return {
        id: store.id,
        nameHe: store.nameHe,
        ok: status?.ok ?? false,
        itemCount: status?.itemCount ?? 0,
        promoCount: status?.promoCount ?? 0,
        branchId: status?.branchId ?? null,
        error: status?.error ?? null,
        deliveryFee: store.deliveryFee,
        deliveryFeeStatus: store.deliveryFeeStatus,
      };
    }),
  });
}
