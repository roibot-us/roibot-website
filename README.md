# roibot.us website

The public site for ROIBOT.us. It is a static site: plain HTML, CSS and JavaScript, with no build step, so any static host can serve it (GitHub Pages, Vercel, Netlify, S3).

```
index.html               the page: hero, problem, platform, product views, results, solutions, trust, company, contact
assets/site.css          the styles (palette and type scale at the top)
assets/site.js           product view tabs, run-page timeline, floor animation, reveal on scroll
assets/favicon.svg       the tab icon
assets/img/hero-floor*.webp  the hero background, a 3D illustration (hero-og.jpg is the link preview)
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
Daily totals and each visit's record are kept for about 13 months.

Free-plan guard: every store call adds to a monthly command counter. The metrics page shows
the month's use and warns from 80%; at 95% counting pauses until the next month (the site keeps working).
A visit costs about 50 commands if the visitor leaves at once and about 130 for a 2-minute read with a click, so the free 500K covers roughly 4,000 to 8,000 visits a month.
