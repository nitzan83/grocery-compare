#!/usr/bin/env node
/**
 * Sync official Israeli Price Transparency feeds for Super-Pharm online (667),
 * Be in-store (026) and Good Pharm in-store (051) into data/pharma-catalog.json.
 *
 * Never fabricates prices, barcodes, or delivery fees. Failed feeds are recorded
 * honestly in data/pharma-sync-status.json.
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, inflateRawSync } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { XMLParser } from "fast-xml-parser";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data");
const UA =
  "GroceryCompare/1.0 (Israeli price transparency ingest; +https://github.com/nitzan83/grocery-compare)";

const PHARMA_STORES = [
  {
    id: "super-pharm",
    nameHe: "סופר-פארם אונליין",
    channel: "online",
    chainId: "7290172900007",
    branchId: "667",
    branchName: "סופר-פארם אתר סחר",
    searchUrl: "https://shop.super-pharm.co.il/search?q=",
    sourceNote:
      "משלוח אונליין: ₪22.90 עד ₪299, ₪14.90 מעל ₪299. איסוף מסניף ₪4.90, חינם מעל ₪150.",
  },
  {
    id: "be-pharm",
    nameHe: "Be — מחיר סניף",
    channel: "in-store",
    chainId: "7290027600007",
    branchId: "026",
    branchName: "BE בלוך גבעתיים",
    searchUrl: "https://www.shufersal.co.il/online/he/search?text=",
    sourceNote: "מחיר סניף · משלוח דרך וולט או שופרסל אונליין",
  },
  {
    id: "good-pharm",
    nameHe: "גוד פארם — מחיר סניף",
    channel: "in-store",
    chainId: "7290058197699",
    branchId: "051",
    branchName: "כיכר רבין ת\"א בלוך 2",
    searchUrl: "https://www.goodpharm.co.il/?s=",
    sourceNote: "מחיר סניף · ללא דמי משלוח",
  },
];

const CATEGORY_KEEP =
  /חיתול|פמפרס|האגיס|טיטול|מטרנה|סימילאק|נוטרילון|תרכובת מזון|מזון לתינוק|תמ["״']?ל|מגבונ|שמפו|מרכך|אלסבון|תחליב רחצה|סבון|משחת שינ|משחה שינ|קולגייט|סנסודי|אורל.?בי|תינוק|בייבי|החתלה|מוצץ|בקבוק|ויטמין|אקמול|נורופן|אופטלגין|דאודורנט|תחבוש|טמפון|היגיינ/i;

const SAMPLE_RULES = [
  { include: /פמפרס|האגיס/, extra: /חיתול|מכנס|פנטס|שלב|מידה/, exclude: /שחיה|מגבונ|סבון/ },
  { include: /סימילאק|מטרנה|נוטרילון/, extra: /שלב|מהדרין|גולד|אקסטרה/, exclude: /דייס|חטיף|מעדן/ },
  { include: /מגבונ/, extra: /האגיס|בייבי|תינוק|רביעי/, exclude: /איפור|פנים|הסרת/ },
  { include: /שמפו/, extra: /פנטן|הד.?אנד|שולדרס|תינוק|בייבי/, exclude: /מרכך|מארז|סט / },
  { include: /משח/, extra: /שינ|קולגייט|סנסודי/, exclude: /החתלה|תינוק|פנים/ },
];

const parser = new XMLParser({
  ignoreAttributes: false,
  trimValues: true,
  parseTagValue: false,
  htmlEntities: true,
  isArray: (name) =>
    ["Item", "Promotion", "PromotionItem", "Store", "SubChain", "Group"].includes(name),
});

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (typeof value === "object" && value !== null && "#text" in value) {
    return text(value["#text"]);
  }
  return "";
}

function num(value) {
  const raw = text(value).replace(",", ".");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstText(obj, keys) {
  for (const key of keys) {
    if (key in obj) {
      const value = text(obj[key]);
      if (value) return value;
    }
  }
  return "";
}

function digitsOnly(value) {
  return String(value).replace(/\D+/g, "");
}

function stripLeadingZeros(value) {
  const stripped = value.replace(/^0+/, "");
  return stripped.length > 0 ? stripped : "0";
}

function matchKey(itemCode, storeId) {
  const trimmed = String(itemCode ?? "").trim();
  if (!trimmed) return null;
  const digits = digitsOnly(trimmed);
  if (!digits) return null;
  const normalized = stripLeadingZeros(digits);
  if (normalized.length < 7) return `plu:${storeId}:${normalized}`;
  return normalized;
}

function decodeFeedBuffer(buffer) {
  let payload = buffer;
  if (payload.length >= 2 && payload[0] === 0x1f && payload[1] === 0x8b) {
    payload = gunzipSync(payload);
  } else if (payload.length >= 4 && payload.readUInt32LE(0) === 0x04034b50) {
    payload = unzipFirstFile(payload);
  }
  if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
    return payload.subarray(2).toString("utf16le");
  }
  if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
    const swapped = Buffer.alloc(payload.length - 2);
    for (let i = 2; i + 1 < payload.length; i += 2) {
      swapped[i - 2] = payload[i + 1];
      swapped[i - 1] = payload[i];
    }
    return swapped.toString("utf16le");
  }
  if (payload.length >= 3 && payload[0] === 0xef && payload[1] === 0xbb && payload[2] === 0xbf) {
    return payload.subarray(3).toString("utf8");
  }
  return payload.toString("utf8");
}

function unzipFirstFile(buffer) {
  if (buffer.length < 30 || buffer.readUInt32LE(0) !== 0x04034b50) {
    throw new Error("Not a ZIP archive");
  }
  const method = buffer.readUInt16LE(8);
  const compressedSize = buffer.readUInt32LE(18);
  const nameLen = buffer.readUInt16LE(26);
  const extraLen = buffer.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  const compressed = buffer.subarray(start, start + compressedSize);
  if (method === 0) return Buffer.from(compressed);
  if (method === 8) return inflateRawSync(compressed);
  throw new Error(`Unsupported ZIP compression method ${method}`);
}

function clubOnly(clubRaw) {
  const trimmed = String(clubRaw ?? "").trim();
  if (!trimmed) return false;
  const leading = trimmed.match(/^(\d+)/);
  if (leading) return leading[1] !== "0";
  return trimmed !== "0";
}

function collectItems(root) {
  const itemsNode = root.Items ?? root.items;
  if (!itemsNode) return [];
  return asArray(itemsNode.Item);
}

function parsePriceXml(xml) {
  const doc = parser.parse(xml);
  const root = doc.Root ?? doc.root ?? doc;
  const rawItems = collectItems(root);
  const statuses = rawItems.map((raw) => firstText(raw, ["ItemStatus"]));
  const hasActiveFlag = statuses.some((status) => status && status !== "0");
  const items = [];
  for (const raw of rawItems) {
    const itemCode = firstText(raw, ["ItemCode", "Itemcode"]);
    const itemPrice = num(raw.ItemPrice);
    if (!itemCode || itemPrice == null) continue;
    const status = firstText(raw, ["ItemStatus"]);
    // Some chains (Good Pharm) publish ItemStatus=0 on every row. Skip inactive
    // rows only when the file actually uses a non-zero active flag.
    if (hasActiveFlag && status === "0") continue;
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
      itemPrice,
      unitOfMeasurePrice: num(raw.UnitOfMeasurePrice),
    });
  }
  return {
    chainId: firstText(root, ["ChainID", "ChainId"]),
    storeId: firstText(root, ["StoreID", "StoreId"]),
    items,
  };
}

function promoItemsFromShufersal(promo) {
  const groups = asArray(promo.Groups?.Group);
  const items = [];
  for (const group of groups) {
    for (const item of asArray(group.PromotionItems?.PromotionItem)) {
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

function promoItemsFromCerberus(promo) {
  const rows = asArray(promo.PromotionItems?.Item);
  const minQty = num(promo.MinQty) ?? 1;
  const discountRate = num(promo.DiscountRate);
  const discountedPrice = num(promo.DiscountedPrice);
  return rows
    .map((item) => firstText(item, ["ItemCode"]))
    .filter(Boolean)
    .map((itemCode) => ({ itemCode, minQty, discountRate, discountedPrice }));
}

function readClubId(promo) {
  const direct = firstText(promo, ["ClubID", "ClubId"]);
  if (direct) return direct;
  return text(promo.AdditionalRestrictions?.Clubs?.ClubId ?? promo.AdditionalRestrictions?.Clubs?.ClubID);
}

function readCoupon(promo) {
  const direct = firstText(promo, ["AdditionalIsCoupon"]);
  if (direct) return direct === "1";
  return text(promo.AdditionalRestrictions?.AdditionalIsCoupon) === "1";
}

function readMinPurchaseAmount(promo) {
  const keys = ["MinPurchaseAmount", "MinimumPurchaseAmount", "MinPurchase", "MinAmount", "MinimumAmount"];
  for (const key of keys) {
    if (!(key in promo)) continue;
    const value = num(promo[key]);
    if (value != null && value > 0) return value;
  }
  const restrictions = promo.AdditionalRestrictions;
  if (restrictions && typeof restrictions === "object") {
    for (const key of keys) {
      if (!(key in restrictions)) continue;
      const value = num(restrictions[key]);
      if (value != null && value > 0) return value;
    }
  }
  return null;
}

function parsePromoXml(xml) {
  const doc = parser.parse(xml);
  const root = doc.Root ?? doc.root ?? doc;
  const rawPromos = asArray(root.Promotions?.Promotion ?? root.promotions?.Promotion);
  const promotions = rawPromos.map((promo) => {
    const nestedItems = promoItemsFromShufersal(promo);
    const items = nestedItems.length > 0 ? nestedItems : promoItemsFromCerberus(promo);
    const first = items[0];
    const clubId = readClubId(promo);
    return {
      promotionId: firstText(promo, ["PromotionID", "PromotionId"]),
      description: firstText(promo, ["PromotionDescription"]),
      minQty: first?.minQty ?? num(promo.MinQty) ?? 1,
      discountRate: first?.discountRate ?? num(promo.DiscountRate),
      discountedPrice: first?.discountedPrice ?? num(promo.DiscountedPrice),
      clubOnly: clubOnly(clubId),
      start: firstText(promo, ["PromotionStartDateTime", "PromotionStartDate"]),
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

async function fetchWithTimeout(url, { timeoutMs = 30000, headers } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { "User-Agent": UA, ...(headers ?? {}) },
      redirect: "follow",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, timeoutMs = 30000) {
  const response = await fetchWithTimeout(url, { timeoutMs });
  const body = await response.text();
  return { status: response.status, text: body, url: response.url, ok: response.ok };
}

async function fetchBuffer(url, timeoutMs = 90000) {
  const response = await fetchWithTimeout(url, { timeoutMs });
  const buffer = Buffer.from(await response.arrayBuffer());
  return { status: response.status, buffer, ok: response.ok, url: response.url };
}

function looksLikeXml(buffer) {
  if (!buffer || buffer.length < 8) return false;
  if (buffer[0] === 0x1f && buffer[1] === 0x8b) return true;
  const head = buffer.subarray(0, 80).toString("utf8");
  return head.includes("<?xml") || head.includes("<Root") || head.includes("<root");
}

function parsePublishedAt(name) {
  const match = String(name).match(/(20\d{6})(?:-?(\d{4,6}))?/);
  if (!match) return "";
  return match[2] ? `${match[1]}${match[2]}` : match[1];
}

function feedDateIso(fileName, fallback = "") {
  const stamp = parsePublishedAt(fileName);
  if (/^\d{8}$/.test(stamp)) {
    return `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T00:00:00+02:00`;
  }
  if (/^\d{12,14}$/.test(stamp)) {
    const hh = stamp.slice(8, 10);
    const mm = stamp.slice(10, 12);
    const ss = stamp.slice(12, 14) || "00";
    return `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${hh}:${mm}:${ss}+02:00`;
  }
  return fallback;
}

function latestNamed(files, storeId) {
  const wanted = String(storeId).replace(/^0+/, "");
  const matches = files.filter((file) => {
    const id = String(file.storeId ?? "").replace(/^0+/, "");
    return id === wanted || String(file.name).includes(`-${storeId}-`) || String(file.name).includes(`-${wanted}-`);
  });
  matches.sort((a, b) => parsePublishedAt(b.name).localeCompare(parsePublishedAt(a.name)));
  return matches[0] ?? null;
}

async function loadXmlFromUrl(url) {
  const downloaded = await fetchBuffer(url);
  if (!downloaded.ok) {
    const error = new Error(`HTTP ${downloaded.status} for ${url}`);
    error.status = downloaded.status;
    throw error;
  }
  if (!looksLikeXml(downloaded.buffer) && downloaded.buffer.subarray(0, 15).toString("utf8").includes("<!DOCTYPE")) {
    const error = new Error(`Non-XML response for ${url}`);
    error.status = downloaded.status;
    throw error;
  }
  return decodeFeedBuffer(downloaded.buffer);
}

function parseSuperPharmListing(html, baseUrl) {
  const files = [];
  const rowRe = /<tr[\s\S]*?<\/tr>/gi;
  const rows = html.match(rowRe) ?? [];
  for (const row of rows) {
    const href = row.match(/href="([^"]*Download\/[^"]+\.gz[^"]*)"/i)?.[1];
    const name =
      row.match(/>(PriceFull[^<]+\.gz|PromoFull[^<]+\.gz|Price[^<]+\.gz|Promo[^<]+\.gz)</i)?.[1] ??
      href?.match(/\/([^/?]+\.gz)/i)?.[1];
    if (!href || !name) continue;
    const url = href.startsWith("http") ? href : new URL(href, baseUrl).toString();
    const storeMatch = name.match(/-(\d{3})-20\d{6}/);
    files.push({ name, url, storeId: storeMatch?.[1] ?? null });
  }
  if (files.length === 0) {
    for (const match of html.matchAll(/href="([^"]*Download\/((?:PriceFull|PromoFull)[^"]+\.gz)[^"]*)"/gi)) {
      const href = match[1];
      const name = match[2];
      const url = href.startsWith("http") ? href : new URL(href, baseUrl).toString();
      const storeMatch = name.match(/-(\d{3})-20\d{6}/);
      files.push({ name, url, storeId: storeMatch?.[1] ?? null });
    }
  }
  return files;
}

async function listPagedListing(base, category, maxPages = 50) {
  const files = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const url = `${base}?Category-equals=${encodeURIComponent(category)}&page=${page}`;
    const listed = await fetchText(url, 25000);
    if (!listed.ok) {
      const error = new Error(`HTTP ${listed.status} for ${url}`);
      error.status = listed.status;
      throw error;
    }
    if (/rbzns|kramericaindustries|winsocks/i.test(listed.text)) {
      const error = new Error(`Bot challenge for ${url}`);
      error.status = listed.status;
      throw error;
    }
    const pageFiles = parseSuperPharmListing(listed.text, listed.url);
    if (pageFiles.length === 0) break;
    files.push(...pageFiles);
    const pages = [...listed.text.matchAll(/data-page="(\d+)"/g)].map((m) => Number(m[1]));
    const last = pages.length ? Math.max(...pages) : page;
    if (page >= last) break;
  }
  return files;
}

async function syncSuperPharmLive() {
  const bases = [
    "https://prices.super-pharm.co.il/",
    "http://prices.super-pharm.co.il/",
  ];
  let lastError = null;
  for (const base of bases) {
    try {
      const priceFiles = await listPagedListing(base, "PriceFull");
      const promoFiles = await listPagedListing(base, "PromoFull");
      const priceFile = latestNamed(priceFiles, "667");
      const promoFile = latestNamed(promoFiles, "667");
      if (!priceFile) throw new Error("No Super-Pharm PriceFull for store 667");
      const priceXml = await loadXmlFromUrl(priceFile.url);
      let promoXml = null;
      if (promoFile) {
        try {
          promoXml = await loadXmlFromUrl(promoFile.url);
        } catch (error) {
          console.warn(`  Super-Pharm promo download skipped: ${error.message}`);
        }
      }
      return {
        source: "live-portal",
        priceFile: priceFile.name,
        promoFile: promoFile?.name ?? null,
        priceXml,
        promoXml,
        updatedAt: feedDateIso(priceFile.name, new Date().toISOString()),
        httpStatus: 200,
      };
    } catch (error) {
      lastError = error;
      console.warn(`  Super-Pharm live portal ${base} failed: ${error.message}`);
    }
  }
  throw lastError ?? new Error("Super-Pharm live portal unavailable");
}

async function syncSuperPharmTransparencyMirror() {
  const base = "https://pricetrans-prod-879206258045.me-west1.run.app/";
  const priceFiles = await listPagedListing(base, "PriceFull");
  const promoFiles = await listPagedListing(base, "PromoFull");
  const priceFile = latestNamed(priceFiles, "667");
  const promoFile = latestNamed(promoFiles, "667");
  if (!priceFile) throw new Error("PriceTransparency mirror had no Super-Pharm PriceFull for store 667");
  const priceXml = await loadXmlFromUrl(priceFile.url);
  let promoXml = null;
  if (promoFile) {
    try {
      promoXml = await loadXmlFromUrl(promoFile.url);
    } catch (error) {
      console.warn(`  Super-Pharm mirror promo skipped: ${error.message}`);
    }
  }
  return {
    source: "super-pharm-transparency-mirror",
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
    priceXml,
    promoXml,
    updatedAt: feedDateIso(priceFile.name, new Date().toISOString()),
    httpStatus: 200,
  };
}

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

async function downloadToFile(url, dest) {
  const response = await fetchWithTimeout(url, { timeoutMs: 300000 });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status} for ${url}`);
    error.status = response.status;
    throw error;
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  await pipeline(Readable.fromWeb(response.body), createWriteStream(dest));
}

async function streamCsvRows(filePath, onRow) {
  const { createReadStream } = await import("node:fs");
  const { createInterface } = await import("node:readline");
  const rl = createInterface({ input: createReadStream(filePath, { encoding: "utf8" }), crlfDelay: Infinity });
  let headers = null;
  const carry = {};
  for await (const line of rl) {
    if (!line) continue;
    const cells = parseCsvLine(line);
    if (!headers) {
      headers = cells.map((h) => h.trim().toLowerCase());
      continue;
    }
    const row = {};
    headers.forEach((header, index) => {
      const value = cells[index] ?? "";
      if (value !== "") carry[header] = value;
      row[header] = carry[header] ?? "";
    });
    onRow(row);
  }
}

function kaggleDownloadUrl(filePath) {
  return `https://www.kaggle.com/api/v1/datasets/download/erlichsefi/israeli-supermarkets-2024/${filePath.replaceAll("/", "%2F")}`;
}

async function syncSuperPharmKaggle() {
  const tmpDir = path.join("/tmp", "pharma-kaggle");
  mkdirSync(tmpDir, { recursive: true });
  const priceCsv = path.join(tmpDir, "price_full_file_super_pharm.csv");
  const promoCsv = path.join(tmpDir, "promo_full_file_super_pharm.csv");
  const listingJson = path.join(tmpDir, "super_pharm_price_full_file.json");
  console.log("  downloading Kaggle Super-Pharm PriceFull CSV (all branches; filtering 667)...");
  await downloadToFile(kaggleDownloadUrl("superpharm/price_full_file_super_pharm.csv"), priceCsv);
  await downloadToFile(kaggleDownloadUrl("superpharm/super_pharm_price_full_file.json"), listingJson);

  let listingDate = "";
  try {
    const listing = JSON.parse(readFileSync(listingJson, "utf8"));
    listingDate = listing?._metadata?.last_modified ?? "";
  } catch {
    listingDate = "";
  }

  const items = [];
  let priceFile = null;
  let latestStamp = "";
  await streamCsvRows(priceCsv, (row) => {
    const storeId = String(row.storeid ?? "").replace(/^0+/, "");
    if (storeId !== "667") return;
    const fileName = row.file_name ?? "";
    const stamp = parsePublishedAt(fileName);
    if (stamp && stamp > latestStamp) {
      latestStamp = stamp;
      priceFile = fileName;
    }
  });
  await streamCsvRows(priceCsv, (row) => {
    const storeId = String(row.storeid ?? "").replace(/^0+/, "");
    if (storeId !== "667") return;
    if (priceFile && row.file_name && row.file_name !== priceFile) return;
    const itemPrice = Number(String(row.itemprice ?? "").replace(",", "."));
    if (!row.itemcode || !Number.isFinite(itemPrice)) return;
    items.push({
      itemCode: row.itemcode,
      itemName: row.itemname || row.manufactureitemdescription || "",
      manufacturer: row.manufacturename || "",
      quantity: row.quantity ? Number(row.quantity) : null,
      unitQty: row.unitqty || "",
      unitOfMeasure: row.unitofmeasure || "",
      weighted: ["1", "true"].includes(String(row.bisweighted ?? "").toLowerCase()),
      itemPrice,
      unitOfMeasurePrice: row.unitofmeasureprice ? Number(row.unitofmeasureprice) : null,
    });
  });
  if (items.length === 0) throw new Error("Kaggle Super-Pharm CSV had no store 667 items");

  let promotions = [];
  let promoFile = null;
  try {
    console.log("  downloading Kaggle Super-Pharm PromoFull CSV...");
    await downloadToFile(kaggleDownloadUrl("superpharm/promo_full_file_super_pharm.csv"), promoCsv);
    const promoRows = [];
    let latestPromo = "";
    await streamCsvRows(promoCsv, (row) => {
      const storeId = String(row.storeid ?? "").replace(/^0+/, "");
      if (storeId !== "667") return;
      const stamp = parsePublishedAt(row.file_name ?? "");
      if (stamp && stamp > latestPromo) {
        latestPromo = stamp;
        promoFile = row.file_name;
      }
    });
    await streamCsvRows(promoCsv, (row) => {
      const storeId = String(row.storeid ?? "").replace(/^0+/, "");
      if (storeId !== "667") return;
      if (promoFile && row.file_name && row.file_name !== promoFile) return;
      promoRows.push(row);
    });
    const grouped = new Map();
    for (const row of promoRows) {
      const id = row.promotionid || row.promotionId || "";
      if (!id) continue;
      if (!grouped.has(id)) {
        grouped.set(id, {
          promotionId: id,
          description: row.promotiondescription || "",
          minQty: Number(row.minqty) || 1,
          discountRate: row.discountrate ? Number(row.discountrate) : null,
          discountedPrice: row.discountedprice ? Number(row.discountedprice) : null,
          clubOnly: clubOnly(row.clubid || ""),
          start: row.promotionstartdatetime || row.promotionstartdate || "",
          end: row.promotionenddatetime || row.promotionenddate || "",
          isCoupon: String(row.additionaliscoupon ?? "") === "1",
          minPurchaseAmount: row.minpurchaseamount ? Number(row.minpurchaseamount) : null,
          items: [],
        });
      }
      if (row.itemcode) {
        grouped.get(id).items.push({
          itemCode: row.itemcode,
          minQty: Number(row.minqty) || 1,
          discountRate: row.discountrate ? Number(row.discountrate) : null,
          discountedPrice: row.discountedprice ? Number(row.discountedprice) : null,
        });
      }
    }
    promotions = [...grouped.values()];
  } catch (error) {
    console.warn(`  Kaggle promo CSV skipped: ${error.message}`);
  }

  return {
    source: "kaggle-open-israeli-supermarkets",
    priceFile,
    promoFile,
    parsedPrice: { chainId: "7290172900007", storeId: "667", items },
    parsedPromo: { chainId: "7290172900007", storeId: "667", promotions },
    updatedAt: feedDateIso(priceFile ?? "", listingDate || new Date().toISOString()),
    httpStatus: 200,
  };
}

async function syncSuperPharm() {
  try {
    const live = await syncSuperPharmLive();
    return { ...live, parsedPrice: parsePriceXml(live.priceXml), parsedPromo: live.promoXml ? parsePromoXml(live.promoXml) : { promotions: [] } };
  } catch (liveError) {
    console.warn(`  Super-Pharm official portal blocked (${liveError.status ?? ""} ${liveError.message}); trying official transparency mirror`);
    try {
      const mirrored = await syncSuperPharmTransparencyMirror();
      return {
        ...mirrored,
        parsedPrice: parsePriceXml(mirrored.priceXml),
        parsedPromo: mirrored.promoXml ? parsePromoXml(mirrored.promoXml) : { promotions: [] },
        portalError: `Official portal: ${liveError.message}`,
      };
    } catch (mirrorError) {
      console.warn(`  Super-Pharm transparency mirror failed: ${mirrorError.message}; falling back to Kaggle`);
      const kaggle = await syncSuperPharmKaggle();
      return {
        ...kaggle,
        portalError: `Official portal: ${liveError.message}; mirror: ${mirrorError.message}`,
      };
    }
  }
}

function decodeHtml(value) {
  return value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

async function listShufersalFiles(storeId, catID) {
  const url = `https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=${catID}&storeId=${encodeURIComponent(storeId)}`;
  const listed = await fetchText(url, 30000);
  if (!listed.ok) {
    const error = new Error(`HTTP ${listed.status} for ${url}`);
    error.status = listed.status;
    throw error;
  }
  const hrefs = [...listed.text.matchAll(/href="(https:\/\/pricesprodpublic[^"]+)"/g)].map((m) => decodeHtml(m[1]));
  return hrefs.map((href) => {
    const name = href.match(/\/([^/?]+\.gz)/i)?.[1] ?? href;
    const storeMatch = name.match(/-(\d{3})-20\d{6}/);
    return { name, url: href, storeId: storeMatch?.[1] ?? storeId };
  });
}

async function syncBe() {
  const priceFiles = await listShufersalFiles("26", 2);
  const promoFiles = await listShufersalFiles("26", 4);
  const priceFile = latestNamed(priceFiles, "026") ?? priceFiles[0];
  const promoFile = latestNamed(promoFiles, "026") ?? promoFiles[0] ?? null;
  if (!priceFile) throw new Error("No Be PriceFull for branch 026");
  const priceXml = await loadXmlFromUrl(priceFile.url);
  let promoXml = null;
  if (promoFile) {
    try {
      promoXml = await loadXmlFromUrl(promoFile.url);
    } catch (error) {
      console.warn(`  Be promo skipped: ${error.message}`);
    }
  }
  return {
    source: "shufersal-transparency",
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
    parsedPrice: parsePriceXml(priceXml),
    parsedPromo: promoXml ? parsePromoXml(promoXml) : { promotions: [] },
    updatedAt: feedDateIso(priceFile.name, new Date().toISOString()),
    httpStatus: 200,
  };
}

async function listGoodPharmFiles(fileType) {
  const urls = [
    `https://goodpharm.binaprojects.com/MainIO_Hok.aspx?WFileType=${fileType}`,
    `http://goodpharm.binaprojects.com/MainIO_Hok.aspx?WFileType=${fileType}`,
  ];
  let lastError = null;
  for (const url of urls) {
    try {
      const listed = await fetchText(url, 30000);
      if (!listed.ok) {
        const error = new Error(`HTTP ${listed.status} for ${url}`);
        error.status = listed.status;
        throw error;
      }
      const jsonMatch = listed.text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) throw new Error("Good Pharm listing was not JSON");
      const rows = JSON.parse(jsonMatch[0]);
      return rows.map((row) => ({
        name: row.FileNm,
        storeId: row.FileNm?.match(/-(\d{3})-20\d{6}/)?.[1] ?? null,
        storeName: String(row.Store ?? "").trim(),
      }));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("Good Pharm listing failed");
}

async function downloadGoodPharmFile(fileName) {
  const metaUrls = [
    `https://goodpharm.binaprojects.com/Download.aspx?FileNm=${encodeURIComponent(fileName)}`,
    `http://goodpharm.binaprojects.com/Download.aspx?FileNm=${encodeURIComponent(fileName)}`,
  ];
  let downloadUrl = `https://GoodPharm.binaprojects.com/Download/${fileName}`;
  for (const url of metaUrls) {
    try {
      const meta = await fetchText(url, 20000);
      if (!meta.ok) continue;
      const parsed = JSON.parse(meta.text);
      const pathUrl = parsed?.[0]?.SPath;
      if (pathUrl) {
        downloadUrl = pathUrl.replace("http://", "https://");
        break;
      }
    } catch {
      /* try next */
    }
  }
  return loadXmlFromUrl(downloadUrl);
}

