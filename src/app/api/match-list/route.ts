import { NextRequest, NextResponse } from "next/server";
import { matchParsedLines, matchShoppingList } from "@/lib/list-match";
import { matchPharmaParsedLines, matchPharmaShoppingList } from "@/lib/pharma/list-match";
import type { ParsedListLine } from "@/lib/list-parser";

export const runtime = "nodejs";

const MAX_TEXT = 12000;
const MAX_LINES = 50;

function asParsedLines(value: unknown): ParsedListLine[] | null {
  if (!Array.isArray(value)) return null;
  const lines: ParsedListLine[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const item = row as { rawLine?: unknown; query?: unknown; quantity?: unknown };
    const query = typeof item.query === "string" ? item.query.trim() : "";
    if (!query) continue;
    lines.push({
      rawLine: typeof item.rawLine === "string" ? item.rawLine : query,
      query: query.slice(0, 80),
      quantity: Math.min(99, Math.max(1, Number(item.quantity) || 1)),
    });
    if (lines.length >= MAX_LINES) break;
  }
  return lines;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const payload = body as { text?: unknown; lines?: unknown; mode?: unknown };
  const pharma = payload.mode === "pharma" || request.nextUrl.searchParams.get("mode") === "pharma";
  if (typeof payload.text === "string") {
    if (payload.text.length > MAX_TEXT) {
      return NextResponse.json({ error: "list too long" }, { status: 400 });
    }
    const items = (pharma ? matchPharmaShoppingList(payload.text) : matchShoppingList(payload.text)).slice(
      0,
      MAX_LINES,
    );
    return NextResponse.json({ items });
  }

  const lines = asParsedLines(payload.lines);
  if (!lines) {
    return NextResponse.json({ error: "text or lines required" }, { status: 400 });
  }
  return NextResponse.json({ items: pharma ? matchPharmaParsedLines(lines) : matchParsedLines(lines) });
}
