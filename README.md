# Fawn of Time

Fawn of Time is a browser-based parametric studio for three architectural proposals in Calgary’s West Village. Start a building from the stadium/arena, cultural centre/casino, or mixed-use high-rise preset. Use **Other** to start with custom massing or an imported model. Each building keeps its own iterations, sketches, site, and material studies on the current browser.

## Use the studio

- **Design** controls the massing and building programme. Choose between an oblique folded language informed by The Peak and Vitra, a continuous surface language informed by Heydar Aliyev Centre and Al Janoub Stadium, and a porous district language informed by One-North and Guangzhou Opera House. Each preset also has scenarios drawn from its Studio III critique. Test an event or an ordinary weekday at the arena, an exhibition or cultural event at the casino, and market, workshop, or closed-room configurations on the tower terrace.
- **Site** places the presets in their registered cells and keeps three tiers of the district network attached to fixed model elevations. Changing the footprint or rotating the building fits it again, selects compatible entrance positions, and recomputes clear approach routes. Use **Test upper-level overhang** when the design needs to study an upper volume beyond the parcel. Drag to orbit, shift-drag or right-drag to pan, and scroll to zoom.
- **Links** adjusts the tower’s common-level galleries, including where they leave the perimeter, available deck width, curve, shell, and roof transfer. Each structural form has a closed enclosure mesh with glazed sides and open passages into the towers. A glazed door closes the terrace end of the roof transfer. Change the seasonal courtyard from a terrace or garden to a summer pool or winter rink.
- **Climate** applies local sun direction, monthly temperature and prevailing wind to façade shading, arrival canopies, windbreaks, removable vestibules, and preferences for outdoor routes. Changing building orientation keeps the district’s solar and wind directions fixed. Use **Research** to adjust how the form expresses Adaptation / Flow, Encounter / Extend, Threshold / Carve, and Patina.
- **Materials** lets you compare independent palettes and adjust finishes and weathering by building component. **Build** carries the active finish scheme into the structure and route study. Test deck thickness, bearing spacing, grade, headroom, and whether a tunnel can keep enough cover and connect to the original network elevations.
- **Annotated drawings** opens a full-screen plan, directional elevation, adjustable section, axonometric, eye-level study, or district walking map. The notes report built dimensions, resolved programme, route decisions, and climate effects for the chosen iteration. The district map gives direction and walking distance to the other two project sites along the registered network. **Download PNG** saves the active sheet at 3600 × 2400 pixels.
- **Import reference** attaches PNG, JPEG, WebP, or GIF sketches and adds self-contained GLB, OBJ, or STL files to **New building → Other**. Imports are limited to 25 MB and 250,000 triangles. GLB and OBJ are interpreted as Y-up and STL as Z-up. Adjust imported dimensions with the scale controls.
- **Workspace file → Download workspace** saves all buildings, iterations, settings, camera views, sketches, and mesh references in a single `.fawn` file. Use **Workspace file → Open workspace file** on another computer to add the shared buildings and references as editable copies alongside its existing workspace.
- **Export** downloads a metre-scale **Maya OBJ** with named groups or a **Rhino 3DM** with nested component layers and layer colours. OBJ is Y-up and 3DM is Z-up. Set the Maya scene to metres for 1:1 scale. The exports contain the building, cell and proposed connections. The surrounding district remains in the viewport and drawings.

## Site and design references

The tower fits Parcel 015 (about 1,463 m²), the cultural centre and casino use adjacent Parcels 099 and 098 (about 1,420 m² and 2,043 m²), and the arena fits Parcel 108 (about 14,786 m²). The boundaries and grade are estimates from the Studio III site model. The route endpoints use fixed deck vertices. District distances follow the mesh network between the high-tier tie-ins. [Studio III source data](https://github.com/fawnlchan-hue/studio-III-thoughts/tree/main/data)

The app uses the fit-first approach of Poly Nation. It fits footprints and elevation constraints before it builds components. Changes to massing therefore affect bridge bearings, floor openings and route clearance. The canopy, bridges, and structure remain concept geometry. Grades and overhead clearances are sampled design checks. [Poly Nation](https://github.com/heyvian/poly-nation)

The solar model uses West Village coordinates (51.046° N, 114.100° W). Monthly mean temperature and prevailing winds come from 2025 hourly readings at Calgary Intl A. Time in the model is local standard time (MST). The model represents wind and shelter through geometry. [Environment and Climate Change Canada](https://climate.weather.gc.ca/climate_data/hourly_data_e.html?StationID=50430&Year=2025&Month=1&Day=1&timeframe=1)

## Local development and Pages

Run `npm start` from the repository root and open `http://127.0.0.1:3000/`. Dependencies used by the browser are checked in under `vendor/`. Run `npm ci` and `npm run vendor` when updating them. Run `npm test` to check site rotation, route tie-ins, gallery bearings, climate assemblies and material changes.

GitHub Pages serves the app from **main**, **/(root)**. The app uses relative asset URLs.
