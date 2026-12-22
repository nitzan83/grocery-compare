(() => {
  const VERSION = "ios-app-1.0";
  window.__GC_IOS_APP__ = true;

  const ALLOWED_STORES = new Set([
    "carrefour",
    "rami-levy",
    "shufersal",
    "victory",
    "hatzi-hinam",
    "mahsanei-hashuk",
  ]);

  function postNative(payload) {
    try {
      window.webkit.messageHandlers.gcApp.postMessage(payload);
    } catch {
      /* Native bridge is only present inside the iOS app. */
    }
  }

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
      /* CustomEvent may be unavailable */
    }
    window.postMessage({ type: "GC_USERSCRIPT_READY", version: VERSION }, window.location.origin);
  }

  function sanitizeItems(items) {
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

  function encodeBase64Url(text) {
    const bytes = new TextEncoder().encode(String(text));
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  const STORE_HOME_URLS = {
    carrefour: "https://www.carrefour.co.il/",
    "rami-levy": "https://www.rami-levy.co.il/he/online/market",
    shufersal: "https://www.shufersal.co.il/online/he",
    victory: "https://www.victoryonline.co.il/",
    "hatzi-hinam": "https://shop.hazi-hinam.co.il/",
    "mahsanei-hashuk": "https://www.mck.co.il/",
  };

  function buildStoreFillUrl(storeId, items) {
    const home = STORE_HOME_URLS[storeId];
    const cleaned = sanitizeItems(items);
    if (!home || !cleaned) return null;
    const encoded = encodeBase64Url(JSON.stringify({ storeId, items: cleaned }));
    const join = home.includes("?") ? "&" : "?";
    return `${home}${join}gc_fill=${encoded}#gc_fill=${encoded}`;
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

  function isFillUrl(href) {
    try {
      const url = new URL(href, location.href);
      if (!storeIdFromHost(url.hostname)) return false;
      if (url.searchParams.get("gc_fill")) return true;
      return String(url.hash || "").startsWith("#gc_fill=");
    } catch {
      return false;
    }
  }

  function handOffFill(url, storeId, items) {
    postNative({
      type: "startFill",
      url: String(url || ""),
      storeId: storeId || "",
      items: items || [],
    });
    window.postMessage(
      {
        type: "GC_FILL_STATUS",
        ok: true,
        storeId,
        status: "running",
        itemCount: Array.isArray(items) ? items.length : 0,
      },
      window.location.origin,
    );
  }

  function closeFillModal() {
    const close = document.querySelector('[data-fill-cart-modal] button');
    if (close) close.click();
  }

  let handingOff = false;

  function preferNativeFillFromModal() {
    if (handingOff) return false;
    const modal = document.querySelector("[data-fill-cart-modal]");
    if (!modal) return false;
    const iosTab = modal.querySelector('[data-fill-tab="ios"]');
    if (iosTab && iosTab.getAttribute("aria-selected") !== "true") {
      iosTab.click();
    }
    const link = modal.querySelector("[data-userscript-fill-link]");
    const href = link && link.getAttribute("href");
    if (!href || !isFillUrl(href)) return false;
    const storeId = modal.getAttribute("data-fill-cart-modal") || storeIdFromHost(new URL(href, location.href).hostname);
    handingOff = true;
    handOffFill(href, storeId, []);
    closeFillModal();
    window.setTimeout(() => {
      handingOff = false;
    }, 1500);
    return true;
  }

  markReady();

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.type !== "GC_FILL_CART_USERSCRIPT") return;
    if (!ALLOWED_STORES.has(data.storeId)) {
      window.postMessage(
        { type: "GC_FILL_STATUS", ok: false, error: "רשת לא נתמכת" },
        window.location.origin,
      );
      return;
    }
    const items = sanitizeItems(data.items);
    if (!items) {
      window.postMessage(
        { type: "GC_FILL_STATUS", ok: false, error: "רשימת מוצרים לא תקינה" },
        window.location.origin,
      );
      return;
    }
    const url = buildStoreFillUrl(data.storeId, items);
    if (!url) {
      window.postMessage(
        { type: "GC_FILL_STATUS", ok: false, error: "רשימת המוצרים ארוכה מדי לקישור" },
        window.location.origin,
      );
      return;
    }
    handOffFill(url, data.storeId, items);
  });

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!anchor) return;
      const href = anchor.href;
      if (!href) return;
      let parsed;
      try {
        parsed = new URL(href, location.href);
      } catch {
        return;
      }
      if (isFillUrl(href) || storeIdFromHost(parsed.hostname)) {
        event.preventDefault();
        event.stopPropagation();
        if (isFillUrl(href)) {
          handOffFill(href, storeIdFromHost(parsed.hostname), []);
        } else {
          postNative({ type: "openStore", url: href });
        }
      }
    },
    true,
  );

  const observer = new MutationObserver(() => {
    preferNativeFillFromModal();
  });
  const startObserving = () => {
    if (!document.documentElement) return;
    observer.observe(document.documentElement, { childList: true, subtree: true });
    preferNativeFillFromModal();
  };
  if (document.documentElement) startObserving();
  else document.addEventListener("DOMContentLoaded", startObserving, { once: true });
})();
