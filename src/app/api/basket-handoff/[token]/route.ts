import { NextRequest } from "next/server";
import { basketHandoffJson, basketHandoffOptions } from "@/lib/basket-handoff-http";
import {
  getBasketHandoff,
  publicBasketHandoffPayload,
} from "@/lib/basket-handoff-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ token: string }> };

export function OPTIONS() {
  return basketHandoffOptions();
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { token } = await context.params;
  const handoff = await getBasketHandoff(token);
  if (!handoff) {
    return basketHandoffJson({ error: "handoff not found" }, 404);
  }
  return basketHandoffJson(publicBasketHandoffPayload(handoff));
}
