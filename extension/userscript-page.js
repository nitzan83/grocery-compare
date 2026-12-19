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
