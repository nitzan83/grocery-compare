import { NextResponse } from "next/server";
import { loadPharmaDataset } from "@/lib/pharma/catalog";

export const runtime = "nodejs";

export async function GET() {
  const data = loadPharmaDataset();
  const items = data.catalog.sample.map((item) => {
    const product = data.catalog.products[item.barcode];
    return {
      barcode: item.barcode,
      qty: item.qty,
      name: product?.n ?? item.barcode,
      manufacturer: product?.m ?? "",
    };
  });
  return NextResponse.json({ updatedAt: data.catalog.updatedAt, items });
}
