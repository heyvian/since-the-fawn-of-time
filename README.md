# Fawn of Time

A browser-based parametric studio for early architectural massing. Build a concept from a stadium/arena, cultural centre and casino, mixed-use high-rise, or imported mesh. Generate and compare independent iterations, link their camera angles, and tune proportions, form fluidity, and how the form meets the site.

## Use the studio

- **New building** sets the form and site for an entire study. The three Studio III presets use their own schematic path conditions traced from the semiology plan sheets (pp. 5–7 and 12–14). **Other** starts a custom or imported form on a schematic junction or garden-edge site. **Add iteration** varies the current form and copies its independent site, link, and climate settings. The iteration menu can also make an exact copy.
- **Form** controls the massing. **Links** controls skybridges, roof connections, and seasonal courtyard use for the high-rise. Bridges can use rigid trusses, extruded developable shells, tensioned fabric, or inflated membranes. Flexible shells use a pinned-boundary relaxation model for form exploration.
- **Site** controls the building base and each tier of the network separately. Compare direct, edge-following, through, and spiral paths. High-rise paths can lead to the commercial podium, shared amenities, or residential lobby.
- **Research** translates Adaptation / Flow, Encounter / Extend, Threshold / Carve, and Patina into editable form, approach, and finish settings. The drawings explain each operation and show any difference from the baseline.
- **Climate** uses sun position for West Village (51.046° N, 114.100° W) and monthly summaries of 2025 hourly observations at Calgary Intl A. The settings shape solar canopies, windward baffles, and cold-weather enclosures. Time is shown in local standard time (MST). The site and environmental models are schematic design studies.
- **Annotated drawings** shows a site diagram and south elevation for each iteration. The annotations update with the active form, approach, bridge, programme, and climate settings.
- **Import reference** attaches PNG, JPEG, WebP, or GIF sketches and adds self-contained GLB, OBJ, or STL to the list in **New building → Other**. The Studio III arena OBJ is optionally fetched from its source site. Imports are limited to 25 MB and 250,000 triangles. GLB and OBJ are interpreted as Y-up and STL as Z-up. Imported units are treated as metres and can be adjusted with scale controls.
- The per-iteration export button downloads a metre-scale mesh. **Maya · OBJ** uses Y-up geometry and named object groups. Set the Maya scene to metres for 1:1 scale. **Rhino · 3DM** uses Z-up meshes and nested component layers.
- The browser stores studies and imports on the current device.

Site trace and ground precedents are from [Mega Fawna’s Studio III](https://fawnlchan-hue.github.io/studio-III-thoughts/). The weather source is [Environment and Climate Change Canada, Calgary Intl A](https://climate.weather.gc.ca/climate_data/hourly_data_e.html?StationID=50430&Year=2025&Month=1&Day=1&timeframe=1).

## Local development

From the repository root, run `python3 -m http.server 3000 --bind 127.0.0.1` and open `http://127.0.0.1:3000/`. The runtime dependencies are checked in under `vendor/`, so serving or deploying the app needs no npm install. To rebuild the vendored files after dependency changes, run `npm ci` followed by `npm run vendor`.

## GitHub Pages

Use **Settings → Pages → Deploy from a branch**, select `main` and `/(root)`, then save. The site uses relative asset URLs so it works under the repository’s Pages path.
