const STORE_NAMES = {
  carrefour: "קרפור",
  "rami-levy": "רמי לוי",
  shufersal: "שופרסל",
  victory: "ויקטורי",
  "hatzi-hinam": "חצי חינם",
  "mahsanei-hashuk": "מחסני השוק",
};

const STATUS_LABELS = {
  pending: "ממתין",
  running: "בתהליך",
  done: "הושלם",
  cancelled: "בוטל",
};

function formatLastFill(job) {
  if (!job) return "עדיין לא בוצע מילוי.";
  const store = STORE_NAMES[job.storeId] || job.storeName || job.storeId;
  const when = job.timestamp ? new Date(job.timestamp).toLocaleString("he-IL") : "";
  const status = STATUS_LABELS[job.status] || job.status || "";
  const count = job.itemCount != null ? `${job.itemCount} מוצרים` : "";
  return [store, count, status, when].filter(Boolean).join(" · ");
}

chrome.storage.local.get("gc_last_fill", (data) => {
  const el = document.getElementById("last-fill");
  if (el) el.textContent = formatLastFill(data.gc_last_fill);
});
