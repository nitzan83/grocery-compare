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
