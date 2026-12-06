# Fawn of Time

A browser-based parametric studio for early architectural massing. Build a concept from a stadium/arena, cultural centre and casino, mixed-use high-rise, or imported mesh. Generate and compare independent iterations, link their camera angles, and tune proportions, form fluidity, and how the form meets the site.

## Use the studio

- **Design**, **Materials**, and **Build** are separate modes for the same iterations. Design edits massing and approaches. Materials keeps named schemes per iteration, with research palettes, finishes by component, and independent weathering and surface texture. Build carries the selected finish scheme into deck, support, and tunnel studies.
- **New building** sets the form and site for an entire study. The three Studio III presets use their own schematic path conditions traced from the semiology plan sheets (pp. 5–7 and 12–14). **Other** starts a custom or imported form on a schematic junction or garden-edge site. **Add iteration** varies the current form and copies its independent site, link, and climate settings. The iteration menu can also make an exact copy.
- **Form** controls the massing. **Links** controls skybridges, roof connections, and seasonal courtyard use for the high-rise. Bridges can use rigid trusses, extruded developable shells, tensioned fabric, or inflated membranes. Flexible shells use a pinned-boundary relaxation model for form exploration.
- **Site** controls the building base and each tier of the network separately. Compare direct, edge-following, through, and spiral paths. High-rise paths can lead to the commercial podium, shared amenities, or residential lobby. Route edits keep the schematic network tie-ins fixed across iterations and modes. The reduced-detail district context can be toggled on each card.
- **Build** lets you use the design crossing, elevate it, or recess a tunnel by tier. It shows proposed supports, lining, portals, programme links, and indicative grades and clearances. The checks sample route geometry and model bounds for design comparison. They are schematic and do not establish structural or accessibility compliance.
- **Research** translates Adaptation / Flow, Encounter / Extend, Threshold / Carve, and Patina into editable form, approach, and finish settings. The drawings explain each operation and show any difference from the baseline.
- **Climate** uses sun position for West Village (51.046° N, 114.100° W) and monthly summaries of 2025 hourly observations at Calgary Intl A. The settings shape solar canopies, window louvers, windward baffles, cold-weather enclosures, and sun-seeking or leeward route curvature. Time is shown in local standard time (MST). The site and environmental models are schematic design studies.
- **Annotated drawings** opens a full-screen plan, elevation, adjustable section, or axonometric. The notes reflect the iteration and workspace mode. **Download PNG** saves the labelled view with its notes at 3600 × 2400 pixels.
- **Import reference** attaches PNG, JPEG, WebP, or GIF sketches and adds self-contained GLB, OBJ, or STL to the list in **New building → Other**. The Studio III arena OBJ is optionally fetched from its source site. Imports are limited to 25 MB and 250,000 triangles. GLB and OBJ are interpreted as Y-up and STL as Z-up. Imported units are treated as metres and can be adjusted with scale controls.
- The per-iteration export button downloads a metre-scale mesh. **Maya · OBJ** uses Y-up geometry and named object groups. Set the Maya scene to metres for 1:1 scale. **Rhino · 3DM** uses Z-up meshes, nested component layers, and layer colours from the active mode. OBJ exports carry component groups and mesh geometry. District context is only shown in the viewer and drawings.
- The browser stores studies and imports on the current device.

Site trace and ground precedents are from [Mega Fawna’s Studio III](https://fawnlchan-hue.github.io/studio-III-thoughts/). The weather source is [Environment and Climate Change Canada, Calgary Intl A](https://climate.weather.gc.ca/climate_data/hourly_data_e.html?StationID=50430&Year=2025&Month=1&Day=1&timeframe=1).

## Site calibration and model dependencies

The three highlighted parcels on pages 5–7 of the Studio III semiology sheets were registered to the path geometry in the Studio III West Village model. The tie-ins are existing vertices of each tier’s network mesh. The published site context uses local excerpts of the terrain, river, and network meshes. The arena parcel is approximately 138 × 128 m, the cultural centre parcel is approximately 97 × 188 m, and the high-rise parcel is approximately 98 × 84 m. These are plan-registration estimates in the studio model’s metre units. They are not survey dimensions. The custom and imported starting forms use schematic sites.

The preset footprints fit the registered parcel with a study setback before the app derives the form. Arena seating is limited by row depth, concourse, openings, and canopy height. The two cultural centre and casino volumes share a floor grid and fit their two links to common levels. The high-rise derives its podium programs, floor plates, bridge bearings, facade openings, and roof transfer from a common floor grid. A roof link crosses level from the shorter roof to the taller shaft, where an internal lift serves the upper roof. The fit report identifies the number, clear spans, and deck widths of the fitted links.

The site network and programme landings define the route ends. Climatic curvature, interior grade, deck thickness, and tunnel profiles are applied between them. Build mode can keep the surface route where a covered run does not fit. The sections show relevant landings, supports, and tunnel linings from the same model used for the viewport and exports. [Studio III source data](https://github.com/fawnlchan-hue/studio-III-thoughts/tree/main/data) · [Poly Nation design workflow](https://github.com/heyvian/poly-nation)

## Local development

From the repository root, run `python3 -m http.server 3000 --bind 127.0.0.1` and open `http://127.0.0.1:3000/`. The runtime dependencies are checked in under `vendor/`, so serving or deploying the app needs no npm install. To rebuild the vendored files after dependency changes, run `npm ci` followed by `npm run vendor`.

Run `npm test` to check parcel limits, network tie-ins, common bridge floors, and material changes.

## GitHub Pages

Use **Settings → Pages → Deploy from a branch**, select `main` and `/(root)`, then save. The site uses relative asset URLs so it works under the repository’s Pages path.
