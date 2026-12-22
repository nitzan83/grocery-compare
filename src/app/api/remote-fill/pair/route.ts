import { createRemoteFillPairing } from "@/lib/remote-fill-store";
import { remoteFillError, remoteFillJson, remoteFillOptions } from "@/lib/remote-fill-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return remoteFillOptions();
}

export async function POST() {
  try {
    const pairing = await createRemoteFillPairing();
    return remoteFillJson(pairing, 201);
  } catch (error) {
    return remoteFillError(error, "could not create pairing");
  }
}
