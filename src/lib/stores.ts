export type FeeStatus = "verified" | "estimated" | "unverified";

export type FeedKind =
  | "shufersal"
  | "cerberus"
  | "laib"
  | "carrefour"
  | "wolt"
  | "hazi";

export type StoreDefinition = {
  id: string;
  nameHe: string;
  nameEn: string;
  feed: FeedKind;
  chainId?: string;
  branchIds: string[];
  cerberusUser?: string;
  portalUrl: string;
  deliveryFee: number | null;
  deliveryFeeStatus: FeeStatus;
  minOrder: number | null;
  minOrderStatus: FeeStatus;
  freeDeliveryThreshold: number | null;
  sourceUrl: string;
  sourceNote: string;
};

export const STORES: StoreDefinition[] = [
  {
    id: "shufersal",
    nameHe: "שופרסל אונליין",
    nameEn: "Shufersal Online",
    feed: "shufersal",
    chainId: "7290027600007",
    branchIds: ["413"],
    portalUrl: "https://prices.shufersal.co.il",
    deliveryFee: 35.9,
    deliveryFeeStatus: "estimated",
    minOrder: null,
    minOrderStatus: "unverified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://www.shufersal.co.il/online/",
    sourceNote: "לפי דיווחי עיתונות (תקנון ישן מציין 29.90 ₪)",
  },
  {
    id: "rami-levy",
    nameHe: "רמי לוי אונליין",
    nameEn: "Rami Levy Online",
    feed: "cerberus",
    chainId: "7290058140886",
    branchIds: ["039"],
    cerberusUser: "RamiLevi",
    portalUrl: "https://url.publishedprices.co.il",
    deliveryFee: 35.9,
    deliveryFeeStatus: "verified",
    minOrder: null,
    minOrderStatus: "unverified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://www.rami-levy.co.il/he/orders-and-deliveries",
    sourceNote: "מאתר רמי לוי אונליין",
  },
  {
    id: "mahsanei-hashuk",
    nameHe: "מחסני השוק אונליין",
    nameEn: "Mahsanei Hashuk Online",
    feed: "laib",
    chainId: "7290661400001",
    branchIds: ["97"],
    portalUrl: "https://laibcatalog.co.il",
    deliveryFee: 35.9,
    deliveryFeeStatus: "estimated",
    minOrder: null,
    minOrderStatus: "unverified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://www.ynet.co.il/economy/article/bjpwhufezl",
    sourceNote: "לפי דיווחי עיתונות",
  },
  {
    id: "carrefour",
    nameHe: "קרפור אונליין",
    nameEn: "Carrefour Online",
    feed: "carrefour",
    chainId: "7290055700007",
    branchIds: ["471"],
    portalUrl: "https://prices.carrefour.co.il",
    deliveryFee: 35.9,
    deliveryFeeStatus: "verified",
    minOrder: null,
    minOrderStatus: "unverified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://www.carrefour.co.il",
    sourceNote: "מדיניות משלוחים רשמית של קרפור",
  },
  {
    id: "victory",
    nameHe: "ויקטורי אונליין",
    nameEn: "Victory Online",
    feed: "laib",
    chainId: "7290696200003",
    branchIds: ["97"],
    portalUrl: "https://laibcatalog.co.il",
    deliveryFee: 35.9,
    deliveryFeeStatus: "verified",
    minOrder: 250,
    minOrderStatus: "verified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://www.victoryonline.co.il/terms",
    sourceNote: "מתקנון ויקטורי אונליין",
  },
  {
    id: "wolt",
    nameHe: "Wolt Market",
    nameEn: "Wolt Market",
    feed: "wolt",
    chainId: "7290058249350",
    branchIds: ["016", "001"],
    portalUrl: "https://wm-gateway.wolt.com/isr-prices/public/v1/index.html",
    deliveryFee: null,
    deliveryFeeStatus: "unverified",
    minOrder: null,
    minOrderStatus: "unverified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://wolt.com",
    sourceNote: "תלוי בכתובת (Wolt+ ללא דמי משלוח)",
  },
  {
    id: "tiv-taam",
    nameHe: "טיב טעם אונליין",
    nameEn: "Tiv Taam Online",
    feed: "cerberus",
    chainId: "7290873255550",
    branchIds: ["502", "512", "514", "515", "519"],
    cerberusUser: "TivTaam",
    portalUrl: "https://url.publishedprices.co.il",
    deliveryFee: 29.9,
    deliveryFeeStatus: "estimated",
    minOrder: 300,
    minOrderStatus: "estimated",
    freeDeliveryThreshold: 750,
    sourceUrl: "https://www.tivtaam.co.il/terms-and-conditions",
    sourceNote:
      "התקנון מציין שדמי המשלוח מוצגים בסל. 29.90 ₪ ומינימום 300 ₪ מדווחים ממקורות שבדקו את האתר; לא אומתו ישירות מכאן. משלוח חינם מעל 750 ₪ מדווח עד 31.12.2027.",
  },
  {
    id: "hatzi-hinam",
    nameHe: "חצי חינם אונליין",
    nameEn: "Hatzi Hinam",
    feed: "hazi",
    chainId: "7290700100008",
    branchIds: ["103"],
    portalUrl: "https://shop.hazi-hinam.co.il/Prices",
    deliveryFee: 35.9,
    deliveryFeeStatus: "verified",
    minOrder: 500,
    minOrderStatus: "verified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://shop.hazi-hinam.co.il",
    sourceNote: "מתקנון חצי חינם אונליין",
  },
  {
    id: "keshet",
    nameHe: "קשת טעמים אונליין",
    nameEn: "Keshet Taamim",
    feed: "cerberus",
    chainId: "7290785400000",
    branchIds: ["116", "120"],
    cerberusUser: "Keshet",
    portalUrl: "https://url.publishedprices.co.il",
    deliveryFee: 35.9,
    deliveryFeeStatus: "estimated",
    minOrder: 350,
    minOrderStatus: "estimated",
    freeDeliveryThreshold: 750,
    sourceUrl: "https://www.ramzii.co.il/delivery-fees",
    sourceNote:
      "מקורות ציבוריים חלוקים על דמי המשלוח (29.90/35.90). מוצג 35.90 ₪ כהערכה בלבד. מינימום 350 ₪ לא אומת מול האתר.",
  },
  {
    id: "yochananof",
    nameHe: "יוחננוף",
    nameEn: "Yochananof",
    feed: "cerberus",
    chainId: "7290803800003",
    branchIds: [],
    cerberusUser: "yohananof",
    portalUrl: "https://url.publishedprices.co.il",
    deliveryFee: null,
    deliveryFeeStatus: "unverified",
    minOrder: null,
    minOrderStatus: "unverified",
    freeDeliveryThreshold: null,
    sourceUrl: "https://www.yochananof.co.il",
    sourceNote:
      "יוחננוף מציעה בעיקר איסוף עצמי ולא משלוח ביתי קבוע. דמי שירות לא אומתו כאן.",
  },
];

export function getStore(id: string): StoreDefinition | undefined {
  return STORES.find((store) => store.id === id);
}