async function syncGoodPharm() {
  const priceFiles = await listGoodPharmFiles(4);
  const promoFiles = await listGoodPharmFiles(5);
  const priceFile = latestNamed(priceFiles, "051");
  const promoFile = latestNamed(promoFiles, "051");
  if (!priceFile) throw new Error("No Good Pharm PriceFull for branch 051");
  const priceXml = await downloadGoodPharmFile(priceFile.name);
  let promoXml = null;
  if (promoFile) {
    try {
      promoXml = await downloadGoodPharmFile(promoFile.name);
    } catch (error) {
      console.warn(`  Good Pharm promo skipped: ${error.message}`);
    }
  }
  return {
    source: "binaprojects",
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
    parsedPrice: parsePriceXml(priceXml),
    parsedPromo: promoXml ? parsePromoXml(promoXml) : { promotions: [] },
    updatedAt: feedDateIso(priceFile.name, new Date().toISOString()),
    httpStatus: 200,
  };
}

function compactPromo(promo, storeId) {
  return {
    id: promo.promotionId,
    d: promo.description,
    min: promo.minQty,
    rate: promo.discountRate,
    price: promo.discountedPrice,
    club: promo.clubOnly,
    coupon: promo.isCoupon,
    start: promo.start,
    end: promo.end,
    minSpend: promo.minPurchaseAmount,
    items: [
      ...new Set(
        promo.items
          .map((item) => matchKey(item.itemCode, storeId))
          .filter((key) => Boolean(key)),
      ),
    ],
  };
}

