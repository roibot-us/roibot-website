# roibot.us website

The public site for ROIBOT.us. It is a static site: plain HTML, CSS and a small
script, with no build step, so any static host can serve it (GitHub Pages, Vercel, Netlify, S3).

```
index.html          the one page: hero floor, payback, who it is for, what you get today, contact
assets/styles.css   the styles (palette and type scale at the top)
assets/floor.js     the animated floor in the hero (still when the visitor asks for less motion)
assets/favicon.svg  the tab icon
```

## Preview locally

```bash
python3 -m http.server 8000    # then open http://localhost:8000
```

## Where the words come from

Every claim on the page is taken from the TwinForge and amr_demo repositories (README, CHARTER,
ROI and ARCHITECTURE docs). The what-if figures are the demo scenario's example figures, and the
page labels them as examples. Before going live, check that nothing on the page is still
confidential, since those repositories are marked "not for distribution".
