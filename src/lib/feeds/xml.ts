import { XMLParser } from "fast-xml-parser";
import type { PriceItem, Promotion, PromoItemRef } from "./types";

const parser = new XMLParser({
  ignoreAttributes: false,
  trimValues: true,
  parseTagValue: false,
  isArray: (name) =>
    ["Item", "Promotion", "PromotionItem", "Store", "SubChain", "Group"].includes(name),
});

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (typeof value === "object" && value !== null && "#text" in value) {
    return text((value as { "#text": unknown })["#text"]);
  }
  return "";
}

function num(value: unknown): number | null {
  const raw = text(value).replace(",", ".");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstText(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    if (key in obj) {
      const value = text(obj[key]);
      if (value) return value;
    }
  }
  return "";
}

function clubOnly(clubRaw: string): boolean {
  const trimmed = clubRaw.trim();
  if (!trimmed) return false;
  const leading = trimmed.match(/^(\d+)/);
  if (leading) return leading[1] !== "0";
  return trimmed !== "0";
}

function collectItems(root: Record<string, unknown>): Record<string, unknown>[] {
  const itemsNode = (root.Items ?? root.items) as Record<string, unknown> | undefined;
  if (!itemsNode) return [];
  return asArray(itemsNode.Item as Record<string, unknown> | Record<string, unknown>[]);
}

export function parsePriceXml(xml: string): {
  chainId: string;
  storeId: string;
  items: PriceItem[];
} {
  const doc = parser.parse(xml) as Record<string, unknown>;
  const root = (doc.Root ?? doc.root ?? doc) as Record<string, unknown>;
  const items: PriceItem[] = [];

  for (const raw of collectItems(root)) {
    const itemCode = firstText(raw, ["ItemCode", "Itemcode"]);
    const itemPrice = num(raw.ItemPrice);
    if (!itemCode || itemPrice == null) continue;
    const status = firstText(raw, ["ItemStatus"]);
    if (status === "0") continue;

    items.push({
      itemCode,
      itemName: firstText(raw, ["ItemName", "ItemNm", "ManufactureItemDescription"]),
      manufacturer: firstText(raw, ["ManufactureName", "ManufacturerName"]),
      quantity: num(raw.Quantity),
      unitQty: firstText(raw, ["UnitQty"]),
      unitOfMeasure: firstText(raw, ["UnitOfMeasure"]),
      weighted: ["1", "true"].includes(
        firstText(raw, ["bIsWeighted", "blsWeighted", "BIsWeighted"]).toLowerCase(),
      ),
      qtyInPackage: num(raw.QtyInPackage),
      itemPrice,
      unitOfMeasurePrice: num(raw.UnitOfMeasurePrice),
      itemStatus: status,
      priceUpdateTime: firstText(raw, ["PriceUpdateTime", "PriceUpdateDate"]),
    });
  }

  return {
    chainId: firstText(root, ["ChainID", "ChainId"]),
    storeId: firstText(root, ["StoreID", "StoreId"]),
    items,
  };
}

function promoItemsFromShufersal(promo: Record<string, unknown>): PromoItemRef[] {
  const groupsNode = promo.Groups as Record<string, unknown> | undefined;
  const groups = asArray(groupsNode?.Group as Record<string, unknown> | Record<string, unknown>[]);
  const items: PromoItemRef[] = [];
  for (const group of groups) {
    const promoItemsNode = group.PromotionItems as Record<string, unknown> | undefined;
    const promoItems = asArray(
      promoItemsNode?.PromotionItem as Record<string, unknown> | Record<string, unknown>[],
    );
    for (const item of promoItems) {
      const itemCode = firstText(item, ["ItemCode"]);
      if (!itemCode) continue;
      items.push({
        itemCode,
        minQty: num(item.MinQty) ?? 1,
        discountRate: num(item.DiscountRate),
        discountedPrice: num(item.DiscountedPrice),
      });
    }
  }
  return items;
}

function promoItemsFromCerberus(promo: Record<string, unknown>): PromoItemRef[] {
  const node = promo.PromotionItems as Record<string, unknown> | undefined;
  const rows = asArray(node?.Item as Record<string, unknown> | Record<string, unknown>[]);
  const minQty = num(promo.MinQty) ?? 1;
  const discountRate = num(promo.DiscountRate);
  const discountedPrice = num(promo.DiscountedPrice);
  return rows
    .map((item) => firstText(item, ["ItemCode"]))
    .filter(Boolean)
    .map((itemCode) => ({
      itemCode,
      minQty,
      discountRate,
      discountedPrice,
    }));
}

