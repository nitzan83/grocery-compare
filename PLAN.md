# Plan

1. Scaffold Next.js + TypeScript + Tailwind + Heebo.
2. Implement feed adapters: Shufersal, Cerberus, Laib, Carrefour, Wolt, Hatzi Hinam.
3. Parse XML (UTF-8/UTF-16, gzip/zip), normalize barcodes, write compact `data/*.gz`.
4. Matching, units, promo engine, basket ranking with coverage tiers.
5. Hebrew RTL UI + `/api/search`, `/api/compare`, `/api/status`.
6. Run live `npm run sync:prices`, tests, typecheck, lint, build, browser verification.
7. Daily GitHub Action commits refreshed `data/`.
8. v2: CHP in-store tab, TLS 1.2 client, HTML parser, branch ranking, shareable address params.
