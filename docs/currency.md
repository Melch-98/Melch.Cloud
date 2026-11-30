# Reporting currency

## Model

- Campaigns show Meta and Google in one reporting currency.
- Resolution: explicit override, then the Meta ad account currency, then the Google customer currency, then USD.
- The shared helper still accepts a shop-settlement override. No current page passes one, and the app does not read `shopify_stores` or `daily_pnl` for currency.
- Do **not** invent brand currencies. USD is only the last resort when neither ad account reports a currency.
- UI labels and FX conversion must work for CAD, USD, GBP, EUR, and the other codes the formatter knows.

## Shared helpers

- `src/lib/currency.ts` — `getFxRates`, `toReportingCurrency` / `toBase`, `resolveReportingCurrency`, `currencyFromShopInfo`, `normalizeCurrencyCode`
- `src/lib/format.ts` — `makeFmt(code)` for display (`symbol`, `currencyFull`, compact helpers)
- `src/lib/pipeboard-google.ts` — `fetchGoogleAdsCurrency` (GAQL `customer.currency_code`) for Google FX
- FX: `https://open.er-api.com/v6/latest/USD` (USD pivot), 1h cache, static fallback (CAD 1.38, …)

## Where it shows up

| Surface | Status |
|---------|--------|
| Campaigns | Meta and Google native amounts convert in `/api/campaign-metrics`. The UI uses the reporting symbol. |
| Dashboard ticker | Meta and Google today spend convert to USD. |
| Daily P&L, Geo Performance, landing-page orders | Removed. Old URLs redirect to `/dashboard`. |

## Left in the database

`daily_pnl.currency` and store currency on `shopify_stores.shop_info` are not read by the app. Do not drop those columns until the stored commerce data is revisited. Historical sync migrations remain in `supabase/` as a record of how those rows were tagged.
