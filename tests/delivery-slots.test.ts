import { afterEach, describe, expect, it } from "vitest";
import { matchHatziHinamCity, pickBestNamedMatch } from "../src/lib/delivery-slots/address";
import { clearDeliveryCache } from "../src/lib/delivery-slots/cache";
import { pointInGeoJsonPolygon, pointInLatLonPolygons } from "../src/lib/delivery-slots/geo";
import { looksBlocked } from "../src/lib/delivery-slots/http";
import { lookupDeliverySlots } from "../src/lib/delivery-slots/lookup";
import { parseRamiLevySlots } from "../src/lib/delivery-slots/rami-levy";
import { parseSelfPointSlots } from "../src/lib/delivery-slots/self-point";
import { parseShufersalSlots } from "../src/lib/delivery-slots/shufersal";
import { groupSlotsByDay, sortSlots, translateWoltEta, upcomingSlots } from "../src/lib/delivery-slots/slots";
import { parseIsraelLocalStamp } from "../src/lib/delivery-slots/time";
import { deliveryPillLabel } from "../src/lib/delivery-slots/ui";
import { parseVictorySlots } from "../src/lib/delivery-slots/victory";
import { woltVenueCoversPoint } from "../src/lib/delivery-slots/wolt";
import {
  notCoveredResult,
  unavailableResult,
  type StoreDeliveryResult,
} from "../src/lib/delivery-slots/types";

afterEach(() => {
  clearDeliveryCache();
});

describe("delivery slot geometry", () => {
  const tlvSquare = [
    [32.07, 34.76],
    [32.07, 34.79],
    [32.1, 34.79],
    [32.1, 34.76],
  ];

  it("matches Self Point [lat, lon] polygons and rejects points outside", () => {
    expect(pointInLatLonPolygons(32.079, 34.774, [tlvSquare])).toBe(true);
    expect(pointInLatLonPolygons(31.25, 34.79, [tlvSquare])).toBe(false);
  });

  it("matches Wolt GeoJSON [lon, lat] rings", () => {
    const geojson = [
      [
        [34.76, 32.07],
        [34.79, 32.07],
        [34.79, 32.1],
        [34.76, 32.1],
        [34.76, 32.07],
      ],
    ];
    expect(pointInGeoJsonPolygon(32.079, 34.774, geojson)).toBe(true);
    expect(pointInGeoJsonPolygon(32.2, 34.9, geojson)).toBe(false);
    expect(
      woltVenueCoversPoint(
        { venue_raw: { delivery_specs: { geo_range: { type: "Polygon", coordinates: geojson } } } },
        32.079,
        34.774,
      ),
    ).toBe(true);
  });
});

describe("slot normalization and sorting", () => {
  const now = new Date("2026-12-21T08:00:00+02:00");

  it("parses Victory, Rami Levy, Shufersal, and Self Point slots into sorted windows", () => {
    const victory = parseVictorySlots(
      {
        data: {
          "2026-12-22": [{ date: "2026-12-22", hours: "10:00-12:00", fee: 35.9 }],
          "2026-12-21": [{ date: "2026-12-21", hours: "16:00-18:00", fee: 35.9 }],
        },
      },
      now,
    );
    expect(victory.empty).toBe(false);
    expect(sortSlots(victory.slots).map((slot) => slot.label)).toEqual([
      "היום 16:00–18:00",
      "מחר 10:00–12:00",
    ]);

    const rami = parseRamiLevySlots(
      {
        data: {
          "2026-12-21": [
            { active: true, date: "2026-12-21", fromHour: "18:00", toHour: "20:00", deliveryCost: 35.9 },
            { active: false, date: "2026-12-21", fromHour: "12:00", toHour: "14:00", deliveryCost: 35.9 },
          ],
        },
      },
      now,
    );
    expect(rami).toHaveLength(1);
    expect(rami[0]?.label).toBe("היום 18:00–20:00");

    const shufersal = parseShufersalSlots(
      {
        "2026-12-21": [
          {
            fromHour: Date.parse("2026-12-21T16:00:00+02:00"),
            toHour: Date.parse("2026-12-21T18:00:00+02:00"),
            selectable: true,
            price: { value: 29.9 },
          },
        ],
      },
      now,
    );
    expect(shufersal[0]?.label).toBe("היום 16:00–18:00");

    const selfPoint = parseSelfPointSlots(
      {
        timesObject: {
          times: {
            localDelivery: {
              "1": [
                {
                  date: "2026-12-21T00:00:00.000Z",
                  times: [
                    {
                      newFrom: "2026-12-21T10:00:00.000Z",
                      newTo: "2026-12-21T12:00:00.000Z",
                      isFull: false,
                    },
                    {
                      newFrom: "2026-12-21T12:00:00.000Z",
                      newTo: "2026-12-21T14:00:00.000Z",
                      isFull: true,
                    },
                  ],
                },
              ],
            },
          },
        },
      },
      now,
    );
    expect(selfPoint).toHaveLength(1);
    expect(selfPoint[0]?.label).toBe("היום 10:00–12:00");
    expect(parseIsraelLocalStamp("2026-12-21T10:00:00.000Z")?.toISOString()).toBe(
      "2026-12-21T08:00:00.000Z",
    );
  });

  it("keeps only upcoming slots and translates Wolt ETA labels", () => {
    const slots = upcomingSlots(
      [
        {
          start: "2026-12-20T08:00:00.000Z",
          end: "2026-12-20T10:00:00.000Z",
          label: "אתמול",
          fee: null,
        },
        {
          start: "2026-12-21T14:00:00.000Z",
          end: "2026-12-21T16:00:00.000Z",
          label: "היום 16:00–18:00",
          fee: 35.9,
        },
      ],
      now,
    );
    expect(slots).toHaveLength(1);
    expect(translateWoltEta("25-35 min")).toBe("25–35 דק׳");
    expect(
      groupSlotsByDay(
        [
          {
            start: "2026-12-23T08:00:00.000Z",
            end: "2026-12-23T10:00:00.000Z",
            label: "יום ד׳ 10:00–12:00",
            fee: null,
          },
        ],
        now,
      )[0]?.day,
    ).toBe("יום ד׳");
  });

  it("treats empty Victory data as no coverage", () => {
    expect(parseVictorySlots({ status: "success", data: {} }).empty).toBe(true);
  });
});

