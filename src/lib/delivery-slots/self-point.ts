import {
  BRANCH_CACHE_TTL_MS,
  getDeliveryCache,
  setDeliveryCache,
} from "./cache";
import { pointInLatLonPolygons } from "./geo";
import { fetchJsonChecked, IPHONE_SAFARI_UA } from "./http";
import { coveredSlotsResult } from "./result";
import { buildSlot } from "./slots";
import { parseIsraelLocalStamp } from "./time";
import {
  notCoveredResult,
  unavailableResult,
  type DeliveryStoreId,
  type ResolvedDeliveryAddress,
  type StoreDeliveryResult,
} from "./types";

type SelfPointArea = {
  id?: number;
  deliveryType?: number;
  polygons?: unknown;
};

type SelfPointBranch = {
  id?: number;
  areas?: SelfPointArea[];
};

type SelfPointSlot = {
  newFrom?: string;
  newTo?: string;
  isFull?: boolean;
  isActive?: boolean;
  deliveryTimePrice?: number | null;
};

type SelfPointDayGroup = {
  date?: string;
  times?: SelfPointSlot[];
};

const SELF_POINT_HEADERS = {
  Accept: "application/json",
};

function branchesUrl(origin: string, retailerId: number): string {
  return `${origin}/v2/retailers/${retailerId}/branches`;
}

function areasUrl(origin: string, retailerId: number, branchId: number, areaId: number): string {
  return `${origin}/v2/retailers/${retailerId}/branches/${branchId}/areas?deliveryTypeId=1&areaId=${areaId}&languageId=2`;
}

export function findSelfPointCoverage(
  branches: SelfPointBranch[],
  lat: number,
  lon: number,
): { branchId: number; areaId: number } | null {
  for (const branch of branches) {
    if (typeof branch.id !== "number") continue;
    for (const area of branch.areas ?? []) {
      if (area.deliveryType != null && area.deliveryType !== 1) continue;
      if (typeof area.id !== "number") continue;
      if (pointInLatLonPolygons(lat, lon, area.polygons)) {
        return { branchId: branch.id, areaId: area.id };
      }
    }
  }
  return null;
}

function collectSlotObjects(payload: unknown): SelfPointSlot[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as {
    times?: SelfPointSlot[];
    timesObject?: { times?: { localDelivery?: Record<string, unknown> } };
  };
  const collected: SelfPointSlot[] = [];
  const local = root.timesObject?.times?.localDelivery?.["1"];
  if (Array.isArray(local)) {
    for (const entry of local) {
      if (entry && typeof entry === "object" && Array.isArray((entry as SelfPointDayGroup).times)) {
        collected.push(...((entry as SelfPointDayGroup).times ?? []));
      } else if (entry && typeof entry === "object") {
        collected.push(entry as SelfPointSlot);
      }
    }
  }
  if (collected.length === 0 && Array.isArray(root.times)) collected.push(...root.times);
  return collected;
}

export function parseSelfPointSlots(payload: unknown, now = new Date()) {
  const slots = [];
  for (const raw of collectSlotObjects(payload)) {
    if (raw.isFull === true || raw.isActive === false) continue;
    if (!raw.newFrom || !raw.newTo) continue;
    const start = parseIsraelLocalStamp(raw.newFrom);
    const end = parseIsraelLocalStamp(raw.newTo);
    if (!start || !end) continue;
    const fee = typeof raw.deliveryTimePrice === "number" ? raw.deliveryTimePrice : null;
    const slot = buildSlot(start, end, fee, now);
    if (slot) slots.push(slot);
  }
  return slots;
}

async function loadBranches(
  cacheKey: string,
  origin: string,
  retailerId: number,
  timeoutMs: number,
): Promise<SelfPointBranch[]> {
  const cached = getDeliveryCache<SelfPointBranch[]>(cacheKey);
  if (cached) return cached;
  const payload = await fetchJsonChecked<{ branches?: SelfPointBranch[] }>(branchesUrl(origin, retailerId), {
    timeoutMs,
    userAgent: IPHONE_SAFARI_UA,
    headers: SELF_POINT_HEADERS,
  });
  const branches = Array.isArray(payload.branches) ? payload.branches : [];
  setDeliveryCache(cacheKey, branches, BRANCH_CACHE_TTL_MS);
  return branches;
}

export async function lookupSelfPoint(options: {
  storeId: Extract<DeliveryStoreId, "carrefour" | "mahsanei-hashuk">;
  origin: string;
  retailerId: number;
  address: ResolvedDeliveryAddress;
  timeoutMs: number;
  now?: Date;
}): Promise<StoreDeliveryResult> {
  const { storeId, origin, retailerId, address, timeoutMs, now = new Date() } = options;
  if (address.lat == null || address.lon == null) return unavailableResult(storeId);
  try {
    const branches = await loadBranches(`branches:${retailerId}`, origin, retailerId, timeoutMs);
    const match = findSelfPointCoverage(branches, address.lat, address.lon);
    if (!match) return notCoveredResult(storeId);
    const payload = await fetchJsonChecked<unknown>(
      areasUrl(origin, retailerId, match.branchId, match.areaId),
      {
        timeoutMs,
        userAgent: IPHONE_SAFARI_UA,
        headers: SELF_POINT_HEADERS,
      },
    );
    const slots = parseSelfPointSlots(payload, now);
    const fee =
      payload && typeof payload === "object" && typeof (payload as { deliveryAreaPrice?: unknown }).deliveryAreaPrice === "number"
        ? ((payload as { deliveryAreaPrice: number }).deliveryAreaPrice)
        : null;
    return coveredSlotsResult(storeId, slots, { fee }, now);
  } catch {
    return unavailableResult(storeId);
  }
}

export function lookupCarrefour(
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
  now = new Date(),
): Promise<StoreDeliveryResult> {
  return lookupSelfPoint({
    storeId: "carrefour",
    origin: "https://www.carrefour.co.il",
    retailerId: 1540,
    address,
    timeoutMs,
    now,
  });
}

export function lookupMahsaneiHashuk(
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
  now = new Date(),
): Promise<StoreDeliveryResult> {
  return lookupSelfPoint({
    storeId: "mahsanei-hashuk",
    origin: "https://www.mck.co.il",
    retailerId: 1107,
    address,
    timeoutMs,
    now,
  });
}
