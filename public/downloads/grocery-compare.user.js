// ==UserScript==
// @name Grocery Compare — מילוי עגלה בקליק
// @namespace https://grocery-compare-xi-virid.vercel.app/
// @version 1.1.0
// @description ממלא את עגלת הקניות בקרפור, רמי לוי, שופרסל, ויקטורי, חצי חינם ומחסני השוק מתוך Grocery Compare. לא מבצע תשלום או שליחת הזמנה.
// @match https://grocery-compare-xi-virid.vercel.app/*
// @match http://localhost:3000/*
// @match http://127.0.0.1:3000/*
// @match https://www.carrefour.co.il/*
// @match https://carrefour.co.il/*
// @match https://*.carrefour.co.il/*
// @match https://www.rami-levy.co.il/*
// @match https://rami-levy.co.il/*
// @match https://*.rami-levy.co.il/*
// @match https://www.shufersal.co.il/*
// @match https://shufersal.co.il/*
// @match https://*.shufersal.co.il/*
// @match https://www.victoryonline.co.il/*
// @match https://victoryonline.co.il/*
// @match https://*.victoryonline.co.il/*
// @match https://shop.hazi-hinam.co.il/*
// @match https://www.hazi-hinam.co.il/*
// @match https://hazi-hinam.co.il/*
// @match https://*.hazi-hinam.co.il/*
// @match https://www.mck.co.il/*
// @match https://mck.co.il/*
// @match https://*.mck.co.il/*
// @grant none
// @run-at document-start
// ==/UserScript==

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

(() => {
  const VERSION = "1.1.0";
  if (!gcIsGroceryCompareHost(location.hostname)) return;

  function markReady() {
    const root = document.documentElement;
    if (!root) {
      document.addEventListener("readystatechange", markReady, { once: true });
      return;
    }
    root.dataset.gcUserscript = VERSION;
    root.dataset.gcUserscriptVersion = VERSION;
    const detail = { version: VERSION };
    try {
      window.dispatchEvent(new CustomEvent("gc-userscript-ready", { detail }));
      document.dispatchEvent(new CustomEvent("gc-userscript-ready", { detail }));
    } catch {
      /* CustomEvent may be unavailable in very old engines */
    }
    window.postMessage({ type: "GC_USERSCRIPT_READY", version: VERSION }, window.location.origin);
  }

  markReady();

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.type !== "GC_FILL_CART_USERSCRIPT") return;
    if (!GC_ALLOWED_STORES.has(data.storeId)) {
      window.postMessage(
        { type: "GC_FILL_STATUS", ok: false, error: "רשת לא נתמכת" },
        window.location.origin,
      );
      return;
    }
    const items = gcSanitizeFillItems(data.items);
    if (!items) {
      window.postMessage(
        { type: "GC_FILL_STATUS", ok: false, error: "רשימת מוצרים לא תקינה" },
        window.location.origin,
      );
      return;
    }
    const url = gcBuildStoreFillUrl(data.storeId, items);
    if (!url) {
      window.postMessage(
        { type: "GC_FILL_STATUS", ok: false, error: "רשימת המוצרים ארוכה מדי לקישור" },
        window.location.origin,
      );
      return;
    }
    window.postMessage(
      {
        type: "GC_FILL_STATUS",
        ok: true,
        storeId: data.storeId,
        status: "running",
        itemCount: items.length,
      },
      window.location.origin,
    );
    location.assign(url);
  });
})();