function readClubId(promo: Record<string, unknown>): string {
  const direct = firstText(promo, ["ClubID", "ClubId"]);
  if (direct) return direct;
  const restrictions = promo.AdditionalRestrictions as Record<string, unknown> | undefined;
  const clubs = restrictions?.Clubs as Record<string, unknown> | undefined;
  if (clubs) return text(clubs.ClubId ?? clubs.ClubID);
  return "";
}

function readCoupon(promo: Record<string, unknown>): boolean {
  const direct = firstText(promo, ["AdditionalIsCoupon"]);
  if (direct) return direct === "1";
  const restrictions = promo.AdditionalRestrictions as Record<string, unknown> | undefined;
  return text(restrictions?.AdditionalIsCoupon) === "1";
}

function readMinPurchaseAmount(promo: Record<string, unknown>): number | null {
  const keys = [
    "MinPurchaseAmount",
    "MinimumPurchaseAmount",
    "MinPurchase",
    "MinAmount",
    "MinimumAmount",
  ];
  for (const key of keys) {
    if (!(key in promo)) continue;
    const value = num(promo[key]);
    if (value != null && value > 0) return value;
  }
  const restrictions = promo.AdditionalRestrictions as Record<string, unknown> | undefined;
  if (restrictions) {
    for (const key of keys) {
      if (!(key in restrictions)) continue;
      const value = num(restrictions[key]);
      if (value != null && value > 0) return value;
    }
  }
  return null;
}

export function parsePromoXml(xml: string): {
  chainId: string;
  storeId: string;
  promotions: Promotion[];
} {
  const doc = parser.parse(xml) as Record<string, unknown>;
  const root = (doc.Root ?? doc.root ?? doc) as Record<string, unknown>;
  const promotionsNode = (root.Promotions ?? root.promotions) as
    | Record<string, unknown>
    | undefined;
  const rawPromos = asArray(
    promotionsNode?.Promotion as Record<string, unknown> | Record<string, unknown>[],
  );

  const promotions: Promotion[] = rawPromos.map((promo) => {
    const nestedItems = promoItemsFromShufersal(promo);
    const items = nestedItems.length > 0 ? nestedItems : promoItemsFromCerberus(promo);
    const clubId = readClubId(promo);
    const first = items[0];
    return {
      promotionId: firstText(promo, ["PromotionID", "PromotionId"]),
      description: firstText(promo, ["PromotionDescription"]),
      minQty: first?.minQty ?? num(promo.MinQty) ?? 1,
      discountRate: first?.discountRate ?? num(promo.DiscountRate),
      discountedPrice: first?.discountedPrice ?? num(promo.DiscountedPrice),
      clubId,
      clubOnly: clubOnly(clubId),
      start: firstText(promo, [
        "PromotionStartDateTime",
        "PromotionStartDate",
      ]),
      end: firstText(promo, ["PromotionEndDateTime", "PromotionEndDate"]),
      isCoupon: readCoupon(promo),
      minPurchaseAmount: readMinPurchaseAmount(promo),
      items,
    };
  });

  return {
    chainId: firstText(root, ["ChainID", "ChainId"]),
    storeId: firstText(root, ["StoreID", "StoreId"]),
    promotions,
  };
}

export function parseStoresXml(xml: string): Array<{
  storeId: string;
  storeName: string;
  storeType: string;
  address: string;
}> {
  const doc = parser.parse(xml) as Record<string, unknown>;
  const root = (doc.Root ?? doc.root ?? doc) as Record<string, unknown>;
  const found: Array<{
    storeId: string;
    storeName: string;
    storeType: string;
    address: string;
  }> = [];

  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const obj = node as Record<string, unknown>;
    if ("StoreID" in obj || "StoreId" in obj) {
      found.push({
        storeId: firstText(obj, ["StoreID", "StoreId"]),
        storeName: firstText(obj, ["StoreName"]),
        storeType: firstText(obj, ["StoreType"]),
        address: firstText(obj, ["Address"]),
      });
    }
    for (const value of Object.values(obj)) walk(value);
  };
  walk(root);
  return found;
}
