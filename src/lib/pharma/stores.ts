export type PharmaChannel = "online" | "in-store";

export type PharmaStoreDefinition = {
  id: "super-pharm" | "be-pharm" | "good-pharm" | "shufersal";
  nameHe: string;
  channel: PharmaChannel;
  chainId: string;
  branchId: string;
  searchUrl: string;
  sourceNote: string;
  badgeHe: string;
};

export const PHARMA_STORES: PharmaStoreDefinition[] = [
  {
    id: "super-pharm",
    nameHe: "סופר-פארם אונליין",
    channel: "online",
    chainId: "7290172900007",
    branchId: "667",
    searchUrl: "https://shop.super-pharm.co.il/search?q=",
    sourceNote:
      "משלוח אונליין: ₪22.90 עד ₪299, ₪14.90 מעל ₪299. איסוף מסניף ₪4.90, חינם מעל ₪150.",
    badgeHe: "משלוח אונליין",
  },
  {
    id: "be-pharm",
    nameHe: "Be — מחיר סניף",
    channel: "in-store",
    chainId: "7290027600007",
    branchId: "026",
    searchUrl: "https://www.shufersal.co.il/online/he/search?text=",
    sourceNote: "מחיר סניף · משלוח דרך וולט או שופרסל אונליין",
    badgeHe: "מחיר סניף",
  },
  {
    id: "good-pharm",
    nameHe: "גוד פארם — מחיר סניף",
    channel: "in-store",
    chainId: "7290058197699",
    branchId: "051",
    searchUrl: "https://www.goodpharm.co.il/?s=",
    sourceNote: "מחיר סניף · ללא דמי משלוח",
    badgeHe: "מחיר סניף",
  },
];

export const SHUFERSAL_BENCHMARK: PharmaStoreDefinition = {
  id: "shufersal",
  nameHe: "שופרסל אונליין",
  channel: "online",
  chainId: "7290027600007",
  branchId: "413",
  searchUrl: "https://www.shufersal.co.il/online/he/search?text=",
  sourceNote: "השוואת משלוח אונליין לפי ברקוד מדויק מקטלוג הסופרמרקטים",
  badgeHe: "משלוח אונליין",
};

export const PHARMA_CHAIN_IDS = PHARMA_STORES.map((store) => store.id);

export function getPharmaStore(id: string): PharmaStoreDefinition | undefined {
  if (id === SHUFERSAL_BENCHMARK.id) return SHUFERSAL_BENCHMARK;
  return PHARMA_STORES.find((store) => store.id === id);
}
