const ALLOWED_STORES = new Set([
  "carrefour",
  "rami-levy",
  "shufersal",
  "victory",
  "hatzi-hinam",
  "mahsanei-hashuk",
]);

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return;
  if (message.type === "GC_FILL_PROGRESS" || message.type === "GC_FILL_DONE") {
    sendResponse({ ok: true });
    return;
  }
  if (message.type === "GC_GET_JOB") {
    sendResponse({ job: null });
    return;
  }
  if (message.type === "GC_PING") {
    sendResponse({ ok: true, stores: [...ALLOWED_STORES] });
  }
});
