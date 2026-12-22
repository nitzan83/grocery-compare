const ALLOWED_STORES = new Set([
  "carrefour",
  "rami-levy",
  "shufersal",
  "victory",
  "hatzi-hinam",
  "mahsanei-hashuk",
]);
const JOB_TTL_MS = 10 * 60 * 1000;
const PAGE_ORIGINS = [
  "https://grocery-compare-xi-virid.vercel.app",
  "http://localhost:3000",
];

const STORE_TABS = {
  carrefour: {
    url: "https://www.carrefour.co.il/",
    host: "www.carrefour.co.il",
    nameHe: "קרפור",
  },
  "rami-levy": {
    url: "https://www.rami-levy.co.il/he/online/market",
    host: "www.rami-levy.co.il",
    nameHe: "רמי לוי",
  },
  shufersal: {
    url: "https://www.shufersal.co.il/online/he",
    host: "www.shufersal.co.il",
    nameHe: "שופרסל",
  },
  victory: {
    url: "https://www.victoryonline.co.il/",
    host: "www.victoryonline.co.il",
    nameHe: "ויקטורי",
  },
  "hatzi-hinam": {
    url: "https://shop.hazi-hinam.co.il/",
    host: "shop.hazi-hinam.co.il",
    nameHe: "חצי חינם",
  },
  "mahsanei-hashuk": {
    url: "https://www.mck.co.il/",
    host: "www.mck.co.il",
    nameHe: "מחסני השוק",
  },
};

function jobKey(storeId) {
  return `gc_fill_${storeId}`;
}

function isExpired(job) {
  return !job || typeof job.timestamp !== "number" || Date.now() - job.timestamp > JOB_TTL_MS;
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

function senderOrigin(sender) {
  try {
    return sender?.url ? new URL(sender.url).origin : "";
  } catch {
    return "";
  }
}

function isTrustedPageSender(sender) {
  return PAGE_ORIGINS.includes(senderOrigin(sender));
}

async function saveJob(storeId, items) {
  const job = {
    storeId,
    items,
    timestamp: Date.now(),
    status: "pending",
  };
  await chrome.storage.local.set({
    [jobKey(storeId)]: job,
    gc_last_fill: {
      storeId,
      storeName: STORE_TABS[storeId].nameHe,
      itemCount: items.length,
      timestamp: job.timestamp,
      status: "pending",
    },
  });
  return job;
}

async function readJob(storeId) {
  const data = await chrome.storage.local.get(jobKey(storeId));
  const job = data[jobKey(storeId)];
  if (isExpired(job)) {
    if (job) await chrome.storage.local.remove(jobKey(storeId));
    return null;
  }
  return job;
}

async function updateLastFill(patch) {
  const data = await chrome.storage.local.get("gc_last_fill");
  const current = data.gc_last_fill || {};
  await chrome.storage.local.set({ gc_last_fill: { ...current, ...patch } });
}

async function notifyPages(message) {
  const tabs = await chrome.tabs.query({
    url: PAGE_ORIGINS.map((origin) => `${origin}/*`),
  });
  await Promise.all(
    tabs.map(async (tab) => {
      if (!tab.id) return;
      try {
        await chrome.tabs.sendMessage(tab.id, message);
      } catch {
        /* tab may not have the bridge yet */
      }
    }),
  );
}

function waitForTabComplete(tabId) {
  return new Promise((resolve) => {
    const finish = () => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    const listener = (id, info) => {
      if (id === tabId && info.status === "complete") finish();
    };
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId).then((tab) => {
      if (tab.status === "complete") finish();
    }).catch(finish);
    setTimeout(finish, 15000);
  });
}

async function openStoreTab(storeId) {
  const store = STORE_TABS[storeId];
  const existing = await chrome.tabs.query({
    url: [`https://${store.host}/*`, `https://www.${store.host.replace(/^www\./, "")}/*`, `https://${store.host.replace(/^www\./, "")}/*`],
  });
  if (existing[0]?.id) {
    const tabId = existing[0].id;
    await chrome.tabs.update(tabId, { active: true, url: store.url });
    if (existing[0].windowId != null) {
      await chrome.windows.update(existing[0].windowId, { focused: true });
    }
    await waitForTabComplete(tabId);
    return tabId;
  }
  const tab = await chrome.tabs.create({ url: store.url, active: true });
  await waitForTabComplete(tab.id);
  return tab.id;
}

