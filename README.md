# Grocery Compare

השוואת סל קניות אונליין — Hebrew-first Israeli online grocery delivery price comparison.

Prices come from official Price Transparency Law feeds. See `SPEC.md`, `PLAN.md`, and `AGENTS.md`.

```bash
npm install
npm run sync:prices
# Optional: ingest official dumps named <storeId>-<branchId>-pricefull.xml.gz
npm run sync:prices -- --local-feeds uploads/
npm run dev
```
