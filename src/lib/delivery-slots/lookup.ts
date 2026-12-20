import { deliveryCacheKey, sanitizeAddressInput } from "./address";
import {
  DELIVERY_CACHE_TTL_MS,
  getDeliveryCache,
  setDeliveryCache,
} from "./cache";
import { geocodeAddress } from "./geocode";
import { lookupHatziHinam } from "./hatzi-hinam";
import { CHAIN_TIMEOUT_MS, withTimeout } from "./http";
import { lookupRamiLevy } from "./rami-levy";
import { lookupCarrefour, lookupMahsaneiHashuk } from "./self-point";
import { lookupShufersal } from "./shufersal";
import { lookupVictory } from "./victory";
import { lookupWolt } from "./wolt";
import {
  DELIVERY_STORE_IDS,
  unavailableResult,
  type DeliveryAddressInput,
  type DeliverySlotsResponse,
  type DeliveryStoreId,
  type ResolvedDeliveryAddress,
  type StoreDeliveryResult,
} from "./types";

export type ChainLookup = (
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
  now?: Date,
) => Promise<StoreDeliveryResult>;

const DEFAULT_LOOKUPS: Record<DeliveryStoreId, ChainLookup> = {
  shufersal: lookupShufersal,
  "rami-levy": lookupRamiLevy,
  victory: lookupVictory,
  carrefour: lookupCarrefour,
  "mahsanei-hashuk": lookupMahsaneiHashuk,
  wolt: lookupWolt,
  "hatzi-hinam": (address, timeoutMs) => lookupHatziHinam(address, timeoutMs),
};

async function resolveAddress(input: DeliveryAddressInput): Promise<ResolvedDeliveryAddress | null> {
  const sanitized = sanitizeAddressInput(input);
  if (!sanitized) return null;
  const point = await geocodeAddress(sanitized);
  return {
    ...sanitized,
    houseNumber: sanitized.houseNumber || "1",
    lat: point?.lat ?? sanitized.lat,
    lon: point?.lon ?? sanitized.lon,
  };
}

export async function lookupDeliverySlots(
  input: DeliveryAddressInput,
  options: {
    refresh?: boolean;
    now?: Date;
    timeoutMs?: number;
    lookups?: Partial<Record<DeliveryStoreId, ChainLookup>>;
  } = {},
): Promise<DeliverySlotsResponse> {
  const now = options.now ?? new Date();
  const timeoutMs = options.timeoutMs ?? CHAIN_TIMEOUT_MS;
  const address = await resolveAddress(input);
  if (!address) {
    throw new Error("city is required");
  }

  const cacheKey = `slots:${deliveryCacheKey(address)}`;
  if (!options.refresh) {
    const cached = getDeliveryCache<DeliverySlotsResponse>(cacheKey, now.getTime());
    if (cached) return { ...cached, cached: true };
  }

  const lookups = { ...DEFAULT_LOOKUPS, ...options.lookups };
  const entries = await Promise.all(
    DELIVERY_STORE_IDS.map(async (storeId) => {
      try {
        const result = await withTimeout(
          lookups[storeId](address, timeoutMs, now),
          timeoutMs,
          storeId,
        );
        return [storeId, result] as const;
      } catch {
        return [storeId, unavailableResult(storeId)] as const;
      }
    }),
  );

  const stores = Object.fromEntries(entries) as Record<DeliveryStoreId, StoreDeliveryResult>;
  const response: DeliverySlotsResponse = {
    address,
    fetchedAt: now.toISOString(),
    cached: false,
    stores,
  };
  setDeliveryCache(cacheKey, response, DELIVERY_CACHE_TTL_MS, now.getTime());
  return response;
}