async function injectFiller(tabId, job) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "GC_START_FILL", job });
    return;
  } catch {
    /* filler not injected yet */
  }
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["filler.js"],
  });
  await chrome.tabs.sendMessage(tabId, { type: "GC_START_FILL", job });
}

async function startFill(storeId, items) {
  const job = await saveJob(storeId, items);
  const tabId = await openStoreTab(storeId);
  await injectFiller(tabId, job);
  await updateLastFill({ status: "running" });
  await notifyPages({
    type: "GC_FILL_STATUS",
    ok: true,
    storeId,
    status: "running",
    itemCount: items.length,
  });
  return { ok: true, storeId, itemCount: items.length, status: "running" };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "GC_FILL_CART") {
    if (!isTrustedPageSender(sender)) {
      sendResponse({ ok: false, error: "מקור לא מורשה" });
      return;
    }
    if (!ALLOWED_STORES.has(message.storeId)) {
      sendResponse({ ok: false, error: "רשת לא נתמכת" });
      return;
    }
    const items = sanitizeItems(message.items);
    if (!items) {
      sendResponse({ ok: false, error: "רשימת מוצרים לא תקינה" });
      return;
    }
    startFill(message.storeId, items)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ ok: false, error: error?.message || "פתיחת הרשת נכשלה" });
      });
    return true;
  }

  if (message.type === "GC_GET_JOB") {
    const storeId = message.storeId;
    if (!ALLOWED_STORES.has(storeId)) {
      sendResponse({ job: null });
      return;
    }
    readJob(storeId)
      .then((job) => sendResponse({ job }))
      .catch(() => sendResponse({ job: null }));
    return true;
  }

  if (message.type === "GC_FILL_PROGRESS") {
    updateLastFill({
      status: message.status || "running",
      added: message.added,
      skipped: message.skipped,
    }).catch(() => {});
    notifyPages({
      type: "GC_FILL_STATUS",
      ok: true,
      storeId: message.storeId,
      status: message.status || "running",
      added: message.added,
      skipped: message.skipped,
    }).catch(() => {});
    relayRemoteProgress({
      status: "running",
      progress: {
        done: Number(message.done) || 0,
        total: Number(message.total) || 0,
        currentItem: message.currentItem || null,
      },
    }).catch(() => {});
    return;
  }

  if (message.type === "GC_FILL_DONE") {
    const storeId = message.storeId;
    if (ALLOWED_STORES.has(storeId)) {
      chrome.storage.local.remove(jobKey(storeId)).catch(() => {});
    }
    updateLastFill({
      status: message.cancelled ? "cancelled" : "done",
      added: message.added,
      skipped: message.skipped,
    }).catch(() => {});
    notifyPages({
      type: "GC_FILL_STATUS",
      ok: !message.cancelled,
      storeId,
      status: message.cancelled ? "cancelled" : "done",
      added: message.added,
      skipped: message.skipped,
    }).catch(() => {});
    relayRemoteProgress({
      status: message.cancelled ? "error" : "done",
      error: message.cancelled ? "המילוי בוטל במחשב" : null,
      progress: {
        done: Number(message.added) || 0,
        total: Number(message.added || 0) + Number(message.skipped || 0),
        currentItem: null,
      },
    }).catch(() => {});
  }
});

const REMOTE_ALARM = "gc-remote-fill-poll";
const REMOTE_POLL_MS = 10000;
const REMOTE_STORAGE_KEY = "gc_remote_fill";
const REMOTE_JOB_KEY = "gc_remote_fill_job";
const API_ORIGINS = [
  "http://localhost:3000",
  "https://grocery-compare-xi-virid.vercel.app",
];

