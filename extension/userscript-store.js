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
