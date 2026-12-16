# roibot.us website

The public site for ROIBOT.us. It is a static site: plain HTML, CSS and JavaScript, with no build step, so any static host can serve it (GitHub Pages, Vercel, Netlify, S3).

```
index.html               the page: hero, problem, platform, product views, results, solutions, trust, company, contact
assets/site.css          the styles (palette and type scale at the top)
assets/site.js           product view tabs, run-page timeline, floor animation, reveal on scroll
assets/hero3d.js         the 3D warehouse in the hero (still frame when the visitor asks for less motion)
assets/vendor/three.min.js   three.js r128, MIT licence in assets/vendor/three.LICENSE.txt
assets/favicon.svg       the tab icon
assets/img/render-*.webp 3D illustrations (warehouse, robot, workstation, charging)
tools/render/            the page that makes those illustrations (not deployed, see .vercelignore)
```

## Preview locally

```bash
python3 -m http.server 8000    # then open http://localhost:8000
```

## About the figures

The payback figures on the page are example figures from a demo scenario, and the page labels
them as examples.

The 3D scene and the product views are illustrations built for this page from the demo
scenario. They are not screenshots of a customer deployment. The pictures in assets/img are
3D illustrations of generic scenes, made with tools/render.
