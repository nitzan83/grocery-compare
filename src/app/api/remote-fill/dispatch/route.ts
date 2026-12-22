import { NextRequest } from "next/server";
import { dispatchRemoteFillJob } from "@/lib/remote-fill-store";
import {
  readJsonBody,
  remoteFillError,
  remoteFillJson,
  remoteFillOptions,
} from "@/lib/remote-fill-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return remoteFillOptions();
}

export async function POST(request: NextRequest) {
  try {
    const body = (await readJsonBody(request)) as {
      code?: unknown;
      storeId?: unknown;
      items?: unknown;
    };
    const result = await dispatchRemoteFillJob({
      code: body.code,
      storeId: body.storeId,
      items: body.items,
    });
    return remoteFillJson(result);
  } catch (error) {
    return remoteFillError(error, "could not dispatch job");
  }
}