function chooseSampleBasket(products, prices) {
  const storeIds = ["super-pharm", "be-pharm", "good-pharm"];
  const scored = Object.keys(products)
    .filter((barcode) => !barcode.startsWith("plu:"))
    .map((barcode) => {
      const coverage = storeIds.filter((id) => prices[id]?.[barcode]).length;
      const name = products[barcode]?.n ?? "";
      const unitPrices = storeIds
        .map((id) => prices[id]?.[barcode]?.[0])
        .filter((value) => typeof value === "number");
      const avgPrice =
        unitPrices.length > 0 ? unitPrices.reduce((sum, value) => sum + value, 0) / unitPrices.length : Infinity;
      return { barcode, coverage, name, avgPrice };
    })
    .filter((row) => row.coverage === 3 && row.name && row.avgPrice > 0)
    .sort((a, b) => b.coverage - a.coverage || a.avgPrice - b.avgPrice || a.name.localeCompare(b.name, "he"));

  const picked = [];
  const used = new Set();
  for (const rule of SAMPLE_RULES) {
    const matches = scored.filter(
      (row) =>
        !used.has(row.barcode) &&
        rule.include.test(row.name) &&
        (!rule.extra || rule.extra.test(row.name)) &&
        !(rule.exclude && rule.exclude.test(row.name)),
    );
    const hit = matches[0];
    if (hit) {
      picked.push({ barcode: hit.barcode, qty: 1 });
      used.add(hit.barcode);
    }
  }
  return picked;
}