describe("Hatzi Hinam city matching", () => {
  const cities = [{ name: "תל אביב-יפו" }, { name: "ראשון לציון" }, { name: "רעננה" }];

  it("matches hyphen and spacing variants of covered cities", () => {
    expect(matchHatziHinamCity("תל אביב-יפו", cities)?.name).toBe("תל אביב-יפו");
    expect(matchHatziHinamCity("תל אביב יפו", cities)?.name).toBe("תל אביב-יפו");
    expect(matchHatziHinamCity("באר שבע", cities)).toBeNull();
  });

  it("prefers the exact street name over a longer nearby match", () => {
    const streets = [{ name: "דיזנגוף סנטר" }, { name: "דיזנגוף" }, { name: "כיכר דיזנגוף" }];
    expect(pickBestNamedMatch(streets, "דיזנגוף", (row) => row.name)?.name).toBe("דיזנגוף");
  });
});

describe("timeout and 403 fallback", () => {
  it("detects Cloudflare and maintenance blocks", () => {
    expect(looksBlocked(403, "Attention Required! | Cloudflare")).toBe(true);
    expect(looksBlocked(200, "<img src='Maintenance1.jpg'>")).toBe(true);
    expect(looksBlocked(200, '{"status":"success"}')).toBe(false);
  });

  it("returns unavailable for a timed-out chain without blocking the others", async () => {
    const ok = (storeId: StoreDeliveryResult["storeId"]): StoreDeliveryResult => ({
      storeId,
      status: "ok",
      covered: true,
      slots: [],
      nextSlot: null,
      etaLabel: "משלוח קרוב: היום 16:00–18:00",
      earliestAt: "2026-12-21T14:00:00.000Z",
      note: null,
      fee: 35.9,
    });
    const result = await lookupDeliverySlots(
      { city: "תל אביב-יפו", street: "דיזנגוף", houseNumber: "100", lat: 32.079, lon: 34.774 },
      {
        timeoutMs: 40,
        lookups: {
          shufersal: async () => {
            await new Promise((resolve) => setTimeout(resolve, 120));
            return ok("shufersal");
          },
          "rami-levy": async () => unavailableResult("rami-levy"),
          victory: async () => ok("victory"),
          carrefour: async () => unavailableResult("carrefour"),
          "mahsanei-hashuk": async () => notCoveredResult("mahsanei-hashuk"),
          wolt: async () => ok("wolt"),
          "hatzi-hinam": async () => ({
            storeId: "hatzi-hinam",
            status: "login_required",
            covered: true,
            slots: [],
            nextSlot: null,
            etaLabel: null,
            earliestAt: null,
            note: "מגיע לכתובת · זמני משלוח מוצגים באתר חצי חינם לאחר התחברות",
            fee: null,
          }),
        },
      },
    );
    expect(result.stores.shufersal.status).toBe("unavailable");
    expect(result.stores.victory.status).toBe("ok");
    expect(result.stores["mahsanei-hashuk"].status).toBe("not_covered");
    expect(result.stores["rami-levy"].note).toBe("לא ניתן לבדוק כרגע");
    expect(deliveryPillLabel(result.stores["hatzi-hinam"])).toBe("מגיע לכתובת · שעות באתר הרשת");
    expect(deliveryPillLabel(result.stores["mahsanei-hashuk"])).toBe("לא מגיע לכתובת זו");
  });
});
