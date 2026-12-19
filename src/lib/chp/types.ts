export type ChpAddress = {
  label: string;
  cityId: string;
  streetId: string;
};

export type ChpAddressSuggestion = ChpAddress & {
  id: string;
};

export type ChpBranchPrice = {
  chainName: string;
  branchName: string;
  branchAddress: string;
  price: number;
  promoText: string | null;
  promoPrice: number | null;
};

export type ChpProductResult = {
  barcode: string;
  productName: string | null;
  found: boolean;
  branches: ChpBranchPrice[];
  error: string | null;
  unavailable: boolean;
  fetchedAt: string;
};

export type ChpBasketItem = {
  barcode: string;
  qty: number;
};

export type ChpComparedLine = {
  barcode: string;
  name: string;
  qty: number;
  found: boolean;
  unitPrice: number | null;
  lineTotal: number | null;
  promoText: string | null;
  promoPrice: number | null;
  unitPriceText: string | null;
};

export type ChpBranchComparison = {
  branchId: string;
  chainName: string;
  branchName: string;
  branchAddress: string;
  coverage: number;
  basketSize: number;
  fullCoverage: boolean;
  itemsSubtotal: number;
  total: number | null;
  savingsVsHighestComplete: number | null;
  cheapestComplete: boolean;
  missing: Array<{ barcode: string; name: string }>;
  lines: ChpComparedLine[];
  fetchedAt: string;
};

export type ChpCompareResponse = {
  source: "CHP";
  sourceUrl: "https://chp.co.il/";
  fetchedAt: string;
  address: ChpAddress;
  basketSize: number;
  branches: ChpBranchComparison[];
  failedBarcodes: Array<{ barcode: string; error: string }>;
  missingBarcodes: string[];
  message: string | null;
};
