# Grocery Compare v2

Hebrew-first (`lang="he"`, `dir="rtl"`) comparison of Israeli grocery baskets in two strictly separated modes.

## Online delivery
- Official Price Transparency Law feeds (`Stores`, `PriceFull`, `PromoFull`) for the major online chains.
- Compact JSON catalog in `data/` for instant Vercel serving. No external DB.
- Strict barcode matching, Hebrew unit normalization, active non-club promos.
- True totals: matched items after promos + delivery fee. Full coverage ranked above partial coverage.
- Public UI: search, sample basket, shareable basket, ranked store cards.

## In-store retail (CHP)
- Same basket compared across nearby physical branches using [CHP](https://chp.co.il/).
- Address autocomplete and `city_id`/`street_id` come from CHP; IDs are never invented.
- In-store totals are shelf prices only: `מחיר בסניף · ללא דמי משלוח`. Delivery fees never enter this ranking.
- Online delivery rankings never include CHP branch prices.
- If CHP is unreachable, rate-limited, or missing a barcode, the UI says so and does not fabricate prices.

## Honesty
Never invent prices. Failed, locked, or geo-blocked feeds are recorded in `data/sync-status.json`. Delivery fees marked `verified` only when confirmed on the chain’s own site.
