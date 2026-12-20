export type CompactProduct = {
  n: string;
  m: string;
  q: number | null;
  u: string;
  w: 0 | 1;
};

export type CatalogFile = {
  updatedAt: string;
  products: Record<string, CompactProduct>;
};

export type StorePricesFile = {
  updatedAt: string;
  prices: Record<string, Record<string, [number, number | null]>>;
};

export type CompactPromo = {
  id: string;
  d: string;
  min: number;
  rate: number | null;
  price: number | null;
  club: boolean;
  coupon: boolean;
  start: string;
  end: string;
  items: string[];
  minSpend?: number | null;
};

export type PromosFile = {
  updatedAt: string;
  promos: Record<string, CompactPromo[]>;
};

export type SampleBasketFile = {
  updatedAt: string;
  items: Array<{ barcode: string; qty: number }>;
};
