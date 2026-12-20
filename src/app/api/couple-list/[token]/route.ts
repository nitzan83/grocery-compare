import { NextRequest, NextResponse } from "next/server";
import {
  CoupleListError,
  getCoupleList,
  isValidCoupleListToken,
  parseCoupleListOp,
  patchCoupleList,
} from "@/lib/couple-list-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ token: string }> };

function jsonError(error: unknown) {
  if (error instanceof CoupleListError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
  }
  return NextResponse.json(
    { error: "could not update list" },
    { status: 500, headers: NO_STORE },
  );
}

async function readToken(context: RouteContext): Promise<string> {
  const { token } = await context.params;
  if (!isValidCoupleListToken(token)) {
    throw new CoupleListError("invalid token", 400);
  }
  return token;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const token = await readToken(context);
    const list = await getCoupleList(token);
    if (!list) {
      return NextResponse.json({ error: "list not found" }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ list }, { headers: NO_STORE });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400, headers: NO_STORE });
  }

  try {
    const token = await readToken(context);
    const op = parseCoupleListOp(body);
    const list = await patchCoupleList(token, op);
    return NextResponse.json({ list }, { headers: NO_STORE });
  } catch (error) {
    return jsonError(error);
  }
}
