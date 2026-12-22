import { NextRequest } from "next/server";
import {
  basketHandoffError,
  basketHandoffJson,
  basketHandoffOptions,
  readJsonBody,
} from "@/lib/basket-handoff-http";
import { createBasketHandoff } from "@/lib/basket-handoff-store";
import { requestOrigin } from "@/lib/public-app";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return basketHandoffOptions();
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonBody(request);
    const payload = (body ?? {}) as { storeId?: unknown; items?: unknown };
    const created = await createBasketHandoff({
      storeId: payload.storeId,
      items: payload.items,
      origin: requestOrigin(request),
    });
    return basketHandoffJson(
      {
        token: created.token,
        url: created.url,
        expiresAt: created.expiresAt,
        prompt: created.prompt,
      },
      201,
    );
  } catch (error) {
    return basketHandoffError(error, "could not create basket handoff");
  }
}
