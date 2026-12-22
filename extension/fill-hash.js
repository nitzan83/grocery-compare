const GC_FILL_HASH_KEY = "gc_fill";
const GC_FILL_QUERY_KEY = "gc_fill";
const GC_PENDING_FILL_KEY = "gc_pending_fill";
const GC_MAX_FILL_URL_LENGTH = 8192;
const GC_ALLOWED_STORES = new Set([
  "carrefour",
  "rami-levy",
  "shufersal",
  "victory",
  "hatzi-hinam",
  "mahsanei-hashuk",
]);
const GC_STORE_HOME_URLS = {
  carrefour: "https://www.carrefour.co.il/",
  "rami-levy": "https://www.rami-levy.co.il/he/online/market",
  shufersal: "https://www.shufersal.co.il/online/he",
  victory: "https://www.victoryonline.co.il/",
  "hatzi-hinam": "https://shop.hazi-hinam.co.il/",
  "mahsanei-hashuk": "https://www.mck.co.il/",
};

function gcStoreIdFromHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  const bare = host.replace(/^www\./, "");
  if (bare === "carrefour.co.il" || bare.endsWith(".carrefour.co.il")) return "carrefour";
  if (bare === "rami-levy.co.il" || bare.endsWith(".rami-levy.co.il")) return "rami-levy";
  if (bare === "shufersal.co.il" || bare.endsWith(".shufersal.co.il")) return "shufersal";
  if (bare === "victoryonline.co.il" || bare.endsWith(".victoryonline.co.il")) return "victory";
  if (bare === "hazi-hinam.co.il" || bare.endsWith(".hazi-hinam.co.il")) return "hatzi-hinam";
  if (bare === "mck.co.il" || bare.endsWith(".mck.co.il")) return "mahsanei-hashuk";
  return null;
}

function gcIsGroceryCompareHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return (
    host === "grocery-compare-xi-virid.vercel.app" ||
    host === "localhost" ||
    host === "127.0.0.1"
  );
}

function gcSanitizeFillItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 80) return null;
  const cleaned = [];
  for (const item of items) {
    if (!item || typeof item !== "object") return null;
    if (typeof item.barcode !== "string" || !item.barcode.trim()) return null;
    const qty = Number(item.qty);
    if (!Number.isFinite(qty) || qty < 1) return null;
    cleaned.push({
      barcode: item.barcode.trim().slice(0, 64),
      name:
        typeof item.name === "string" && item.name.trim()
          ? item.name.trim().slice(0, 200)
          : item.barcode.trim(),
      qty: Math.min(99, Math.max(1, Math.floor(qty))),
    });
  }
  return cleaned;
}

function gcEncodeBase64Url(text) {
  const bytes = new TextEncoder().encode(String(text));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function gcDecodeBase64Url(encoded) {
  if (typeof encoded !== "string" || !encoded) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const padded =
    encoded.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encoded.length + 3) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function gcEncodeFillHashPayload(payload) {
  if (!payload || typeof payload !== "object") return null;
  if (!GC_ALLOWED_STORES.has(payload.storeId)) return null;
  const items = gcSanitizeFillItems(payload.items);
  if (!items) return null;
  return gcEncodeBase64Url(JSON.stringify({ storeId: payload.storeId, items }));
}

function gcDecodeFillHashPayload(encoded) {
  const json = gcDecodeBase64Url(encoded);
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== "object") return null;
    if (!GC_ALLOWED_STORES.has(parsed.storeId)) return null;
    const items = gcSanitizeFillItems(parsed.items);
    if (!items) return null;
    return { storeId: parsed.storeId, items };
  } catch {
    return null;
  }
}

function gcParseFillHash(hash) {
  const raw = String(hash || "");
  const trimmed = raw.startsWith("#") ? raw.slice(1) : raw;
  const prefix = `${GC_FILL_HASH_KEY}=`;
  if (!trimmed.startsWith(prefix)) return null;
  const token = trimmed.slice(prefix.length).split("&")[0];
  return gcDecodeFillHashPayload(token);
}

function gcParseFillSearch(search) {
  const raw = String(search || "");
  const query = raw.startsWith("?") ? raw.slice(1) : raw;
  if (!query) return null;
  try {
    const token = new URLSearchParams(query).get(GC_FILL_QUERY_KEY);
    return token ? gcDecodeFillHashPayload(token) : null;
  } catch {
    return null;
  }
}

function gcParseFillLocation(locationLike) {
  const loc = locationLike || {};
  return gcParseFillSearch(loc.search || "") || gcParseFillHash(loc.hash || "");
}

function gcPersistPendingFill(payload, storage) {
  const store = storage || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  if (!store || !payload) return;
  try {
    store.setItem(GC_PENDING_FILL_KEY, JSON.stringify(payload));
  } catch {
    /* sessionStorage may be blocked */
  }
}

function gcReadPendingFill(storage) {
  const store = storage || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  if (!store) return null;
  try {
    const raw = store.getItem(GC_PENDING_FILL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (!GC_ALLOWED_STORES.has(parsed.storeId)) return null;
    const items = gcSanitizeFillItems(parsed.items);
    if (!items) return null;
    return { storeId: parsed.storeId, items };
  } catch {
    return null;
  }
}

function gcCapturePendingFill(locationLike, storage) {
  const loc =
    locationLike ||
    (typeof location !== "undefined" ? location : { search: "", hash: "" });
  const fromUrl = gcParseFillLocation(loc);
  if (fromUrl) {
    gcPersistPendingFill(fromUrl, storage);
    return fromUrl;
  }
  return gcReadPendingFill(storage);
}

function gcStripFillParamsFromUrl(href) {
  try {
    const url = new URL(href || (typeof location !== "undefined" ? location.href : ""));
    url.searchParams.delete(GC_FILL_QUERY_KEY);
    if (String(url.hash || "").startsWith(`#${GC_FILL_HASH_KEY}=`)) {
      url.hash = "";
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function gcBuildStoreFillUrl(storeId, items) {
  const home = GC_STORE_HOME_URLS[storeId];
  if (!home) return null;
  const cleaned = gcSanitizeFillItems(items);
  if (!cleaned) return null;
  const join = home.includes("?") ? "&" : "?";
  const attempts = [
    { storeId, items: cleaned },
    {
      storeId,
      items: cleaned.map((item) => ({
        barcode: item.barcode,
        name: item.barcode,
        qty: item.qty,
      })),
    },
  ];
  for (const payload of attempts) {
    const encoded = gcEncodeFillHashPayload(payload);
    if (!encoded) continue;
    const candidates = [
      `${home}${join}${GC_FILL_QUERY_KEY}=${encoded}#${GC_FILL_HASH_KEY}=${encoded}`,
      `${home}${join}${GC_FILL_QUERY_KEY}=${encoded}`,
      `${home}#${GC_FILL_HASH_KEY}=${encoded}`,
    ];
    for (const url of candidates) {
      if (url.length <= GC_MAX_FILL_URL_LENGTH) return url;
    }
  }
  return null;
}
