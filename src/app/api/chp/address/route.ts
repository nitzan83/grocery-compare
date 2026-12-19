import { NextRequest, NextResponse } from "next/server";
import { resolveMajorCities, searchChpAddresses } from "@/lib/chp/address";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const cities = request.nextUrl.searchParams.get("cities") === "1";
  try {
    if (cities) {
      const results = await resolveMajorCities();
      return NextResponse.json({ results });
    }
    if (q.trim().length > 80) {
      return NextResponse.json({ error: "query too long" }, { status: 400 });
    }
    const results = await searchChpAddresses(q);
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json(
      {
        results: [],
        error: "לא ניתן לטעון כתובות מ-CHP כרגע.",
      },
      { status: 502 },
    );
  }
}
