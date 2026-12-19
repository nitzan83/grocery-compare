import { NextResponse } from "next/server";
import { loadDataset } from "@/lib/dataset";

export const runtime = "nodejs";

export async function GET() {
  const data = loadDataset();
  const items = data.sample.items.map((item) => {
    const product = data.catalog.products[item.barcode];
    return {
      barcode: item.barcode,
      qty: item.qty,
      name: product?.n ?? item.barcode,
      manufacturer: product?.m ?? "",
    };
  });
  return NextResponse.json({ updatedAt: data.sample.updatedAt, items });
}
