# Grocery Compare

השוואת סל קניות — Hebrew-first Israeli grocery price comparison for online delivery and nearby physical branches.

Online prices come from official Price Transparency Law feeds. In-store branch prices come from CHP and stay separate from delivery totals. See `SPEC.md`, `PLAN.md`, and `AGENTS.md`.

```bash
npm install
npm run sync:prices
# Optional: ingest official dumps named <storeId>-<branchId>-pricefull.xml.gz
npm run sync:prices -- --local-feeds uploads/
npm run dev
```
