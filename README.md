# roibot.us website

The public site for ROIBOT.us. It is a static site: plain HTML, CSS and JavaScript, with no build step, so any static host can serve it (GitHub Pages, Vercel, Netlify, S3).

```
index.html               the page: hero, problem, platform, product views, results, solutions, trust, company, contact
assets/site.css          the styles (palette and type scale at the top)
assets/site.js           product view tabs, run-page timeline, floor animation, reveal on scroll
assets/favicon.svg       the tab icon
assets/img/hero-floor*.webp  3D illustration behind the interview page welcome (hero-og.jpg is the link preview card)
assets/img/render-*.webp 3D illustrations (warehouse, robot, workstation, charging)
tools/render/            the page that makes those illustrations, with three.js r128 (MIT) in tools/render/vendor; not deployed, see .vercelignore
```

## Preview locally

```bash
python3 -m http.server 8000    # then open http://localhost:8000
```

## About the figures

The payback figures on the page come from a demo scenario, and the page labels
them as simulated.

The hero background and the product views are illustrations built for this page from the demo
scenario. They are not screenshots of a customer deployment. The pictures in assets/img are
3D illustrations of generic scenes, made with tools/render.

## Visitor metrics

The site counts its own visits, without cookies, and shows them on a private page at `/k7q2x/` (a deliberately meaningless address; the password is what protects it).

```
assets/track.js          runs on each page: page view, engaged time, scroll depth, sections seen, clicks
api/collect.js           receives those events and adds them to daily counts
api/session.js           password sign-in for the metrics page (sets a signed, HttpOnly cookie for 7 days)
api/stats.js             the numbers for the metrics page, only when signed in
api/visits.js            every visit in a window of days (one store command per day), only when signed in
api/links.js             named links (https://www.roibot.us/?r=abc123): list, add, delete; names live only in the store
api/bots.js              bot traffic for the metrics page, only when signed in
api/_bots.js             tells bots apart by user agent and records them, apart from visitors
middleware.js            notes page requests from bots (most never run track.js); people pass straight through
k7q2x/                   the metrics page: totals, charts, and a visit explorer that filters, sorts, groups and exports every visit (sample.js shows made-up numbers with ?sample, never on roibot.us)
tools/test/api-test.mjs  local test of the functions with a stand-in store: node tools/test/api-test.mjs
```

It needs two things in the Vercel project, neither of which is in this repository:

1. **A Redis store**: Upstash for Redis from the Vercel Marketplace (free plan: 500K commands a month),
   connected to this project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. **The password**: an environment variable `METRICS_PASSWORD`, set by the site owner in
   Project Settings > Environment Variables, marked Sensitive. Redeploy after adding or changing it.
   Changing it signs everyone out.

Only www.roibot.us and roibot.us are counted. Preview builds count only with `?track=test`
in the address, and they write to separate test keys. No IP address is stored: a visitor is a
one-way hash of IP and browser with a random salt that changes daily, so "visitors" are counted per day.
Browsers that send Global Privacy Control or Do Not Track are not counted, and neither are bots.
Bots are noted separately: each request's bot name, kind, city, path asked for, and a source code
(a hash of the network address with a salt that changes monthly, so one bot from one network groups
for the month and the address itself is never stored). At most 300 detailed records a day (about 7
commands each), kept 90 days; past 300 only the day's bot total grows, and day totals stay 13 months.
The metrics page has a People / Bots / Both switch, so every chart, the map and the tables show bots too.
A visit that starts from a named link keeps the link's code; the private page shows the name.
Daily totals and each visit's record are kept for about 13 months.

Free-plan guard: every store call adds to a monthly command counter. The metrics page shows
the month's use and warns from 80%; at 95% counting pauses until the next month (the site keeps working).
A visit costs about 50 commands if the visitor leaves at once and about 130 for a 2-minute read with a click, so the free 500K covers roughly 4,000 to 8,000 visits a month.

## Operator interviews

Questions for 3PL and warehouse operators, the online side of the interview guide. Each person gets a private link
with their name and an intro; they can save and come back, and every answer is kept for later processing.

```
interview/                      the public form: /interview/?k=<their link code>, or /interview/ as an open link for anyone
k7q2x/interviews/               the private page (same password as the metrics page): make invites, read answers, download
api/_iv-schema.js               the questions and number fields (same IDs as the guide), and which belief each question tests
api/_iv.js                      store keys and shared helpers
api/iv-form.js                  the public form's questions, and saving answers (at most 40 saves an hour from one network)
api/iv-admin.js                 invites and answers, only when signed in
api/iv-export.js                every set of answers as CSV or JSON, only when signed in
api/iv-botid.js                 serves the browser half of Vercel BotID from the botid package
tools/test/iv-test.mjs          local test with a stand-in store: node tools/test/iv-test.mjs
```

Spam and fake data:

- The open link is off unless turned on from the private page; then its answers are marked "open-link" apart from invited ones, it takes one send at a time, and at most 3 sends a day from one network.
- A personal link takes one set of answers: saving and coming back works until they send, then the link shows a thank-you page. The private page can switch a link off, or let one person change their answers once more.
- The form gets a signed time stamp when it loads; saving needs it, and a send within 20 seconds of loading is refused. A hidden field catches simple bots, and saves are limited to 40 an hour from one network.
- Vercel BotID (Basic, free on every plan) checks each save. Its browser script comes from the `botid` package through api/iv-botid.js. On the open link a bot verdict stops the send; on a personal link it is only flagged, so an invited person is never lost to a wrong verdict.
- Checks on the answers flag what to look at (peak below normal, more pickers than orders, percentages over 100, links in answers, sent within 90 seconds, and more, in api/_iv.js). Flags show on the private page and in both downloads and never block anyone.

After the call:

- On the private page, "Correct after the call" opens every question and number of one set of answers, plus private call notes and "Mark as reviewed". The first change keeps their answers as sent in `original`; they never see your changes on their own page.
- "Enter answers from the call" on an invite with no answers starts a set from the call (source "call"), for someone who talked instead of typing.
- If you reopen a link and they send again, the review is cleared, the page says they changed their answers after it, and your earlier version is kept in `yourEarlier`.
- Downloads: the CSV shows your corrected answers with reviewed, changed_by_you and call_notes columns; `?format=csv&as=sent` gives the answers as each person sent them; the JSON has both (`answers` and `as_sent`).

It uses the same Redis store and `METRICS_PASSWORD` as the visitor metrics; nothing new to set up. A link code is
16 random characters; whoever holds the link can see and change that person's answers, so send each link only to its
person. Invites and answers are kept about 13 months after their last change. Preview builds write to test keys,
so answers given on a preview never mix with the real ones. The interview pages are not indexed by search engines and
are not linked from the home page. Run `npm install` once before the local tests.
