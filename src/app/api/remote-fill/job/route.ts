import { NextRequest } from "next/server";
import { patchRemoteFillJob } from "@/lib/remote-fill-store";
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

export async function PATCH(request: NextRequest) {
  try {
    const body = (await readJsonBody(request)) as {
      code?: unknown;
      secret?: unknown;
      jobId?: unknown;
      status?: unknown;
      progress?: unknown;
      error?: unknown;
    };
    const status = await patchRemoteFillJob({
      code: body.code,
      secret: body.secret,
      jobId: body.jobId,
      status: body.status,
      progress: body.progress,
      error: body.error,
    });
    return remoteFillJson(status);
  } catch (error) {
    return remoteFillError(error, "could not update job");
  }
}
