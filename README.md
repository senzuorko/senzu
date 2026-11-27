# GTA VI gift page

This Node.js/Express app serves the public storefront and provides Xbox and
PlayStation profile lookups through `/api/lookup`.

## Run on Replit

The **Start application** workflow runs `PORT=5000 npm start`. Optional lookup
credentials are `XBL_API_KEY` and `PSN_NPSSO`; store them as server secrets.
Without them, the storefront still works and profile lookups return a setup
error. Neither credential is sent to the browser.

## Run locally

1. Install Node.js dependencies with `npm install`.
2. Optionally set `XBL_API_KEY` and `PSN_NPSSO` in a private `.env` file for
   live profile lookups.
3. Start with `npm start`, then open `http://localhost:3000`.

Run the automated checks with `npm test`.

## Profile lookup response

`GET /api/lookup?platform=xbox|psn&id=<handle>`

```json
{ "found": true, "id": "DisplayName", "online": true, "playing": "GTA VI", "avatar": "https://…" }
```

`online`: `true` = Online, `false` = Offline, `null` = show network name only.
`found: false` means no matching profile was found.

## Notes

- Search fires as the user types (debounced ~1s). Free API tiers are
  rate-limited (OpenXBL ≈ 150 requests/hour), so add a small cache or search on
  Enter if you hit limits.
- The NPSSO token expires; `getPsnAuth()` refreshes tokens automatically, but
  you'll need a fresh NPSSO every ~60 days.
- Keep `.env` private — never commit lookup credentials.
- Browser-delivered HTML, CSS, and JavaScript can be inspected in DevTools.
  Provider credentials and server source stay server-side.
