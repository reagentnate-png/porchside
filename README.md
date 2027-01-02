# Porchside

A residential real estate CRM built for two ways of growing a business:

1. **Your sphere of influence.** Keep 201+ people who know, like and trust you on a steady touch rhythm, and your sphere alone can produce about $100K in GCI a year (201 people × 6.6% transacting or referring × $300K × 2.5%). Every assumption can be changed.
2. **Listings from expired listing outreach.** Call the day a listing expires, follow a 14-day plan, and win the listing. A listing-based business holds up when the market slows.

Home inspections are tracked in the same pipeline, since they carry the income between closings.

## Contacts

- **Several phone numbers.** Each contact and each expired-listing owner keeps a main phone and any number of other phones, each on its own line with Call and Text. Numbers pasted or imported together ("313-555-1212 / 734-555-9876") are split into separate numbers, and older records are split the first time the app opens.
- **Merging.** Merge with… on a card, Merge… next to a likely duplicate in a search, Merge these 2 after selecting two people, or Review possible duplicates on Sphere. You pick which details stay; every phone number moves over, and any detail you don't pick is saved in the notes. Not the same person hides a pair for good. Pipeline cards for the same deal can be merged from the Pipeline search or the deal's edit window.
- **Lead source.** Every person, expired owner and deal has a lead source (Sphere, past client, referral, expired listing, FISBO, website, open house, Facebook, Instagram, Lofty and more, or your own). It shows on cards and deal cards, you can filter Sphere by it, deals inherit it from the person or listing they came from, and Goals shows people, open deals, pending GCI and closed GCI by source.
- **Closing anniversaries.** Past clients' closing dates (or the date they bought) show under Dates this week each year, like birthdays, with a text or note.
- **Life events.** One tap adds a new baby, engagement, wedding, divorce, new job, relocation, retirement, kids moving out and more to any person or expired owner. It shows on their card and in the Sphere "Life events" list, comes up under Dates this week until you touch them (and again a year later), and suggests the right touch.
- **Gone quiet.** On any sphere card or expired listing, mark that they've gone quiet on social media, texts, email or calls. It's logged in their history but doesn't count as reaching them, never changes their tier or status, shows on their card, in the Sphere list ("Gone quiet") and on Today, and suggests the other ways you have to reach them (call, text, coffee, pop-by, handwritten note, email, Facebook or Instagram; door knock or letter for expireds), naming anything missing such as a phone or address. They drop out of Today's calls or social list for the channel they've gone quiet on. Logging a conversation, coffee or referral with them clears it.
- **One call list.** Today opens with everyone worth calling who has a number, in one list: missed calls to try again, new leads, hand-raises, birthdays and anniversaries, then sphere people who are due. One tap logs the call and the next person moves up, 35 a day. After a missed call, a text is ready for you to send yourself, and the person comes back two days later (three tries, then a month off). Wrong numbers come off for good.
- **Calls follow a hand-raise.** Cold numbers (3rd+ tier and expired owners) stay off the call list. When someone answers a letter, messages you, fills out a form or asks in person, log it on their card: they go to the top of the list with the date and how they asked. A hand-raise covers calls for three months. Any Do Not Call results already in `dnc_results` (`server/dnc/schema.sql`) still load.
- **Automatic phone lookups.** Connect your own Tracerfy key under Integrations, set a monthly limit ($20 to start) and turn lookups on in Settings. The private server looks up 1st and 2nd tier people who have an address and no number, now and as you add them. Numbers wait for your tap, then work like any other number for people you know. They aren't checked against the Do Not Call lists. The limit is enforced in the database. Code is in `server/integrations/lookup.mjs`, database setup in `server/lookup/schema.sql`.
- **Sierra Interactive leads.** A team on Sierra connects its Sierra API key under Integrations (optionally only one agent's leads). The private server reads the active leads, and Import leads links each to the person already here (by Sierra id, email, phone or name) or adds them with no tier and source Sierra. Each card shows the Sierra status and agent. Sierra itself is never changed. Code is in `server/integrations/apps.mjs`, test in `test/sierratest.mjs`.
- **Voice call notes.** A helper files your spoken recap in the table `call_notes` and it lands in each person's History as a call, text or meeting. An unsure name waits on Today for a tap. Database setup is in `server/call-notes/schema.sql`.
- **Add all found info at once.** When a helper finds phones, emails or addresses in your own records, review the list and add them with one okay. Anything that needs a look starts unticked, and nothing already on a card is replaced.
- **Several tabs or devices.** With the same account open in more than one tab or device, a save no longer replaces what another one saved. Porchside reads the newer copy first and joins both sides' changes, person by person and field by field. Only where both changed the very same field does the latest save win. An open tab also picks up newer changes when you come back to it. Test: `node test/tabstest.mjs`.
- **Fast Five calls.** New leads (from Lofty or any inbound source) get the same three Fast Five calls Lofty sets (day 0, 2 and 5) as steps on Today in Porchside, so you can call and log them without opening Lofty. Marking a call done here doesn't mark Lofty's own task done.
- **Filed emails.** Label a deal email "File it" in Gmail and a helper saves it to the deal and to the person's History here, with a link back to the email and to any attachments saved in Drive. Filed emails are read only and don't count as touches.
- **Event pages.** Any event in Sphere can publish a free public RSVP page at porchsidecrm.com/events/?e=… with time, place and details. RSVPs land on the event's guest list (new people are added to your sphere with the source Event RSVP), with invite and thank-you drafts.
- **Flyer signups.** Each flyer's QR code adds ?src=<keyword>. On the goals page and the booking page, the flyer's PDF (book/plans/) is offered after the form goes through. Buyers can also get it on the booking page with just a name and email; those signups land in `plan_signups` (setup in `server/plans/schema.sql`) and Porchside adds them as buyer hand-raises tagged with the flyer.
- **Address form.** start.reagentnathaniel.com/card (file in `card/`) asks people where to mail their card. Porchside reads the answers on Today. A matching phone or email plus a name that fits fills the blanks on that card; a name alone waits as a suggestion to approve; nobody matching is added with no tier. An address already on file is never replaced without a tap. The page can't read anything back. Database setup is in `server/address-form/schema.sql`, test in `test/addressformtest.cjs`.
- **Buyer consults.** Buyers book themselves at start.reagentnathaniel.com/book (the files are in `book/` here; the agent's own domain shows them, and porchsidecrm.com/book and /goals send visitors there): they pick an open time, answer where, why, when and how they'll pay, and get a prep packet and add-to-calendar buttons. Open times come from the hours you set in the Buyer consults tab, minus busy times copied from your Google Calendar (times only, never titles), times you block and other bookings. Each booking adds or finds the person, raises their hand as a buyer, opens a buyer deal at Consult and shows on Today with a confirmation draft you send. Someone who says they signed with another agent is flagged and not put in the pipeline. Database setup is in `server/booking/schema.sql`.
- **Expired listings get the same tools.** Several phone numbers per owner, a check for listings that are in twice (same MLS number, address or phone) with Merge, a check for owners who are already someone in your sphere (same phone, email or owner name) with Link them, which keeps both records and shows each on the other's card, and the High school tag, which puts the owner on the reunion list. Tiers and the 201 goal don't apply to expireds.

## Porchside and Lofty

Porchside runs beside Lofty. **Lofty runs the higher-pressure sales work**: the automated SOI Insider Year emails, letters and texts, the seller, buyer and investor paths, and lead intake from ads, portals, referral programs and social. **Porchside runs the relationships**: the manual touches from the Sphere 250+ playbook (calls, personal videos and handwritten notes, pop-bys, social engagement, face-to-face) on a rhythm by tier, events, dates, and the hand-raises you notice along the way. A hand-raise is routed to the right Lofty plan and tags (for example Path-Seller, Seller-Planning, Timeline-3-6), waits on Today until you apply it in Lofty, and then Lofty takes the sales follow-up.

| Tier | Playbook | Manual rhythm in Porchside |
|---|---|---|
| 1st (A) | top ~50 relationships | call monthly, video or note monthly, pop-by quarterly, social weekly, face-to-face quarterly |
| 2nd (B) | people you know well | call quarterly, video or note quarterly, pop-by yearly, social every 2 weeks |
| 3rd+ (C) | everyone else | social monthly |

With Lofty's roughly 182 automated touches a year, that puts each relationship at or near 250. All rhythms are editable in Goals.

## What's inside

| Tab | What it does |
|---|---|
| **Today** | Hand-raises to give Lofty, your 30-minute relationship block (calls with this month's Insider talking points, videos and notes, five social posts, pop-bys, coffees), this month's Insider content, birthdays, home anniversaries and referral-fee end dates, plus fresh expireds. The porch light shows how much of your sphere is on rhythm. |
| **Your sphere** | Progress toward 201 first-tier (Tier A) people (2nd and 3rd+ stay on rhythm but don't count toward the goal), a duplicate finder that suggests merges (same phone, email, Facebook or Instagram link, or the same or a close name such as a maiden name; nothing merges until you choose), merge from a search or by selecting two people, a High school list with a reunion download, projected GCI, on-rhythm rate and touches a year by tier, smart lists (homeowners 5+ years, renters, past clients, raised a hand, no touch in 30 days), and quarterly events with RSVPs and attendance. |
| **Expireds** | MLS expireds scored by freshness, phone, days on market and price, with status from New to Listed, a 30-day call funnel and an annual expired plan. |
| **Pipeline** | Drag-and-drop boards for listings, buyers and inspections. |
| **Map & routes** | Expireds and sphere on a map. Build door-knock and pop-by routes, put them in shortest order, open them in Google Maps, and log the whole route at once. |
| **Touch plans** | The 12-month SOI Insider Year library (what Lofty sends each month), plus drag-and-drop sequences you start on someone, like a new-contact welcome or the 14-day expired blitz. |
| **Social** | Your content calendar: every post on a board from idea to posted (scripted, filmed, editing, ready for review, scheduled), a two-week calendar, a posts-a-week goal, and the editor, scheduler and clips links for each post. Buttons open your editor (Descript) and scheduler (Metricool). Porchside never posts or schedules, and holds no API keys. |
| **Growth** | Lender partners: every buyer you hand to a lender with a status (sent, talked, pre-approved, house hunting, under contract, closed, stalled) and a stalled flag after two weeks, plus the deals each lender sends back to you. A review engine that asks every closing for a Google review and nudges once, with your count against a goal. Yearly equity reviews for past clients. A most-likely-to-move score for the sphere. Cost per closing and money kept by lead source. Every message is a draft you send yourself. |
| **Off-market** | Your pocket and off-market listings. Mark anyone (sphere, past clients, expired owners) as a buyer with a price range, areas and property types; investors are included automatically. Each listing matches its buyers and gives you a ready message for each to send yourself, plus a CSV. A reminder covers seller permission and MLS rules. |
| **Accountability** | Scorecards for you and each agent (conversations, appointments, signed, closings, speed to lead) in green and red against goals, ranked. Speed to lead for every new lead in the last 30 days and a list of leads nobody has reached yet. Your team list and lead routing rules (by lead type, source, area and price, or in turn), which assign every new lead. |
| **Goals** | The weekly relationship scorecard (hand-raises, conversations, referrals, touches by type against plan), touches a year by tier against 250, the GCI goal across sphere, expireds and inspections, and every rhythm and assumption. |
| **Settings & import** | Integrations (Lofty, Metricool, Descript: connecting your own Metricool and Descript needs Porchside's private server, coming next), Export for Lofty (with Homeowner/Renter, Path, stage and Timeline tags; SOI and Tier tags are left off so nobody starts the SOI mail plans before they're warmed up), import a Lofty export or SOI spreadsheet, MLS / REDX / Vulcan7 expired imports, backups. |

## Your data stays on your device

Porchside opens with **invented sample data**. Every name, address and phone number in this repo is made up.

Your real contacts are never put in this repository. When you import your SOI sheet or an expired list, it's saved in your browser's local storage on that device only. Use **Settings → Download backup** to keep a copy or move it to another computer.

The page loads fonts from Google Fonts and the map from cdnjs and OpenStreetMap. "Place addresses on the map" sends addresses (not names or phone numbers) to OpenStreetMap's free lookup service.

## Run it

Open `index.html` in a browser, or host it with GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).

## Editing the code

The repo ships one self-contained `index.html`. The readable sources are in `src/`, and `python3 build.py` rebuilds `index.html` from them.

## Mirroring Lofty activity

Porchside can file what your Lofty leads do on the right person in your sphere: saved homes, searches, home-value and showing requests, the calls, texts and emails you log in Lofty, appointments, and pipeline moves. Lofty sends these to a small private relay (`porchside-relay` on Vercel), which holds each item until Porchside collects it and then deletes it. Connect it under **Settings & import → Mirror Lofty activity** with the relay address and the password you set in Vercel. People are matched by Lofty ID, then email, then phone, then an exact name; anything unmatched waits on Today for you to match by hand.

## Website and accounts

- `index.html` at the top of the repo is the public one-page website (`site/index.html` in this folder layout). Old links like `/porchside/#/today` are sent on to the app.
- The app lives at `/porchside/app/` (`app/index.html`, built from `src/` by `build.py`; copy `index.html` to `app/index.html`).
- Accounts, the 14-day free trial and cloud sync are in `src/07-cloud.js` (Supabase). With `CLOUD.url` left empty, the app runs in this-browser-only mode as before.
