import { NextRequest } from "next/server";
import { pollRemoteFillJob } from "@/lib/remote-fill-store";
import { remoteFillError, remoteFillJson, remoteFillOptions } from "@/lib/remote-fill-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return remoteFillOptions();
}

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get("code");
    const secret = request.nextUrl.searchParams.get("secret");
    const job = await pollRemoteFillJob(code, secret);
    return remoteFillJson({ job });
  } catch (error) {
    return remoteFillError(error, "could not poll job");
  }
}