(() => {
  if (window.__gcFillerReady) return;
  window.__gcFillerReady = true;

  function hasChromeRuntime() {
    try {
      return typeof chrome !== "undefined" && chrome.runtime && typeof chrome.runtime.sendMessage === "function";
    } catch {
      return false;
    }
  }

  function sendChromeMessage(message, callback) {
    if (!hasChromeRuntime()) return;
    try {
      if (callback) chrome.runtime.sendMessage(message, callback);
      else chrome.runtime.sendMessage(message);
    } catch {
      /* Userscripts and plain pages have no extension runtime. */
    }
  }

  function storeIdFromHost(hostname) {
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

  const CART_URLS = {
    carrefour: "https://www.carrefour.co.il/",
    "rami-levy": "https://www.rami-levy.co.il/he/online/market",
    shufersal: "https://www.shufersal.co.il/online/he/cart",
    victory: "https://www.victoryonline.co.il/",
    "hatzi-hinam": "https://shop.hazi-hinam.co.il/",
    "mahsanei-hashuk": "https://www.mck.co.il/",
  };

  const storeId = storeIdFromHost(location.hostname);
  if (!storeId) return;

  const SESSION_KEY = "gc_fill_session";

  const state = {
    cancelled: false,
    paused: false,
    running: false,
    activeJobTs: 0,
    activeJob: null,
    added: 0,
    skipped: [],
    total: 0,
    doneCount: 0,
    currentName: "",
    resume: null,
  };

  function persistSession() {
    if (!state.activeJob) return;
    try {
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          job: state.activeJob,
          doneCount: state.doneCount,
          added: state.added,
          skipped: state.skipped,
          status: "running",
        }),
      );
    } catch {
      /* sessionStorage may be blocked */
    }
  }

  function readSession() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    } catch {
      return null;
    }
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function digits(value) {
    return String(value || "").replace(/\D+/g, "");
  }

  function shufersalQueries(barcode) {
    const code = digits(barcode) || String(barcode || "").trim();
    const queries = [code];
    if (code.startsWith("72900000") && code.length > 8) {
      const stripped = code.replace(/^72900000/, "");
      if (stripped && stripped !== code) queries.push(stripped);
    }
    return queries;
  }

  function formatQty(qty) {
    return Number(qty).toFixed(2);
  }

  function mergeCart(existing, additions) {
    const merged = {};
    for (const [id, qty] of Object.entries(existing || {})) {
      merged[String(id)] = formatQty(qty);
    }
    for (const item of additions) {
      const id = String(item.id);
      const previous = Number(merged[id] || 0);
      merged[id] = formatQty(previous + Math.max(1, Number(item.qty) || 1));
    }
    return merged;
  }

  function hudRoot() {
    if (!document.documentElement) return null;
    let host = document.getElementById("gc-fill-hud-host");
    if (host?.shadowRoot) return host.shadowRoot;
    host = document.createElement("div");
    host.id = "gc-fill-hud-host";
    host.style.all = "initial";
    host.style.position = "fixed";
    host.style.left = "12px";
    host.style.right = "12px";
    host.style.bottom = "max(12px, env(safe-area-inset-bottom, 0px))";
    host.style.zIndex = "2147483646";
    document.documentElement.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .hud {
          direction: rtl;
          width: 100%;
          max-width: 560px;
          margin: 0 auto;
          background: #0f6b4c;
          color: #fff;
          border-radius: 20px;
          box-shadow: 0 12px 32px rgba(15, 107, 76, 0.28);
          font-family: "Segoe UI", "Heebo", Arial, sans-serif;
          padding: 14px 16px 16px;
        }
        h2 { margin: 0 0 6px; font-size: 16px; }
        p { margin: 0 0 6px; font-size: 15px; line-height: 1.4; }
        .muted { color: #e5f4ed; }
        .warn { color: #ffedd5; }
        ul { margin: 6px 0 0; padding: 0 16px 0 0; max-height: 96px; overflow: auto; font-size: 12px; }
        .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
        button {
          border: 0;
          border-radius: 999px;
          min-height: 44px;
          padding: 10px 16px;
          font: inherit;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
        }
        .primary { background: #fff; color: #0f6b4c; }
        .ghost { background: #e5f4ed; color: #0f6b4c; }
        .danger { background: #fff; color: #9a3412; }
      </style>
      <div class="hud" dir="rtl" lang="he">
        <h2>מילוי עגלה</h2>
        <p id="progress">ממלא עגלה...</p>
        <p id="counts" class="muted"></p>
        <p id="pause" class="warn" hidden></p>
        <ul id="skipped"></ul>
        <div class="row">
          <button type="button" class="ghost" id="pause-btn">השהיה</button>
          <button type="button" class="danger" id="cancel">עצירה</button>
          <button type="button" class="primary" id="continue" hidden>המשך מילוי</button>
          <button type="button" class="primary" id="cart" hidden>עבור לעגלה</button>
          <button type="button" class="ghost" id="close" hidden>סגירה</button>
        </div>
      </div>
    `;
    shadow.getElementById("pause-btn").addEventListener("click", () => {
      state.paused = true;
      showPause("המילוי מושהה. לחצו המשך כשתהיו מוכנים.");
    });
    shadow.getElementById("cancel").addEventListener("click", () => {
      state.cancelled = true;
      state.paused = false;
      if (state.resume) state.resume();
    });
    shadow.getElementById("continue").addEventListener("click", () => {
      state.paused = false;
      shadow.getElementById("continue").hidden = true;
      shadow.getElementById("pause").hidden = true;
      shadow.getElementById("pause-btn").hidden = false;
      if (state.resume) state.resume();
    });
    shadow.getElementById("cart").addEventListener("click", () => {
      location.href = CART_URLS[storeId];
    });
    shadow.getElementById("close").addEventListener("click", () => {
      host.remove();
    });
    return shadow;
  }

  function bannerProgressText() {
    const total = Math.max(state.total, 0);
    const current = total
      ? Math.min(state.doneCount + (state.doneCount < total ? 1 : 0), total)
      : 0;
    const name = state.currentName ? ` · ${state.currentName}` : "";
    if (!total) return "ממלא עגלה...";
    return `ממלא עגלה: ${current}/${total}${name}`;
  }

  function renderHud(message) {
    const shadow = hudRoot();
    if (!shadow) return;
    if (typeof message === "string" && message.startsWith("מחפש ")) {
      state.currentName = message.slice(5).replace(/\.\.\.$/, "");
    }
    const useBanner =
      !message ||
      message === "מתחיל..." ||
      message.startsWith("מחפש ") ||
      message.startsWith("ממלא עגלה") ||
      message.startsWith("מתחיל") ||
      message.startsWith("ממשיך");
    shadow.getElementById("progress").textContent = useBanner ? bannerProgressText() : message;
    shadow.getElementById("counts").textContent =
      `נוספו ${state.added} · דולגו ${state.skipped.length}`;
    const list = shadow.getElementById("skipped");
    list.innerHTML = "";
    for (const item of state.skipped) {
      const li = document.createElement("li");
      li.textContent = `${item.name}: ${item.reason}`;
      list.appendChild(li);
    }
  }

  function showPause(text) {
    const shadow = hudRoot();
    if (!shadow) return;
    const pause = shadow.getElementById("pause");
    pause.hidden = false;
    pause.textContent = text;
    shadow.getElementById("continue").hidden = false;
    shadow.getElementById("pause-btn").hidden = true;
    renderHud("ממתין לפעולה שלכם");
  }

  function showDone() {
    const shadow = hudRoot();
    if (!shadow) return;
    shadow.getElementById("cancel").hidden = true;
    shadow.getElementById("pause-btn").hidden = true;
    shadow.getElementById("continue").hidden = true;
    shadow.getElementById("cart").hidden = false;
    shadow.getElementById("close").hidden = false;
    renderHud(state.cancelled ? "המילוי בוטל" : "המילוי הסתיים");
  }

  function announcePending(job) {
    if (!job || !Array.isArray(job.items) || job.items.length === 0) return;
    state.total = job.items.length;
    state.doneCount = 0;
    state.currentName = job.items[0]?.name || job.items[0]?.barcode || "";
    renderHud();
  }

  function waitIfPaused() {
    if (!state.paused || state.cancelled) return Promise.resolve();
    return new Promise((resolve) => {
      state.resume = () => {
        state.resume = null;
        resolve();
      };
    });
  }

  function skip(item, reason) {
    state.skipped.push({ barcode: item.barcode, name: item.name || item.barcode, reason });
  }

  function reportProgress() {
    const current = state.activeJob?.items?.[Math.min(state.doneCount, Math.max(0, state.total - 1))];
    sendChromeMessage({
      type: "GC_FILL_PROGRESS",
      storeId,
      status: "running",
      added: state.added,
      skipped: state.skipped.length,
      done: state.doneCount,
      total: state.total,
      currentItem: current?.name || current?.barcode || null,
    });
  }

  function readRamiLevyState() {
    try {
      return JSON.parse(localStorage.getItem("ramilevy") || "null") || {};
    } catch {
      return {};
    }
  }

  function ramiLevyAuth(stateObj) {
    const store =
      stateObj.store ||
      stateObj.authuser?.user?.store_id ||
      stateObj.cart?.store ||
      "331";
    const token =
      stateObj.authuser?.user?.token ||
      stateObj.user?.token ||
      stateObj.token ||
      "";
    const cartItems = stateObj.cart?.items || stateObj.items || {};
    return { store: String(store || "331"), token, cartItems };
  }

  function ramiHeaders(token) {
    const headers = {
      accept: "application/json, text/plain, */*",
      "content-type": "application/json;charset=UTF-8",
      locale: "he",
    };
    if (token) headers.EcomToken = token;
    return headers;
  }

  async function lookupRamiLevyProduct(barcode, store, token) {
    const response = await fetch("https://www.rami-levy.co.il/api/catalog", {
      method: "POST",
      credentials: "include",
      headers: ramiHeaders(token),
      body: JSON.stringify({ q: barcode, store }),
    });
    if (response.status === 401 || response.status === 403) {
      const error = new Error("auth");
      error.status = response.status;
      throw error;
    }
    if (!response.ok) throw new Error(`catalog ${response.status}`);
    const data = await response.json();
    const rows = Array.isArray(data?.data) ? data.data : [];
    const wanted = digits(barcode);
    return (
      rows.find((row) => digits(row.barcode) === wanted) ||
      rows.find((row) => digits(row.barcode).replace(/^0+/, "") === wanted.replace(/^0+/, "")) ||
      null
    );
  }

  async function fillRamiLevyApi(items) {
    const auth = ramiLevyAuth(readRamiLevyState());
    const additions = [];
    for (const item of items) {
      if (state.cancelled) break;
      await waitIfPaused();
      renderHud(`מחפש ${item.name || item.barcode}`);
      try {
        const product = await lookupRamiLevyProduct(item.barcode, auth.store, auth.token);
        if (!product?.id) {
          skip(item, "לא נמצא ברמי לוי");
        } else {
          additions.push({ id: product.id, qty: item.qty, item });
        }
      } catch (error) {
        if (error?.status === 401 || error?.status === 403 || error?.message === "auth") {
          throw error;
        }
        skip(item, "חיפוש נכשל");
      }
      state.doneCount += 1;
      renderHud();
      reportProgress();
      await sleep(180);
    }
    if (state.cancelled) return false;
    if (additions.length === 0) return true;
    const merged = mergeCart(auth.cartItems, additions);
    const payload = {
      store: auth.store,
      storeByDefault: true,
      isClub: 0,
      supplyAt: new Date().toISOString(),
      items: merged,
      meta: null,
    };
    const response = await fetch("https://www.rami-levy.co.il/api/v2/cart", {
      method: "POST",
      credentials: "include",
      headers: ramiHeaders(auth.token),
      body: JSON.stringify(payload),
    });
    if (response.status === 401 || response.status === 403) {
      const error = new Error("auth");
      error.status = response.status;
      throw error;
    }
    if (!response.ok) throw new Error(`cart ${response.status}`);
    state.added = additions.length;
    return true;
  }

  function setNativeValue(input, value) {
    const proto = window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    descriptor?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function fillRamiLevyDom(items) {
    state.added = 0;
    state.skipped = [];
    state.doneCount = 0;
    for (const item of items) {
      if (state.cancelled) break;
      await waitIfPaused();
      const search = document.querySelector("input#destination");
      if (!search) {
        skip(item, "לא נמצא שדה חיפוש. יש להתחבר ולנסות שוב");
        state.doneCount += 1;
        renderHud();
        continue;
      }
      setNativeValue(search, item.barcode);
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      search.form?.requestSubmit?.();
      const selector = `#product-${CSS.escape(item.barcode)}`;
      const started = Date.now();
      let tile = document.querySelector(selector);
      while (!tile && Date.now() - started < 5000) {
        await sleep(200);
        tile = document.querySelector(selector);
      }
      const plus = tile?.querySelector(".plus-minus button.btn-acc.plus");
      if (!plus) {
        skip(item, "לא נמצא בעמוד. ייתכן שצריך להתחבר");
      } else {
        for (let i = 0; i < item.qty; i += 1) {
          plus.click();
          await sleep(220);
        }
        state.added += 1;
      }
      state.doneCount += 1;
      renderHud();
      reportProgress();
    }
  }

  async function fillRamiLevy(items) {
    try {
      await fillRamiLevyApi(items);
    } catch (error) {
      if (error?.status === 401 || error?.status === 403 || error?.message === "auth") {
        showPause("יש להתחבר לרמי לוי ואז ללחוץ 'המשך מילוי'");
        state.paused = true;
        await waitIfPaused();
        if (state.cancelled) return;
        try {
          await fillRamiLevyApi(items);
          return;
        } catch {
          await fillRamiLevyDom(items);
          return;
        }
      }
      await fillRamiLevyDom(items);
    }
  }

  function readShufersalCsrf() {
    const meta = document.querySelector('meta[name="_csrf"]')?.content;
    if (meta) return meta;
    const input = document.querySelector('input[name="CSRFToken"]')?.value;
    if (input) return input;
    const html = document.documentElement?.innerHTML || "";
    const match = html.match(/CSRFToken\s*[:=]\s*["']([^"']+)["']/);
    if (match?.[1]) return match[1];
    const cookie = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]+)/);
    return cookie ? decodeURIComponent(cookie[1]) : "";
  }

  function parseShufersalProduct(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const row = doc.querySelector("li.miglog-prod[data-product-code]");
    if (!row) return null;
    return {
      code: row.getAttribute("data-product-code"),
      sellingMethod: row.getAttribute("data-selling-method") || "BY_UNIT",
    };
  }

  function shufersalNeedsAddress(text, response) {
    const haystack = `${response?.url || ""} ${text || ""}`;
    return /address|כתובת|משלוח לכתובת|deliveryAddress|chooseAddress/i.test(haystack) &&
      /modal|required|חובה|יש להגדיר|לבחור כתובת|address-modal/i.test(haystack);
  }

  async function searchShufersal(barcode) {
    for (const query of shufersalQueries(barcode)) {
      const response = await fetch(`/online/he/search?text=${encodeURIComponent(query)}`, {
        credentials: "include",
      });
      const html = await response.text();
      const product = parseShufersalProduct(html);
      if (product?.code) return product;
    }
    return null;
  }

  async function addShufersalProduct(product, qty, csrf) {
    const response = await fetch(
      "/online/he/cart/add?cartContext%5BopenFrom%5D=SEARCH&cartContext%5BrecommendationType%5D=REGULAR",
      {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          csrftoken: csrf,
        },
        body: JSON.stringify({
          productCodePost: product.code,
          productCode: product.code,
          sellingMethod: product.sellingMethod || "BY_UNIT",
          qty: String(qty),
          frontQuantity: String(qty),
          comment: "",
          affiliateCode: "",
        }),
      },
    );
    const text = await response.text();
    return { response, text };
  }

  async function fillShufersal(items) {
    let csrf = readShufersalCsrf();
    for (const item of items) {
      if (state.cancelled) break;
      await waitIfPaused();
      renderHud(`מחפש ${item.name || item.barcode}`);
      try {
        const product = await searchShufersal(item.barcode);
        if (!product) {
          skip(item, "לא נמצא בשופרסל");
        } else {
          let result = await addShufersalProduct(product, item.qty, csrf);
          if (shufersalNeedsAddress(result.text, result.response)) {
            showPause("יש להגדיר כתובת משלוח בשופרסל ואז ללחוץ 'המשך מילוי'");
            state.paused = true;
            await waitIfPaused();
            if (state.cancelled) break;
            csrf = readShufersalCsrf();
            result = await addShufersalProduct(product, item.qty, csrf);
          }
          if (!result.response.ok || /errorMessage|לא ניתן להוסיף/i.test(result.text)) {
            skip(item, "הוספה לעגלה נכשלה");
          } else {
            state.added += 1;
          }
        }
      } catch {
        skip(item, "שגיאה בשופרסל");
      }
      state.doneCount += 1;
      renderHud();
      reportProgress();
      await sleep(220);
    }
    try {
      await fetch("/online/he/cart/load?restoreCart=true", { credentials: "include" });
    } catch {
      /* cart refresh is best-effort */
    }
  }

  const CHECKOUT_RE = /לתשלום|לקופה|checkout|payment|תשלום|שליחת הזמנה|אמצעי תשלום|כרטיס אשראי/i;

  function isVisible(node) {
    if (!node || !(node instanceof Element)) return false;
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    return Boolean(node.offsetWidth || node.offsetHeight || node.getClientRects().length);
  }

  function visibleAll(selector, root = document) {
    return [...root.querySelectorAll(selector)].filter(isVisible);
  }

  function safeClick(node) {
    if (!node) return false;
    const label = `${node.getAttribute?.("aria-label") || ""} ${node.textContent || ""} ${node.getAttribute?.("href") || ""}`;
    if (CHECKOUT_RE.test(label)) return false;
    node.click();
    return true;
  }

  function nameTokens(name) {
    return String(name || "")
      .replace(/[^\u0590-\u05FFa-zA-Z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter((token) => token.length >= 2)
      .slice(0, 4);
  }

  function textMatchesName(text, name) {
    const tokens = nameTokens(name);
    if (!tokens.length) return false;
    const haystack = String(text || "");
    return tokens.every((token) => haystack.includes(token));
  }

  async function pauseForUser(message) {
    showPause(message);
    state.paused = true;
    await waitIfPaused();
  }

  function openDialogs() {
    return [
      ...document.querySelectorAll('[role="dialog"], [data-slot="dialog-content"], .modal, sp-dialog, .address-modal'),
    ].filter((node) => {
      const stateAttr = node.getAttribute("data-state");
      if (stateAttr === "closed") return false;
      return isVisible(node) || stateAttr === "open";
    });
  }

  function selfPointSearchInput() {
    return (
      visibleAll("input.search-input[type=search]")[0] ||
      visibleAll('input[aria-label*="חיפוש"]')[0] ||
      document.querySelector("input.search-input[type=search]") ||
      document.querySelector('input[aria-label*="חיפוש"]')
    );
  }

  function selfPointAddressDialog() {
    return openDialogs().find((node) => /כתובת|סניף|משלוח|איסוף/.test(node.textContent || ""));
  }

  function tileBarcodeHit(tile, barcode) {
    const wanted = digits(barcode);
    if (!wanted) return false;
    const html = tile.outerHTML || "";
    const attr = tile.getAttribute("barcode") || tile.getAttribute("data-barcode") || "";
    return digits(attr) === wanted || html.includes(wanted) || digits(tile.textContent).includes(wanted);
  }

  async function waitForSelfPointTile(item, allowSingle) {
    const started = Date.now();
    while (Date.now() - started < 6000) {
      const tiles = [...document.querySelectorAll("sp-product")];
      const match =
        tiles.find((tile) => tileBarcodeHit(tile, item.barcode)) ||
        tiles.find((tile) => textMatchesName(tile.textContent, item.name)) ||
        (allowSingle && tiles.length === 1 ? tiles[0] : null);
      if (match) return match;
      await sleep(200);
    }
    const tiles = [...document.querySelectorAll("sp-product")];
    return (
      tiles.find((tile) => tileBarcodeHit(tile, item.barcode)) ||
      tiles.find((tile) => textMatchesName(tile.textContent, item.name)) ||
      (allowSingle && tiles.length === 1 ? tiles[0] : null)
    );
  }

  async function searchSelfPoint(query) {
    const input = selfPointSearchInput();
    if (input) {
      input.focus();
      setNativeValue(input, query);
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, keyCode: 13 }));
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true, keyCode: 13 }));
      await sleep(900);
      return;
    }
    persistSession();
    location.assign(`/search/${encodeURIComponent(query)}`);
    await sleep(1400);
  }

  async function fillSelfPoint(items, storeName) {
    for (const item of items) {
      if (state.cancelled) break;
      await waitIfPaused();
      if (selfPointAddressDialog()) {
        await pauseForUser(`יש לבחור כתובת או סניף ב${storeName} ואז ללחוץ 'המשך מילוי'`);
        if (state.cancelled) break;
      }
      renderHud(`מחפש ${item.name || item.barcode}`);
      await searchSelfPoint(digits(item.barcode) || item.barcode);
      let tile = await waitForSelfPointTile(item, true);
      if (!tile && item.name) {
        await searchSelfPoint(item.name);
        tile = await waitForSelfPointTile(item, false);
      }
      if (selfPointAddressDialog()) {
        await pauseForUser(`יש לבחור כתובת או סניף ב${storeName} ואז ללחוץ 'המשך מילוי'`);
      }
      const addButton = tile?.querySelector("button.add-to-cart:not(.select)");
      const label = (addButton?.textContent || "").trim();
      if (!addButton || label === "בחרו") {
        skip(item, tile ? "לא נמצא כפתור הוספה" : `לא נמצא ב${storeName}`);
      } else if (!safeClick(addButton)) {
        skip(item, "הוספה לעגלה נחסמה");
      } else {
        await sleep(350);
        if (item.qty > 1) {
          const plus =
            tile.querySelector("sp-quantity button.plus") || document.querySelector("sp-quantity button.plus");
          for (let i = 1; i < item.qty; i += 1) {
            safeClick(plus);
            await sleep(220);
          }
        }
        state.added += 1;
      }
      state.doneCount += 1;
      persistSession();
      renderHud();
      reportProgress();
      await sleep(280);
    }
  }

  function victorySearchInput() {
    return (
      visibleAll('input[data-ew-id="site-search-input"]')[0] ||
      document.querySelector('input[data-ew-id="site-search-input"]')
    );
  }

  function victoryNoticeDialog() {
    return openDialogs().find((node) => /MaxCard|סטייה במשקל|הבנתי/.test(node.textContent || ""));
  }

  function victoryAddressOrLoginDialog() {
    return openDialogs().find((node) => {
      const text = node.textContent || "";
      if (/MaxCard|סטייה במשקל/.test(text)) return false;
      return /לאן שולחים|כתובת|משלוח|איסוף|התחברות|סיסמה|קוד אימות/.test(text);
    });
  }

  async function settleVictoryDialogs() {
    const notice = victoryNoticeDialog();
    if (notice) {
      const understood = [...notice.querySelectorAll("button")].find(
        (button) => (button.textContent || "").trim() === "הבנתי",
      );
      if (understood) {
        safeClick(understood);
        await sleep(350);
      }
    }
    if (victoryAddressOrLoginDialog()) {
      await pauseForUser("יש לבחור משלוח או להתחבר בויקטורי ואז ללחוץ 'המשך מילוי'");
    }
  }

  async function searchVictory(query) {
    const input = victorySearchInput();
    if (input) {
      input.focus();
      setNativeValue(input, query);
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, keyCode: 13 }));
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true, keyCode: 13 }));
    }
    const started = Date.now();
    while (Date.now() - started < 2500) {
      const current = new URLSearchParams(location.search).get("q");
      if (location.pathname.startsWith("/search") && current === query) return;
      await sleep(150);
    }
    persistSession();
    location.assign(`/search?q=${encodeURIComponent(query)}`);
    await sleep(1600);
  }

  function victoryCards() {
    return [...document.querySelectorAll('article[data-component="product-card"]')];
  }

  function matchVictoryCard(item, allowSingle) {
    const cards = victoryCards();
    const wanted = digits(item.barcode);
    return (
      cards.find((card) => (card.innerHTML || "").includes(wanted)) ||
      cards.find((card) => textMatchesName(card.textContent, item.name)) ||
      (allowSingle && cards.length === 1 ? cards[0] : null)
    );
  }

  async function waitForVictoryCard(item, allowSingle) {
    const started = Date.now();
    while (Date.now() - started < 6000) {
      const card = matchVictoryCard(item, allowSingle);
      if (card) return card;
      await sleep(200);
    }
    return matchVictoryCard(item, allowSingle);
  }

  function victoryAddButton(card) {
    return (
      visibleAll('button[aria-label="הוספה לסל"]', card)[0] ||
      visibleAll('button[data-action="quantity-increase"]', card)[0]
    );
  }

  function victoryIncreaseButton(card) {
    return visibleAll('button[data-action="quantity-increase"]', card)[0];
  }

  async function fillVictory(items) {
    for (const item of items) {
      if (state.cancelled) break;
      await waitIfPaused();
      await settleVictoryDialogs();
      if (state.cancelled) break;
      renderHud(`מחפש ${item.name || item.barcode}`);
      const barcode = digits(item.barcode) || item.barcode;
      await searchVictory(barcode);
      await settleVictoryDialogs();
      let card = await waitForVictoryCard(item, true);
      if (!card && item.name) {
        await searchVictory(item.name);
        await settleVictoryDialogs();
        card = await waitForVictoryCard(item, false);
      }
      const addButton = card ? victoryAddButton(card) : null;
      if (!card || !addButton) {
        skip(item, card ? "לא נמצא כפתור הוספה" : "לא נמצא בויקטורי");
      } else if (!safeClick(addButton)) {
        skip(item, "הוספה לעגלה נחסמה");
      } else {
        await sleep(400);
        await settleVictoryDialogs();
        for (let i = 1; i < item.qty; i += 1) {
          const plus = victoryIncreaseButton(card) || victoryAddButton(card);
          if (!plus || !safeClick(plus)) break;
          await sleep(240);
          await settleVictoryDialogs();
        }
        state.added += 1;
      }
      state.doneCount += 1;
      persistSession();
      renderHud();
      reportProgress();
      await sleep(280);
    }
  }

  function hatziSearchInput() {
    return visibleAll("input#headerSearchInput")[0] || document.querySelector("input#headerSearchInput");
  }

  function hatziAddressDialog() {
    return openDialogs().find((node) => /כתובת|משלוח|איסוף|התחבר|סיסמה/.test(node.textContent || ""));
  }

  function hatziCubes() {
    return [...document.querySelectorAll("app-product-cube-new, .product_cube")];
  }

  function hatziCubeRoot(node) {
    return node.closest("app-product-cube-new, .product_cube, .product-cube-container") || node;
  }

  function matchHatziCube(item, allowSingle) {
    const wanted = digits(item.barcode);
    const links = [...document.querySelectorAll('a[href*="/catalog/products/"]')];
    const link = links.find((anchor) => {
      const href = anchor.getAttribute("href") || "";
      return href.includes(`/catalog/products/`) && href.includes(`/${wanted}/`);
    });
    if (link) return hatziCubeRoot(link);
    const cubes = [...new Set(hatziCubes().map(hatziCubeRoot))];
    return (
      cubes.find((cube) => (cube.innerHTML || "").includes(`/${wanted}/`) || (cube.innerHTML || "").includes(wanted)) ||
      cubes.find((cube) => textMatchesName(cube.textContent, item.name)) ||
      (allowSingle && cubes.length === 1 ? cubes[0] : null)
    );
  }

  async function waitForHatziCube(item, allowSingle) {
    const started = Date.now();
    while (Date.now() - started < 7000) {
      const cube = matchHatziCube(item, allowSingle);
      if (cube) return cube;
      await sleep(200);
    }
    return matchHatziCube(item, allowSingle);
  }

  async function searchHatzi(query) {
    const input = hatziSearchInput();
    if (input) {
      input.focus();
      setNativeValue(input, query);
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, keyCode: 13 }));
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true, keyCode: 13 }));
      await sleep(900);
    }
    if (!location.pathname.includes("/searchResults/")) {
      persistSession();
      location.assign(`/searchResults/${encodeURIComponent(query)}`);
      await sleep(1600);
    } else if (!decodeURIComponent(location.pathname).includes(query)) {
      persistSession();
      location.assign(`/searchResults/${encodeURIComponent(query)}`);
      await sleep(1600);
    }
  }

  async function fillHatziHinam(items) {
    for (const item of items) {
      if (state.cancelled) break;
      await waitIfPaused();
      if (hatziAddressDialog()) {
        await pauseForUser("יש לבחור כתובת או להתחבר בחצי חינם ואז ללחוץ 'המשך מילוי'");
        if (state.cancelled) break;
      }
      renderHud(`מחפש ${item.name || item.barcode}`);
      const barcode = digits(item.barcode) || item.barcode;
      await searchHatzi(barcode);
      let cube = await waitForHatziCube(item, true);
      if (!cube && item.name) {
        await searchHatzi(item.name);
        cube = await waitForHatziCube(item, false);
      }
      if (hatziAddressDialog()) {
        await pauseForUser("יש לבחור כתובת או להתחבר בחצי חינם ואז ללחוץ 'המשך מילוי'");
      }
      const addButton =
        cube?.querySelector(".product_cube-add") ||
        (cube?.classList?.contains("product_cube-add") ? cube : null);
      if (!cube || !addButton) {
        skip(item, cube ? "לא נמצא כפתור הוספה" : "לא נמצא בחצי חינם");
      } else {
        for (let i = 0; i < item.qty; i += 1) {
          if (!safeClick(addButton)) break;
          await sleep(260);
        }
        state.added += 1;
      }
      state.doneCount += 1;
      persistSession();
      renderHud();
      reportProgress();
      await sleep(280);
    }
  }

  async function runJob(job, resume) {
    if (!job || job.storeId !== storeId || !Array.isArray(job.items) || state.running) return;
    if (job.timestamp && job.timestamp === state.activeJobTs) return;
    state.activeJobTs = job.timestamp || Date.now();
    state.activeJob = job;
    state.running = true;
    state.cancelled = false;
    state.paused = false;
    state.added = resume?.added || 0;
    state.skipped = Array.isArray(resume?.skipped) ? resume.skipped : [];
    state.total = job.items.length;
    state.doneCount = resume?.doneCount || 0;
    persistSession();
    state.currentName = remainingName(job.items, state.doneCount);
    renderHud(state.doneCount ? "ממשיך למלא את העגלה" : "מתחיל למלא את העגלה");

    const remaining = job.items.slice(state.doneCount);
    try {
      if (storeId === "rami-levy") await fillRamiLevy(remaining);
      else if (storeId === "shufersal") await fillShufersal(remaining);
      else if (storeId === "victory") await fillVictory(remaining);
      else if (storeId === "hatzi-hinam") await fillHatziHinam(remaining);
      else if (storeId === "mahsanei-hashuk") await fillSelfPoint(remaining, "מחסני השוק");
      else await fillSelfPoint(remaining, "קרפור");
    } catch (error) {
      skip({ barcode: "", name: "מילוי" }, error?.message || "המילוי נכשל");
    }

    clearSession();
    showDone();
    sendChromeMessage({
      type: "GC_FILL_DONE",
      storeId,
      cancelled: state.cancelled,
      added: state.added,
      skipped: state.skipped.length,
    });
    state.running = false;

    if (!state.cancelled && storeId === "rami-levy") {
      setTimeout(() => location.reload(), 900);
    } else if (!state.cancelled && storeId === "shufersal") {
      setTimeout(() => location.reload(), 900);
    }
  }

  function remainingName(items, doneCount) {
    const item = items[doneCount] || items[0];
    return item?.name || item?.barcode || "";
  }

  window.__gcFiller = { runJob, storeId, announcePending };

  if (hasChromeRuntime() && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === "GC_START_FILL") {
        runJob(message.job);
        sendResponse({ ok: true });
      }
    });

    sendChromeMessage({ type: "GC_GET_JOB", storeId }, (response) => {
      if (response?.job) runJob(response.job);
    });
  }

  const saved = readSession();
  if (saved?.status === "running" && saved.job?.storeId === storeId && Array.isArray(saved.job.items)) {
    runJob(saved.job, saved);
  }
})();

