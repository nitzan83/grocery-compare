import {
  getDeliveryCache,
  setDeliveryCache,
  WOLT_VENUES_TTL_MS,
} from "./cache";
import { pointInGeoJsonPolygon } from "./geo";
import { fetchJsonChecked, fetchTextChecked } from "./http";
import { formatWoltClosedLabel, translateWoltEta } from "./slots";
import {
  notCoveredResult,
  unavailableResult,
  type ResolvedDeliveryAddress,
  type StoreDeliveryResult,
} from "./types";

export const WOLT_MARKET_SLUGS = [
  "wolt-market-ashdod",
  "wolt-market-ashkelon",
  "wolt-market-beer-sheva",
  "wolt-market-ben-yehuda",
  "wolt-market-bialik",
  "wolt-market-cinema-city-jlm",
  "wolt-market-florentine",
  "wolt-market-hadera",
  "wolt-market-hadera-tso",
  "wolt-market-haifa-kiryat-eliezer",
  "wolt-market-harova",
  "wolt-market-herzliya",
  "wolt-market-jerusalem-talpiot",
  "wolt-market-kfar-saba",
  "wolt-market-kiryat-ono",
  "wolt-market-kiryon",
  "wolt-market-lev-haaretz",
  "wolt-market-lev-haaretz-tso",
  "wolt-market-modiin",
  "wolt-market-modiin-tso",
  "wolt-market-neot-shamir",
  "wolt-market-ness-ziona",
  "wolt-market-netanya",
  "wolt-market-netanya-poleg",
  "wolt-market-or-yehuda",
  "wolt-market-petah-tikva",
  "wolt-market-raanana",
  "wolt-market-ramat-hasharon",
  "wolt-market-rehovot",
  "wolt-market-rishon-lezion",
  "wolt-market-top-dan",
  "wolt-market-wolfson",
  "wolt-market-yad-eliyahu",
] as const;

type WoltDynamic = {
  venue?: {
    delivery_open_status?: {
      is_open?: boolean;
      next_open?: string;
    };
    delivery_configs?: Array<{
      method?: string;
      estimate?: { label?: string; min?: number };
    }>;
  };
  venue_raw?: {
    delivery_specs?: {
      geo_range?: { type?: string; coordinates?: unknown };
    };
  };
};

export function woltVenueCoversPoint(payload: WoltDynamic, lat: number, lon: number): boolean {
  const geo = payload.venue_raw?.delivery_specs?.geo_range;
  if (!geo?.coordinates) return false;
  return pointInGeoJsonPolygon(lat, lon, geo.coordinates);
}

export function parseWoltMarketSlugs(xml: string): string[] {
  return [...new Set([...xml.matchAll(/\/venue\/([^/<?"]+)/g)].map((match) => match[1]))].filter((slug) =>
    slug.includes("wolt-market"),
  );
}

async function refreshVenueSlugs(timeoutMs: number): Promise<void> {
  try {
    const [isr1, isr2] = await Promise.all([
      fetchTextChecked("https://wolt.com/sitemap/venues/isr-1.xml", {
        timeoutMs,
        headers: { Accept: "application/xml,text/xml,*/*" },
      }),
      fetchTextChecked("https://wolt.com/sitemap/venues/isr-2.xml", {
        timeoutMs,
        headers: { Accept: "application/xml,text/xml,*/*" },
      }),
    ]);
    const slugs = [...new Set([...parseWoltMarketSlugs(isr1.text), ...parseWoltMarketSlugs(isr2.text)])];
    if (slugs.length > 0) setDeliveryCache("wolt-slugs", slugs, WOLT_VENUES_TTL_MS);
  } catch {
    /* keep the bundled list */
  }
}

async function loadVenueSlugs(timeoutMs: number): Promise<string[]> {
  const cached = getDeliveryCache<string[]>("wolt-slugs");
  if (cached?.length) return cached;
  const bundled = [...WOLT_MARKET_SLUGS];
  setDeliveryCache("wolt-slugs", bundled, WOLT_VENUES_TTL_MS);
  void refreshVenueSlugs(timeoutMs);
  return bundled;
}

type Candidate = {
  slug: string;
  open: boolean;
  etaMin: number;
  etaLabel: string | null;
  closedLabel: string | null;
  nextOpen: string | null;
};

export async function lookupWolt(
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
  now = new Date(),
): Promise<StoreDeliveryResult> {
  if (address.lat == null || address.lon == null) return unavailableResult("wolt");
  try {
    const slugs = await loadVenueSlugs(Math.min(timeoutMs, 4000));
    const settled = await Promise.allSettled(
      slugs.map((slug) =>
        fetchJsonChecked<WoltDynamic>(
          `https://consumer-api.wolt.com/order-xp/web/v1/venue/slug/${encodeURIComponent(slug)}/dynamic/?selected_delivery_method=homedelivery&lat=${address.lat}&lon=${address.lon}`,
          { timeoutMs, headers: { Accept: "application/json" } },
        ).then((payload) => ({ slug, payload })),
      ),
    );

    const candidates: Candidate[] = [];
    let sawPayload = false;
    for (const result of settled) {
      if (result.status !== "fulfilled") continue;
      sawPayload = true;
      const { slug, payload } = result.value;
      if (!woltVenueCoversPoint(payload, address.lat, address.lon)) continue;
      const home = payload.venue?.delivery_configs?.find((row) => row.method === "homedelivery");
      const open = payload.venue?.delivery_open_status?.is_open !== false;
      const nextOpen = payload.venue?.delivery_open_status?.next_open ?? null;
      candidates.push({
        slug,
        open,
        etaMin: typeof home?.estimate?.min === "number" ? home.estimate.min : 999,
        etaLabel: translateWoltEta(home?.estimate?.label ?? null),
        closedLabel: open ? null : formatWoltClosedLabel(nextOpen),
        nextOpen,
      });
    }

    if (candidates.length === 0) {
      return sawPayload ? notCoveredResult("wolt") : unavailableResult("wolt");
    }

    candidates.sort((a, b) => {
      if (a.open !== b.open) return a.open ? -1 : 1;
      if (a.open) return a.etaMin - b.etaMin;
      return Date.parse(a.nextOpen ?? "") - Date.parse(b.nextOpen ?? "");
    });
    const best = candidates[0];
    const eta = best.etaLabel ? `כ-${best.etaLabel}` : null;
    const pill = best.open
      ? eta
      : [best.closedLabel, eta].filter(Boolean).join(" · ");
    const earliestAt = best.open
      ? new Date(now.getTime() + best.etaMin * 60 * 1000).toISOString()
      : best.nextOpen;
    return {
      storeId: "wolt",
      status: "ok",
      covered: true,
      slots: [],
      nextSlot: null,
      etaLabel: pill,
      earliestAt,
      note: best.open ? null : best.closedLabel,
      fee: null,
    };
  } catch {
    return unavailableResult("wolt");
  }
}
