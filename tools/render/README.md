# Site renders

The pictures in `assets/img/render-*.webp` and `assets/img/hero-floor*.webp` are 3D illustrations made with this page (three.js, no outside assets).

1. Serve the repository root, for example `python3 -m http.server 8000`.
2. Open `http://localhost:8000/tools/render/?shot=NAME&w=1600&h=1000`, where NAME is `hero`, `fleet`, `studio`, `station`, `aisle` or `charge`. The hero background is `?shot=hero&w=2400&h=1350`.
3. Screenshot the canvas, then scale it down and save it as WebP in `assets/img/`.

The scenes are generic. They show no real customer site, robot maker or product screen.
