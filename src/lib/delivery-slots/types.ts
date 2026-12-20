export const DELIVERY_STORE_IDS = [
  "shufersal",
  "rami-levy",
  "victory",
  "carrefour",
  "mahsanei-hashuk",
  "wolt",
  "hatzi-hinam",
] as const;

export type DeliveryStoreId = (typeof DELIVERY_STORE_IDS)[number];

export type DeliveryLookupStatus =
  | "ok"
  | "not_covered"
  | "login_required"
  | "unavailable";

export type DeliverySlot = {
  start: string;
  end: string;
  label: string;
  fee: number | null;
};

export type StoreDeliveryResult = {
  storeId: DeliveryStoreId;
  status: DeliveryLookupStatus;
  covered: boolean;
  slots: DeliverySlot[];
  nextSlot: DeliverySlot | null;
  etaLabel: string | null;
  earliestAt: string | null;
  note: string | null;
  fee: number | null;
};

export type DeliveryAddressInput = {
  city: string;
  street?: string;
  houseNumber?: string;
  lat?: number;
  lon?: number;
};

export type ResolvedDeliveryAddress = {
  city: string;
  street: string;
  houseNumber: string;
  lat: number | null;
  lon: number | null;
};

export type DeliverySlotsResponse = {
  address: ResolvedDeliveryAddress;
  fetchedAt: string;
  cached: boolean;
  stores: Record<DeliveryStoreId, StoreDeliveryResult>;
};

export function isDeliveryStoreId(value: string): value is DeliveryStoreId {
  return (DELIVERY_STORE_IDS as readonly string[]).includes(value);
}

export function unavailableResult(
  storeId: DeliveryStoreId,
  note = "לא ניתן לבדוק כרגע",
): StoreDeliveryResult {
  return {
    storeId,
    status: "unavailable",
    covered: false,
    slots: [],
    nextSlot: null,
    etaLabel: null,
    earliestAt: null,
    note,
    fee: null,
  };
}

export function notCoveredResult(
  storeId: DeliveryStoreId,
  note = "לא מגיע לכתובת זו",
): StoreDeliveryResult {
  return {
    storeId,
    status: "not_covered",
    covered: false,
    slots: [],
    nextSlot: null,
    etaLabel: null,
    earliestAt: null,
    note,
    fee: null,
  };
}