(() => {
  const storeId = gcStoreIdFromHost(location.hostname);
  if (!storeId) return;

  const pending = gcCapturePendingFill(location, typeof sessionStorage !== "undefined" ? sessionStorage : null);
  if (!pending || pending.storeId !== storeId) return;

  const items = gcSanitizeFillItems(pending.items);
  if (!items) return;
  const job = { storeId, items, timestamp: Date.now() };

  try {
    const cleaned = gcStripFillParamsFromUrl(location.href);
    if (cleaned) history.replaceState(null, "", cleaned);
  } catch {
    /* URL cleanup is best-effort */
  }

  function announce() {
    if (window.__gcFiller && typeof window.__gcFiller.announcePending === "function") {
      window.__gcFiller.announcePending(job);
    }
  }

  let started = false;
  function startFill() {
    if (started) return;
    started = true;
    announce();
    if (window.__gcFiller && typeof window.__gcFiller.runJob === "function") {
      window.__gcFiller.runJob(job);
    }
  }

  function spaRootReady() {
    if (!document.body) return false;
    return Boolean(
      document.querySelector(
        "input, sp-product, article[data-component='product-card'], app-product-cube-new, #__next, #root, main",
      ) || document.body.children.length > 0,
    );
  }

  function whenDomReady(callback) {
    if (document.readyState !== "loading") {
      callback();
      return;
    }
    document.addEventListener("DOMContentLoaded", callback, { once: true });
  }

  function waitForSpaThenStart() {
    announce();
    if (spaRootReady()) {
      startFill();
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      if (spaRootReady() || Date.now() - started > 8000) {
        clearInterval(timer);
        startFill();
      }
    }, 150);
    if (typeof MutationObserver === "function" && document.documentElement) {
      const observer = new MutationObserver(() => {
        if (!spaRootReady()) return;
        observer.disconnect();
        clearInterval(timer);
        startFill();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  announce();
  whenDomReady(waitForSpaThenStart);
})();