function keepProduct(barcode, product, chainCount) {
  if (barcode.startsWith("plu:")) return false;
  if (chainCount >= 2) return true;
  const haystack = `${product.n} ${product.m}`;
  return CATEGORY_KEEP.test(haystack);
}

function loadPrevious() {
  const catalogPath = path.join(DATA_DIR, "pharma-catalog.json");
  if (!existsSync(catalogPath)) return null;
  try {
    return JSON.parse(readFileSync(catalogPath, "utf8"));
  } catch {
    return null;
  }
}

async function main() {
  mkdirSync(DATA_DIR, { recursive: true });
  const previous = loadPrevious();
  const syncedAt = new Date().toISOString();
  const products = {};
  const prices = {};
  const promos = {};
  const statuses = [];
  const storeMeta = [];

  const runners = {
    "super-pharm": syncSuperPharm,
    "be-pharm": syncBe,
    "good-pharm": syncGoodPharm,
  };

  for (const store of PHARMA_STORES) {
    console.log(`Syncing ${store.id}...`);
    try {
      const payload = await runners[store.id]();
      const items = payload.parsedPrice.items ?? [];
      if (items.length === 0) throw new Error("Parsed PriceFull contained zero items");
      const storePrices = {};
      for (const item of items) {
        const key = matchKey(item.itemCode, store.id);
        if (!key) continue;
        storePrices[key] = [item.itemPrice, item.unitOfMeasurePrice];
        const existing = products[key];
        if (!existing || (!existing.n && item.itemName)) {
          products[key] = {
            n: item.itemName,
            m: item.manufacturer,
            q: item.quantity,
            u: item.unitQty || item.unitOfMeasure,
            w: item.weighted ? 1 : 0,
          };
        } else if (!existing.m && item.manufacturer) {
          existing.m = item.manufacturer;
        }
      }
      prices[store.id] = storePrices;
      promos[store.id] = (payload.parsedPromo.promotions ?? []).map((promo) => compactPromo(promo, store.id));
      const status = {
        storeId: store.id,
        nameHe: store.nameHe,
        ok: true,
        branchId: payload.parsedPrice.storeId || store.branchId,
        itemCount: Object.keys(storePrices).length,
        promoCount: promos[store.id].length,
        priceFile: payload.priceFile,
        promoFile: payload.promoFile,
        source: payload.source,
        error: payload.portalError ?? null,
        httpStatus: payload.httpStatus ?? 200,
        updatedAt: payload.updatedAt,
        syncedAt,
      };
      statuses.push(status);
      storeMeta.push({
        ...store,
        updatedAt: payload.updatedAt,
        itemCount: status.itemCount,
        promoCount: status.promoCount,
        priceFile: payload.priceFile,
        promoFile: payload.promoFile,
        source: payload.source,
      });
      console.log(
        `  OK ${store.id}: ${status.itemCount} items, ${status.promoCount} promos, file ${payload.priceFile}, date ${payload.updatedAt}, source ${payload.source}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const httpStatus = error?.status ?? null;
      const previousPrices = previous?.prices?.[store.id];
      if (previousPrices && Object.keys(previousPrices).length > 0) {
        prices[store.id] = previousPrices;
        promos[store.id] = previous.promos?.[store.id] ?? [];
        for (const barcode of Object.keys(previousPrices)) {
          if (!products[barcode] && previous.products?.[barcode]) {
            products[barcode] = previous.products[barcode];
          }
        }
        const prevStore = previous.stores?.find((row) => row.id === store.id);
        statuses.push({
          storeId: store.id,
          nameHe: store.nameHe,
          ok: true,
          branchId: prevStore?.branchId ?? store.branchId,
          itemCount: Object.keys(previousPrices).length,
          promoCount: (previous.promos?.[store.id] ?? []).length,
          priceFile: prevStore?.priceFile ?? null,
          promoFile: prevStore?.promoFile ?? null,
          source: prevStore?.source ?? "previous",
          error: `Live refresh failed; kept previous catalog. ${message}`,
          httpStatus,
          updatedAt: prevStore?.updatedAt ?? previous.updatedAt,
          syncedAt: previous.syncedAt || syncedAt,
        });
        storeMeta.push(prevStore ?? { ...store, updatedAt: previous.updatedAt });
        console.warn(`  KEEP ${store.id}: ${message}`);
        continue;
      }
      statuses.push({
        storeId: store.id,
        nameHe: store.nameHe,
        ok: false,
        branchId: null,
        itemCount: 0,
        promoCount: 0,
        priceFile: null,
        promoFile: null,
        source: null,
        error: message,
        httpStatus,
        updatedAt: "",
        syncedAt,
      });
      storeMeta.push({ ...store, updatedAt: "", itemCount: 0, promoCount: 0 });
      console.error(`  FAIL ${store.id}: ${message}`);
    }
  }

  const chainCounts = {};
  for (const storePrices of Object.values(prices)) {
    for (const barcode of Object.keys(storePrices)) {
      chainCounts[barcode] = (chainCounts[barcode] ?? 0) + 1;
    }
  }

  const compactProducts = {};
  const compactPrices = { "super-pharm": {}, "be-pharm": {}, "good-pharm": {} };
  for (const [barcode, product] of Object.entries(products)) {
    if (!keepProduct(barcode, product, chainCounts[barcode] ?? 0)) continue;
    compactProducts[barcode] = product;
    for (const store of PHARMA_STORES) {
      if (prices[store.id]?.[barcode]) compactPrices[store.id][barcode] = prices[store.id][barcode];
    }
  }

  const compactPromos = {};
  for (const store of PHARMA_STORES) {
    compactPromos[store.id] = (promos[store.id] ?? [])
      .map((promo) => ({
        ...promo,
        items: promo.items.filter((barcode) => compactProducts[barcode]),
      }))
      .filter((promo) => promo.items.length > 0);
  }

  const sample = chooseSampleBasket(compactProducts, compactPrices);
  const catalog = {
    updatedAt: syncedAt,
    products: compactProducts,
    prices: compactPrices,
    promos: compactPromos,
    stores: storeMeta,
    sample,
  };

  writeFileSync(path.join(DATA_DIR, "pharma-catalog.json"), JSON.stringify(catalog));
  writeFileSync(
    path.join(DATA_DIR, "pharma-sample-basket.json"),
    JSON.stringify({ updatedAt: syncedAt, items: sample }, null, 2),
  );
  writeFileSync(
    path.join(DATA_DIR, "pharma-sync-status.json"),
    JSON.stringify({ syncedAt, stores: statuses }, null, 2),
  );

  const ok = statuses.filter((row) => row.ok);
  console.log(`\nSynced ${ok.length}/${statuses.length} pharma chains`);
  console.log(`Compact catalog: ${Object.keys(compactProducts).length} products, sample ${sample.length}`);
  for (const row of statuses) {
    if (row.ok) console.log(`  ${row.storeId}: ${row.itemCount} items, ${row.promoCount} promos, updatedAt ${row.updatedAt}`);
    else console.log(`  ${row.storeId}: FAILED ${row.httpStatus ?? ""} ${row.error}`);
  }
  if (ok.length === 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
