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

const API_ORIGINS = [
  "http://localhost:3000",
  "https://grocery-compare-xi-virid.vercel.app",
];
const REMOTE_STORAGE_KEY = "gc_remote_fill";

function formatLastFill(job) {
  if (!job) return "עדיין לא בוצע מילוי.";
  const store = STORE_NAMES[job.storeId] || job.storeName || job.storeId;
  const when = job.timestamp ? new Date(job.timestamp).toLocaleString("he-IL") : "";
  const status = STATUS_LABELS[job.status] || job.status || "";
  const count = job.itemCount != null ? `${job.itemCount} מוצרים` : "";
  return [store, count, status, when].filter(Boolean).join(" · ");
}

async function resolveApiOrigin(preferred) {
  const origins = preferred && API_ORIGINS.includes(preferred)
    ? [preferred, ...API_ORIGINS.filter((origin) => origin !== preferred)]
    : API_ORIGINS;
  for (const origin of origins) {
    try {
      const res = await fetch(`${origin}/api/status`, { cache: "no-store" });
      if (res.ok) return origin;
    } catch {
      /* try the next origin */
    }
  }
  return "https://grocery-compare-xi-virid.vercel.app";
}

function renderPairing(pairing) {
  const codeEl = document.getElementById("pair-code");
  const statusEl = document.getElementById("pair-status");
  const listenRow = document.getElementById("listen-row");
  const listenToggle = document.getElementById("listen-toggle");
  if (!codeEl || !statusEl || !listenRow || !listenToggle) return;

  if (!pairing?.code) {
    codeEl.hidden = true;
    codeEl.textContent = "";
    statusEl.textContent = "עדיין אין קוד חיבור.";
    listenRow.hidden = true;
    return;
  }

  codeEl.hidden = false;
  codeEl.textContent = pairing.code;
  statusEl.textContent = pairing.enabled === false
    ? "ההאזנה כבויה. הדליקו כדי לקבל עגלות מהנייד."
    : "המחשב מאזין. הזינו את הקוד בנייד ולחצו שליחה.";
  listenRow.hidden = false;
  listenToggle.checked = pairing.enabled !== false;
}

async function createPairing() {
  const button = document.getElementById("pair-btn");
  const statusEl = document.getElementById("pair-status");
  if (button) button.disabled = true;
  if (statusEl) statusEl.textContent = "יוצר קוד חיבור...";
  try {
    const origin = await resolveApiOrigin();
    const res = await fetch(`${origin}/api/remote-fill/pair`, {
      method: "POST",
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok || !data?.code || !data?.pollSecret) {
      throw new Error(data?.error || "יצירת הקוד נכשלה");
    }
    const pairing = {
      code: data.code,
      pollSecret: data.pollSecret,
      enabled: true,
      origin,
    };
    await chrome.storage.local.set({ [REMOTE_STORAGE_KEY]: pairing });
    renderPairing(pairing);
  } catch (error) {
    if (statusEl) statusEl.textContent = error?.message || "יצירת הקוד נכשלה";
  } finally {
    if (button) button.disabled = false;
  }
}

chrome.storage.local.get(["gc_last_fill", REMOTE_STORAGE_KEY], (data) => {
  const el = document.getElementById("last-fill");
  if (el) el.textContent = formatLastFill(data.gc_last_fill);
  renderPairing(data[REMOTE_STORAGE_KEY]);
});

document.getElementById("pair-btn")?.addEventListener("click", () => {
  createPairing().catch(() => {});
});

document.getElementById("listen-toggle")?.addEventListener("change", async (event) => {
  const enabled = Boolean(event.target.checked);
  const data = await chrome.storage.local.get(REMOTE_STORAGE_KEY);
  const pairing = data[REMOTE_STORAGE_KEY];
  if (!pairing) return;
  const next = { ...pairing, enabled };
  await chrome.storage.local.set({ [REMOTE_STORAGE_KEY]: next });
  renderPairing(next);
});
