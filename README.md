# Fawn of Time

A browser-based parametric studio for early architectural massing. Build a concept from a stadium/arena, cultural centre and casino, mixed-use high-rise, or imported mesh. Generate and compare independent iterations, link their camera angles, and tune proportions, form fluidity, and how the form meets the site.

## Use the studio

- **New building** creates a named study. **Add iteration** generates a variation of the selected iteration. Use the card’s menu to make an exact copy or remove a version.
- **Import reference** accepts PNG, JPEG, WebP, and GIF as visual sketch references. It also accepts self-contained GLB, OBJ, and STL meshes as reusable local starting forms. Mesh files are limited to 25 MB and 250,000 triangles. GLB and OBJ imports are Y-up. STL is interpreted as Z-up. Imported mesh units are treated as metres, and scale controls can compensate for other source units.
- The export button on each card downloads a metre-scale polygon mesh. **Maya · OBJ** uses Y-up geometry with named object and component groups. Set the Maya scene to metres for 1:1 scale. **Rhino · 3DM** uses Z-up geometry with nested layers for the site, envelope, and individual parts.
- Studies and uploaded assets are stored in the current browser. A sketch is a visual reference. It stays separate from the parameter-generated mesh.

The through-passage ground connection is informed by the public routes and lifted podiums in [Mega Fawna’s Studio III](https://fawnlchan-hue.github.io/studio-III-thoughts/). Its arena OBJ can be loaded directly from the source site with **Import reference → Load Studio III arena**. The browser keeps a local copy once it has loaded.

The three generated presets are based on the Studio III semiology study. The arena applies **Threshold / Carve** through multiple concourse entrances and controllable facade porosity. The cultural centre and casino apply **Encounter / Extend** with distinct volumes, an upper promenade, and a lower interior link over the public route. The mixed-use high-rise applies **Adaptation / Flow** with twin tapering towers, a courtyard podium, and elevated paths at different levels. Preset definitions are in `models.js`.

## Local development

From the repository root, run `python3 -m http.server 3000 --bind 127.0.0.1` and open `http://127.0.0.1:3000/`. The runtime dependencies are checked in under `vendor/`, so serving or deploying the app needs no npm install. To rebuild the vendored files after dependency changes, run `npm ci` followed by `npm run vendor`.

## GitHub Pages

Use **Settings → Pages → Deploy from a branch**, select `main` and `/(root)`, then save. The site uses relative asset URLs so it works under the repository’s Pages path.
