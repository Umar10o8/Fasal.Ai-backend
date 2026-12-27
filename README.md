# Fasal AI Backend

API server for the Fasal AI agricultural advisory app.

## Stack

Express 5, PostgreSQL (Neon), Prisma, Better Auth, Resend for email. Fertilizer
recommendations come from the Python service in `fasal-ai-ml`.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Copy the env file and fill it in:

```bash
cp .env.example .env
```

3. Apply migrations and generate the Prisma client:

```bash
npx prisma migrate deploy
npm run build
```

4. Start the API on `http://localhost:5000`:

```bash
npm run dev
```

5. Run the tests (no database needed):

```bash
npm test
```

## Environment variables

| Name | Needed | What it is |
|------|--------|------------|
| `DATABASE_URL` | yes | Pooled Postgres URL the app uses |
| `DIRECT_URL` | yes | Direct Postgres URL, used by `prisma migrate` |
| `BETTER_AUTH_SECRET` | yes | Long random string that signs sessions |
| `BETTER_AUTH_URL` | yes | Public URL of the site the browser calls (`http://localhost:5173` in dev, the frontend URL in production, because the frontend proxies `/api`) |
| `FRONTEND_URL` | production | Comma-separated frontend origins allowed to call the API. Localhost is always allowed. Other sites, Vercel preview URLs included, are refused unless listed |
| `RESEND_API_KEY` | for email | Without it no email is sent; outside production the code or link is returned or logged instead |
| `RESEND_FROM_EMAIL` | for email | Must be on a domain verified in Resend. `onboarding@resend.dev` only delivers to the Resend account owner |
| `ADMIN_EMAILS` | for the admin page | Comma-separated addresses allowed into `/api/admin/*`. The address must also be verified |
| GET | `/api/profit/rates` | Reference market rates (rupees per maund) kept by an admin |
| POST | `/api/profit` | Harvest profit: body `{ crop, yieldAmount, yieldUnit, areaAcres?, costs{}, transport{ mode: none/fuel/fare, ... }, marketRate, farmGateRate?, marginPercent?, fieldId? }`. Answers the costs, break-even and suggested price per maund, profit at the market and at the farm gate, and saves it. The sums are in `src/lib/profit.js` |
| GET | `/api/profit/history` | The user's last 20 estimates |
| PUT | `/api/admin/market-rates` | Admin only: `{ crop, pricePerMaund }` sets a reference rate; an empty price removes it |
| `CRON_SECRET` | for alert emails | Long random string for the scheduled job at `/api/cron/weather-alerts`. Unset, that route answers 503. On Vercel, setting it makes Vercel Cron send it by itself |
| `REQUIRE_EMAIL_VERIFICATION` | no | `true` makes every API route answer 403 `EMAIL_NOT_VERIFIED` until the user enters their emailed code. Turn it on only when email delivery works, and set `VITE_REQUIRE_EMAIL_VERIFICATION=true` on the frontend with it |
| `FERTILIZER_ML_SERVICE_URL` | for fertilizer | Base URL of the Python model service |
| `DISEASE_FERT_API_URL` | for hosted models | Base URL of the hosted disease and fertilizer API (a Hugging Face Space). Used in place of the two ML service URLs when `AI_API_KEY` is also set |
| `PEST_API_URL` | for hosted models | Base URL of the hosted pest API. Same rule |
| `AI_API_KEY` | for hosted models | Secret sent to the hosted APIs as `X-API-KEY`. Server only: never put it in the web or mobile app |
| `LEAF_MIN_PLANT_FRACTION`, `LEAF_MIN_TEXTURE` | no | Limits of the "may not be a rice leaf" check on disease photos (defaults 0.2 and 3). The check is two picture measurements, not a model: it flags documents, screenshots and blank frames, not other plants. The disease answer carries `likely_leaf`; a flagged photo still gets its result |
| `VISION_ML_SERVICE_URL` | no | Base URL of the model service that holds the disease and pest models. Defaults to `FERTILIZER_ML_SERVICE_URL` |

## Deploying

Run `npx prisma migrate deploy` against the production database before deploying
code that changes `prisma/schema.prisma`. The build (`npm run build`) only
generates the client; it does not migrate.

