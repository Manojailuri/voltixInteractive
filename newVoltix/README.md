# Voltix Electric Citrus product site

Vite + React + three.js. The 3D can is built in `src/scene/CanScene.js` and wrapped in a label texture
unwrapped from the product photos (`public/textures/label.jpg`).

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs dist/ (relative paths, deploy anywhere)
```

## How it fits together

- `src/App.jsx`: page content, nav, nutrition toggle, loader. The scene is loaded with a dynamic
  `import()`, so if WebGL is unavailable the page shows a static can image instead.
- `src/scene/CanScene.js`: the renderer, the can model (label cylinder, lime shoulder, aluminium rim, lid, tab),
  droplet normals, orbiting lime ribbons, rising bubbles, bloom.
- Scroll choreography lives in the markup. Each `<section data-can="...">` is a keyframe, and
  `data-can-m` overrides it below 760px:
  - `x`, `y`: position as a fraction of the viewport width / height
  - `ry`: turn in full rotations (`0.5` shows the back with the nutrition facts)
  - `rx`, `rz`: tilt in radians; `s`: scale; `spin`: auto-rotate 0–1
  - `word`: VOLTIX wordmark opacity; `glow`: ribbon strength
- Drag the can in the hero to spin it. Motion is reduced under `prefers-reduced-motion`.

## To wire up

"Find a store" and "Shop online" point to `#find`. Replace them with your real store locator and shop links.
