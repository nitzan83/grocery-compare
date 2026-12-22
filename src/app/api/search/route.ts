import { NextRequest, NextResponse } from "next/server";
import { searchPharmaProducts } from "@/lib/pharma/search";
import { searchProducts } from "@/lib/search";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  if (q.trim().length > 80) {
    return NextResponse.json({ error: "query too long" }, { status: 400 });
  }
  const mode = request.nextUrl.searchParams.get("mode");
  const results = mode === "pharma" ? searchPharmaProducts(q, 20) : searchProducts(q, 20);
  return NextResponse.json({ results });
}
