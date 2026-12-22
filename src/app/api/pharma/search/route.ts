import { NextRequest, NextResponse } from "next/server";
import { searchPharmaProducts } from "@/lib/pharma/search";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  if (q.trim().length > 80) {
    return NextResponse.json({ error: "query too long" }, { status: 400 });
  }
  return NextResponse.json({ results: searchPharmaProducts(q, 20) });
}
