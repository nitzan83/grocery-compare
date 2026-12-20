import { NextRequest, NextResponse } from "next/server";
import { lookupDeliverySlots } from "@/lib/delivery-slots/lookup";
import type { DeliveryAddressInput } from "@/lib/delivery-slots/types";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const raw = (body ?? {}) as DeliveryAddressInput & { refresh?: boolean };
  if (typeof raw.city !== "string" || raw.city.trim().length === 0) {
    return NextResponse.json({ error: "city is required" }, { status: 400 });
  }
  if (raw.city.trim().length > 80) {
    return NextResponse.json({ error: "city too long" }, { status: 400 });
  }
  try {
    const result = await lookupDeliverySlots(
      {
        city: raw.city,
        street: typeof raw.street === "string" ? raw.street : undefined,
        houseNumber: typeof raw.houseNumber === "string" ? raw.houseNumber : undefined,
        lat: typeof raw.lat === "number" ? raw.lat : undefined,
        lon: typeof raw.lon === "number" ? raw.lon : undefined,
      },
      { refresh: raw.refresh === true },
    );
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "לא ניתן לבדוק זמני משלוח כרגע." }, { status: 502 });
  }
}
