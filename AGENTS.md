# AGENTS.md

## Commands
- Dev: `npm run dev`
- Test: `npm test`
- Lint: `npm run lint`
- Typecheck: `npm run typecheck`
- Build: `npm run build`
- Build Chrome extension zip: `npm run build:extension`
- Sync live feeds: `npm run sync:prices`
- Sync with local PriceFull/PromoFull dumps: `npm run sync:prices -- --local-feeds uploads/`
- Sync pharma feeds: `npm run sync:pharma`

## Conventions
- Hebrew-first UI, `lang="he"` and `dir="rtl"`.
- Match products across stores only by normalized barcode. Never fuzzy-merge chains.
- Do not merge PLUs shorter than 7 digits across stores.
- Apply only active, non-club, non-coupon promos. Flag club deals separately.
- Rank full-coverage stores above partial coverage. Show `X/Y מוצרים נמצאו`.
- Keep online delivery totals and CHP in-store branch totals strictly separate. Never add delivery fees to CHP totals.
- Conventional commits. Keep PRs focused.

## Secrets
- Secrets only in environment variables. Never commit `.env` values, tokens, or passwords.
- Cerberus usernames in `src/lib/stores.ts` are public Price Transparency logins, not secrets.

## Definition of done
- `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` pass.
- Live sync writes real prices or an honest error in `data/sync-status.json`.
- No fabricated prices or mock catalogs.
