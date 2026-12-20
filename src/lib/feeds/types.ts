export type FeedFileKind = "stores" | "pricefull" | "price" | "promofull" | "promo";

export type RemoteFile = {
  name: string;
  url: string;
  kind: FeedFileKind;
  storeId: string | null;
  publishedAt: string | null;
  size?: number;
};

export type PriceItem = {
  itemCode: string;
  itemName: string;
  manufacturer: string;
  quantity: number | null;
  unitQty: string;
  unitOfMeasure: string;
  weighted: boolean;
  qtyInPackage: number | null;
  itemPrice: number;
  unitOfMeasurePrice: number | null;
  itemStatus: string;
  priceUpdateTime: string;
};

export type PromoItemRef = {
  itemCode: string;
  minQty: number;
  discountRate: number | null;
  discountedPrice: number | null;
};

export type Promotion = {
  promotionId: string;
  description: string;
  minQty: number;
  discountRate: number | null;
  discountedPrice: number | null;
  clubId: string;
  clubOnly: boolean;
  start: string;
  end: string;
  isCoupon: boolean;
  minPurchaseAmount: number | null;
  items: PromoItemRef[];
};

export type StoreSyncStatus = {
  storeId: string;
  nameHe: string;
  ok: boolean;
  branchId: string | null;
  itemCount: number;
  promoCount: number;
  priceFile: string | null;
  promoFile: string | null;
  error: string | null;
  httpStatus: number | null;
  syncedAt: string;
};

export type SyncStatusFile = {
  syncedAt: string;
  stores: StoreSyncStatus[];
};
