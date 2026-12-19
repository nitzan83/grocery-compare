# Grocery Compare v1

Hebrew-first (`lang="he"`, `dir="rtl"`) comparison of Israeli **online grocery delivery** baskets.

## In scope
- Official Price Transparency Law feeds (`Stores`, `PriceFull`, `PromoFull`) for the major online chains.
- Compact JSON catalog in `data/` for instant Vercel serving. No external DB.
- Strict barcode matching, Hebrew unit normalization, active non-club promos.
- True totals: matched items after promos + delivery fee. Full coverage ranked above partial coverage.
- Public UI: search, sample basket, shareable basket, ranked store cards.

## Out of scope
- In-store / CHP retail (v2), accounts, payments, ads, checkout.

## Honesty
Never invent prices. Failed, locked, or geo-blocked feeds are recorded in `data/sync-status.json`. Delivery fees marked `verified` only when confirmed on the chain’s own site.
