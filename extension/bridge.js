(() => {
  const VERSION = chrome.runtime.getManifest().version;
  const ALLOWED_STORES = new Set([
    "carrefour",
    "rami-levy",
    "shufersal",
    "victory",
    "hatzi-hinam",
    "mahsanei-hashuk",
  ]);

  function markReady() {
    const root = document.documentElement;
    if (!root) return;
    root.dataset.gcExtVersion = VERSION;
    window.postMessage({ type: "GC_EXT_READY", version: VERSION }, window.location.origin);
  }

  if (document.documentElement) {
    markReady();
  } else {
    document.addEventListener("DOMContentLoaded", markReady, { once: true });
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

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.type !== "GC_FILL_CART") return;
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
    chrome.runtime.sendMessage(
      { type: "GC_FILL_CART", storeId: data.storeId, items },
      (response) => {
        const payload = response || {
          ok: false,
          error: chrome.runtime.lastError?.message || "התוסף לא הגיב",
        };
        window.postMessage({ type: "GC_FILL_STATUS", ...payload }, window.location.origin);
      },
    );
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== "GC_FILL_STATUS") return;
    window.postMessage(message, window.location.origin);
  });
})();
