# Porchside

A residential real estate CRM built for two ways of growing a business:

1. **Your sphere of influence.** Keep 201+ people who know, like and trust you on a steady touch rhythm, and your sphere alone can produce about $100K in GCI a year (201 people × 6.6% transacting or referring × $300K × 2.5%). Every assumption can be changed.
2. **Listings from expired listing outreach.** Call the day a listing expires, follow a 14-day plan, and win the listing. A listing-based business holds up when the market slows.

Home inspections are tracked in the same pipeline, since they carry the income between closings.

## What's inside

| Tab | What it does |
|---|---|
| **Today** | Fresh expireds to call first, touch-plan steps due, sphere touches due (1st tier first), birthdays this week, stalled deals. The porch light shows how much of your sphere you've touched on time. |
| **Your sphere** | Progress toward 201 people, projected GCI, on-time touch rate by tier (1st every 30 days, 2nd every 60, 3rd+ every 90), and a sortable list with bulk tiering and plans. |
| **Expireds** | MLS expireds scored by freshness, phone, days on market and price, with status from New to Listed, a 30-day call funnel and an annual expired plan. |
| **Pipeline** | Drag-and-drop boards for listings, buyers and inspections. |
| **Map & routes** | Expireds and sphere on a map. Build door-knock and pop-by routes, put them in shortest order, open them in Google Maps, and log the whole route at once. |
| **Touch plans** | Drag-and-drop touch sequences (call, text, email, mailer, pop-by, door knock) with scripts and merge fields. Includes a 14-day expired blitz and repeating plans for each tier. |
| **Goals** | Annual GCI goal split across sphere, expireds and inspections, the gap and what closes it, and the last 8 weeks of activity. |
| **Settings & import** | CSV import with column matching for an SOI spreadsheet or an MLS / REDX / Vulcan7 export, CSV export, backups. |

## Your data stays on your device

Porchside opens with **invented sample data**. Every name, address and phone number in this repo is made up.

Your real contacts are never put in this repository. When you import your SOI sheet or an expired list, it's saved in your browser's local storage on that device only. Use **Settings → Download backup** to keep a copy or move it to another computer.

The page loads fonts from Google Fonts and the map from cdnjs and OpenStreetMap. "Place addresses on the map" sends addresses (not names or phone numbers) to OpenStreetMap's free lookup service.

## Run it

Open `index.html` in a browser, or host it with GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).

## Editing the code

The repo ships one self-contained `index.html`. The readable sources are in `src/`, and `python3 build.py` rebuilds `index.html` from them.