let remotePollTimer = null;
let remotePollInFlight = false;

async function readRemotePairing() {
  const data = await chrome.storage.local.get(REMOTE_STORAGE_KEY);
  const pairing = data[REMOTE_STORAGE_KEY];
  if (!pairing || typeof pairing !== "object") return null;
  if (typeof pairing.code !== "string" || typeof pairing.pollSecret !== "string") return null;
  return pairing;
}

async function remoteApiOrigin(pairing) {
  if (pairing?.origin && API_ORIGINS.includes(pairing.origin)) return pairing.origin;
  for (const origin of API_ORIGINS) {
    try {
      const res = await fetch(`${origin}/api/status`, { cache: "no-store" });
      if (res.ok) return origin;
    } catch {
      /* try the next origin */
    }
  }
  return API_ORIGINS[1];
}

async function relayRemoteProgress(patch) {
  const pairing = await readRemotePairing();
  const data = await chrome.storage.local.get(REMOTE_JOB_KEY);
  const job = data[REMOTE_JOB_KEY];
  if (!pairing?.pollSecret || !job?.jobId || !job?.code) return;
  const origin = await remoteApiOrigin(pairing);
  await fetch(`${origin}/api/remote-fill/job`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      code: job.code,
      secret: pairing.pollSecret,
      jobId: job.jobId,
      status: patch.status,
      progress: patch.progress,
      error: patch.error || null,
    }),
  });
  if (patch.status === "done" || patch.status === "error") {
    await chrome.storage.local.remove(REMOTE_JOB_KEY);
  }
}

async function pollRemoteFill() {
  if (remotePollInFlight) return;
  const pairing = await readRemotePairing();
  if (!pairing || pairing.enabled === false) return;
  remotePollInFlight = true;
  try {
    const origin = pairing.origin || (await remoteApiOrigin(pairing));
    const url = `${origin}/api/remote-fill/poll?code=${encodeURIComponent(pairing.code)}&secret=${encodeURIComponent(pairing.pollSecret)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const job = data?.job;
    if (!job || !ALLOWED_STORES.has(job.storeId)) return;
    const items = sanitizeItems(job.items);
    if (!items || typeof job.jobId !== "string") return;
    await chrome.storage.local.set({
      [REMOTE_JOB_KEY]: {
        code: pairing.code,
        jobId: job.jobId,
        storeId: job.storeId,
        itemCount: items.length,
      },
    });
    try {
      await startFill(job.storeId, items);
      await relayRemoteProgress({
        status: "running",
        progress: { done: 0, total: items.length, currentItem: items[0]?.name || null },
      });
    } catch (error) {
      await relayRemoteProgress({
        status: "error",
        error: error?.message || "פתיחת הרשת במחשב נכשלה",
        progress: { done: 0, total: items.length, currentItem: null },
      });
    }
  } catch {
    /* network errors are retried on the next poll */
  } finally {
    remotePollInFlight = false;
  }
}

function stopRemoteTimer() {
  if (remotePollTimer != null) {
    clearInterval(remotePollTimer);
    remotePollTimer = null;
  }
}

async function syncRemotePolling() {
  const pairing = await readRemotePairing();
  const enabled = Boolean(pairing && pairing.enabled !== false);
  if (!enabled) {
    stopRemoteTimer();
    await chrome.alarms.clear(REMOTE_ALARM);
    return;
  }
  await chrome.alarms.create(REMOTE_ALARM, { periodInMinutes: 0.5 });
  if (remotePollTimer == null) {
    remotePollTimer = setInterval(() => {
      pollRemoteFill().catch(() => {});
    }, REMOTE_POLL_MS);
  }
  await pollRemoteFill();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm?.name === REMOTE_ALARM) {
    syncRemotePolling().catch(() => {});
  }
});

chrome.runtime.onInstalled.addListener(() => {
  syncRemotePolling().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  syncRemotePolling().catch(() => {});
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[REMOTE_STORAGE_KEY]) {
    syncRemotePolling().catch(() => {});
  }
});

syncRemotePolling().catch(() => {});