## Endpoints

All routes except the health checks and `/api/auth/*`, `/api/otp/*` need the
Better Auth session cookie, so frontend requests must send credentials.
The Android app (page origin `https://localhost`) cannot keep that cookie: it reads
the `set-auth-token` header of the sign-in answer and sends it back as
`Authorization: Bearer <token>`, which is accepted wherever the cookie is.
Answers are `{ success, data }` or `{ success: false, message }`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/`, `/api` | Health checks |
| ALL | `/api/auth/*` | Better Auth: `sign-up/email`, `sign-in/email`, `sign-out`, `get-session`, `request-password-reset`, `reset-password` |
| POST | `/api/otp/send` | Email a 6-digit verification code to an unverified account. One per 60 seconds; valid 10 minutes |
| POST | `/api/otp/verify` | Check the code and mark the email verified. Five wrong codes void it |
| GET | `/api/profile` | Name, contact details and farm defaults |
| PATCH | `/api/profile` | Update any of `firstName`, `lastName`, `phone`, `district`, `farmLocation`, `areaUnit`, `weatherAlerts`, `emailAlerts`, `language` (`en`, `ur` or `sd`; the app sends it when the language is changed) |
| GET | `/api/fields` | The user's fields, newest first |
| POST | `/api/fields` | Create a field |
| PATCH | `/api/fields/:id` | Update a field |
| DELETE | `/api/fields/:id` | Delete a field |
| POST | `/api/fertilizer` | Recommendation from the ML service for the 19 model inputs; saved to history |
| GET | `/api/fertilizer/history?limit=20` | Saved recommendations, newest first |
| POST | `/api/disease/detect` | Rice leaf photo (multipart field `image`; JPEG, PNG or WebP; up to 4 MB) to the disease model: most likely disease, confidence and top three; saved to history |
| GET | `/api/disease/history?limit=8` | Saved leaf scans, newest first |
| POST | `/api/pests/detect` | Photo (same form) to the pest model: every insect found with its box, and a count per pest; saved to history |
| GET | `/api/pests/history?limit=8` | Saved pest scans, newest first |
| GET | `/api/weather?city=Lahore` | Current weather, 7-day forecast, spray advice and alerts (Open-Meteo) |
| GET, POST | `/api/cron/weather-alerts` | Scheduled job, not for the frontend. Needs `Authorization: Bearer <CRON_SECRET>`. Emails new heat, frost, rain and wind warnings for the saved district to users with `emailAlerts` on and a verified address, written in the user's `language`; the same warning is not sent twice and nobody gets more than one email in 20 hours. `vercel.json` runs it daily at 01:00 UTC (06:00 in Pakistan) |
| GET | `/api/advice` | Corrections to the built-in disease and pest advice, for the app to show in place of its own text |
| GET | `/api/admin/summary` | Admins only. Usage counts across all users (no names or addresses) |
| PUT | `/api/admin/advice` | Admins only. Save one correction: `{ kind: disease or pest, key, lang: en, ur or sd, field, text }`. Empty `text` removes it |
| GET | `/api/analytics/summary` | Totals and charts from the fertilizer history, plus leaf and pest scan counts (`scans`, and `diseaseScans` / `pestScans` per week) |
| GET | `/api/fields/:id/history` | What was run for one saved field: recommendations, leaf scans and pest scans. Send `fieldId` with `POST /api/fertilizer` (JSON) or the two `detect` endpoints (multipart text field) to link a result to a field |

### Field body

`name`, `crop` and a numeric `area` are required. `areaUnit` is `acre` or
`hectare`; `location`, `season`, `plantingDate` (`YYYY-MM-DD`) and `notes` are optional.

```json
{
  "name": "North plot",
  "crop": "Wheat",
  "area": 2.5,
  "areaUnit": "acre",
  "location": "Multan",
  "season": "Rabi",
  "plantingDate": "2026-11-01",
  "notes": "Near the canal"
}
```

### Sign-up body (`POST /api/auth/sign-up/email`)

```json
{
  "name": "Ali Khan",
  "firstName": "Ali",
  "lastName": "Khan",
  "email": "ali@example.com",
  "password": "at-least-8-characters"
}
```
