// ==UserScript==
// @name Grocery Compare — מילוי עגלה בקליק
// @namespace https://grocery-compare-xi-virid.vercel.app/
// @version 0.1.0
// @description ממלא את עגלת הקניות בקרפור, רמי לוי ושופרסל מתוך Grocery Compare. לא מבצע תשלום או שליחת הזמנה.
// @match https://grocery-compare-xi-virid.vercel.app/*
// @match https://www.carrefour.co.il/*
// @match https://www.rami-levy.co.il/*
// @match https://www.shufersal.co.il/*
// @grant none
// @run-at document-idle
// ==/UserScript==

const GC_FILL_HASH_KEY = "gc_fill";
const GC_MAX_FILL_URL_LENGTH = 8192;
const GC_ALLOWED_STORES = new Set(["carrefour", "rami-levy", "shufersal"]);
const GC_STORE_HOSTS = {
  "www.carrefour.co.il": "carrefour",
  "www.rami-levy.co.il": "rami-levy",
  "www.shufersal.co.il": "shufersal",
};
const GC_STORE_HOME_URLS = {
  carrefour: "https://www.carrefour.co.il/",
  "rami-levy": "https://www.rami-levy.co.il/he/online/market",
  shufersal: "https://www.shufersal.co.il/online/he",
};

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

function gcBuildStoreFillUrl(storeId, items) {
  const home = GC_STORE_HOME_URLS[storeId];
  if (!home) return null;
  const cleaned = gcSanitizeFillItems(items);
  if (!cleaned) return null;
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
    const url = `${home}#${GC_FILL_HASH_KEY}=${encoded}`;
    if (url.length <= GC_MAX_FILL_URL_LENGTH) return url;
  }
  return null;
}

