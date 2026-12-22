import { NextRequest } from "next/server";
import { getRemoteFillStatus } from "@/lib/remote-fill-store";
import { remoteFillError, remoteFillJson, remoteFillOptions } from "@/lib/remote-fill-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return remoteFillOptions();
}

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get("code");
    const jobId = request.nextUrl.searchParams.get("jobId");
    const status = await getRemoteFillStatus(code, jobId);
    return remoteFillJson(status);
  } catch (error) {
    return remoteFillError(error, "could not read status");
  }
}