(() => {
  const VERSION = "0.1.0";
  if (location.hostname !== "grocery-compare-xi-virid.vercel.app") return;

  function markReady() {
    const root = document.documentElement;
    if (!root) return;
    root.dataset.gcUserscriptVersion = VERSION;
    window.postMessage({ type: "GC_USERSCRIPT_READY", version: VERSION }, window.location.origin);
  }

  if (document.documentElement) {
    markReady();
  } else {
    document.addEventListener("DOMContentLoaded", markReady, { once: true });
  }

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

  const STORE_HOSTS = {
    "www.carrefour.co.il": "carrefour",
    "www.rami-levy.co.il": "rami-levy",
    "www.shufersal.co.il": "shufersal",
  };

  const CART_URLS = {
    carrefour: "https://www.carrefour.co.il/",
    "rami-levy": "https://www.rami-levy.co.il/he/online/market",
    shufersal: "https://www.shufersal.co.il/online/he/cart",
  };

  const storeId = STORE_HOSTS[location.hostname];
  if (!storeId) return;

  const state = {
    cancelled: false,
    paused: false,
    running: false,
    activeJobTs: 0,
    added: 0,
    skipped: [],
    total: 0,
    doneCount: 0,
    resume: null,
  };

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
    let host = document.getElementById("gc-fill-hud-host");
    if (host?.shadowRoot) return host.shadowRoot;
    host = document.createElement("div");
    host.id = "gc-fill-hud-host";
    host.style.all = "initial";
    host.style.position = "fixed";
    host.style.left = "16px";
    host.style.bottom = "16px";
    host.style.zIndex = "2147483646";
    document.documentElement.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .hud {
          direction: rtl;
          width: min(320px, calc(100vw - 32px));
          background: #fffdf8;
          color: #1c1917;
          border: 1px solid #e7e0d4;
          border-radius: 16px;
          box-shadow: 0 10px 30px rgba(28, 25, 23, 0.16);
          font-family: "Segoe UI", "Heebo", Arial, sans-serif;
          padding: 12px 14px;
        }
        h2 { margin: 0 0 6px; font-size: 15px; }
        p { margin: 0 0 6px; font-size: 13px; line-height: 1.4; }
        .muted { color: #57534e; }
        .warn { color: #9a3412; }
        ul { margin: 6px 0 0; padding: 0 16px 0 0; max-height: 120px; overflow: auto; font-size: 12px; }
        .row { display: flex; gap: 8px; margin-top: 10px; }
        button {
          border: 0;
          border-radius: 999px;
          padding: 7px 12px;
          font: inherit;
          font-size: 13px;
          cursor: pointer;
        }
        .primary { background: #0f6b4c; color: #fff; }
        .ghost { background: #e5f4ed; color: #0f6b4c; }
        .danger { background: #fff; color: #9a3412; border: 1px solid #e7e0d4; }
      </style>
      <div class="hud" dir="rtl" lang="he">
        <h2>מילוי עגלה</h2>
        <p id="progress" class="muted">מתחיל...</p>
        <p id="counts"></p>
        <p id="pause" class="warn" hidden></p>
        <ul id="skipped"></ul>
        <div class="row">
          <button type="button" class="danger" id="cancel">ביטול</button>
          <button type="button" class="ghost" id="continue" hidden>המשך מילוי</button>
          <button type="button" class="primary" id="cart" hidden>עבור לעגלה</button>
          <button type="button" class="ghost" id="close" hidden>סגירה</button>
        </div>
      </div>
    `;
    shadow.getElementById("cancel").addEventListener("click", () => {
      state.cancelled = true;
      if (state.resume) state.resume();
    });
    shadow.getElementById("continue").addEventListener("click", () => {
      state.paused = false;
      shadow.getElementById("continue").hidden = true;
      shadow.getElementById("pause").hidden = true;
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

  function renderHud(message) {
    const shadow = hudRoot();
    shadow.getElementById("progress").textContent =
      message || `${state.doneCount}/${state.total}`;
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
    const pause = shadow.getElementById("pause");
    pause.hidden = false;
    pause.textContent = text;
    shadow.getElementById("continue").hidden = false;
    renderHud("ממתין לפעולה שלכם");
  }

  function showDone() {
    const shadow = hudRoot();
    shadow.getElementById("cancel").hidden = true;
    shadow.getElementById("continue").hidden = true;
    shadow.getElementById("cart").hidden = false;
    shadow.getElementById("close").hidden = false;
    renderHud(state.cancelled ? "המילוי בוטל" : "המילוי הסתיים");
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
    sendChromeMessage({
      type: "GC_FILL_PROGRESS",
      storeId,
      status: "running",
      added: state.added,
      skipped: state.skipped.length,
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

  function carrefourSearchInput() {
    return (
      document.querySelector("input.search-input[type=search]") ||
      document.querySelector('input[aria-label*="חיפוש"]')
    );
  }

  function carrefourAddressDialog() {
    const dialogs = [
      ...document.querySelectorAll('[role="dialog"], .modal, sp-dialog, .address-modal'),
    ];
    return dialogs.find((node) => /כתובת|סניף|משלוח|איסוף/.test(node.textContent || ""));
  }

  async function waitForCarrefourTile(item) {
    const started = Date.now();
    const wanted = digits(item.barcode);
    while (Date.now() - started < 5000) {
      const tiles = [...document.querySelectorAll("sp-product")];
      const match =
        tiles.find((tile) => digits(tile.textContent).includes(wanted)) ||
        tiles.find((tile) => (tile.getAttribute("barcode") || "") === item.barcode) ||
        (tiles.length === 1 ? tiles[0] : null);
      if (match) return match;
      await sleep(200);
    }
    return document.querySelector("sp-product");
  }

  async function fillCarrefour(items) {
    for (const item of items) {
      if (state.cancelled) break;
      await waitIfPaused();
      if (carrefourAddressDialog()) {
        showPause("יש לבחור כתובת או סניף בקרפור ואז ללחוץ 'המשך מילוי'");
        state.paused = true;
        await waitIfPaused();
        if (state.cancelled) break;
      }
      const input = carrefourSearchInput();
      if (input) {
        input.focus();
        setNativeValue(input, item.barcode);
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, keyCode: 13 }));
        input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true, keyCode: 13 }));
      } else {
        location.assign(`/search/${encodeURIComponent(item.barcode)}`);
        await sleep(1200);
      }
      const tile = await waitForCarrefourTile(item);
      if (carrefourAddressDialog()) {
        showPause("יש לבחור כתובת או סניף בקרפור ואז ללחוץ 'המשך מילוי'");
        state.paused = true;
        await waitIfPaused();
      }
      const addButton = tile?.querySelector("button.add-to-cart:not(.select)");
      const label = (addButton?.textContent || "").trim();
      if (!addButton || label === "בחרו") {
        skip(item, tile ? "לא נמצא כפתור הוספה" : "לא נמצא בקרפור");
      } else {
        addButton.click();
        await sleep(350);
        if (item.qty > 1) {
          const plus = tile.querySelector("sp-quantity button.plus") || document.querySelector("sp-quantity button.plus");
          for (let i = 1; i < item.qty; i += 1) {
            plus?.click();
            await sleep(220);
          }
        }
        state.added += 1;
      }
      state.doneCount += 1;
      renderHud();
      reportProgress();
      await sleep(280);
    }
  }

  async function runJob(job) {
    if (!job || job.storeId !== storeId || !Array.isArray(job.items) || state.running) return;
    if (job.timestamp && job.timestamp === state.activeJobTs) return;
    state.activeJobTs = job.timestamp || Date.now();
    state.running = true;
    state.cancelled = false;
    state.paused = false;
    state.added = 0;
    state.skipped = [];
    state.total = job.items.length;
    state.doneCount = 0;
    renderHud("מתחיל למלא את העגלה");

    try {
      if (storeId === "rami-levy") await fillRamiLevy(job.items);
      else if (storeId === "shufersal") await fillShufersal(job.items);
      else await fillCarrefour(job.items);
    } catch (error) {
      skip({ barcode: "", name: "מילוי" }, error?.message || "המילוי נכשל");
    }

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

  window.__gcFiller = { runJob, storeId };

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
})();

(() => {
  const storeId = GC_STORE_HOSTS[location.hostname];
  if (!storeId) return;
  const parsed = gcParseFillHash(location.hash);
  if (!parsed) return;
  try {
    history.replaceState(null, "", `${location.pathname}${location.search}`);
  } catch {
    /* hash cleanup is best-effort */
  }
  if (parsed.storeId !== storeId) return;
  const items = gcSanitizeFillItems(parsed.items);
  if (!items) return;
  const job = { storeId, items, timestamp: Date.now() };
  const start = () => {
    if (window.__gcFiller && typeof window.__gcFiller.runJob === "function") {
      window.__gcFiller.runJob(job);
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
