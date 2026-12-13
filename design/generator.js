import { Box3, Group, Raycaster, Vector3 } from '../vendor/three.js';
import { beadsFor, courtyardUse, panelSizesFor } from '../connections.js';
import { buildDefaults } from '../build-study.js';
import { applyMassingGlass } from '../materials.js';
import { researchDefaults } from '../research.js';
import { shellFor } from '../shell-study.js';
import { presets, formDetails, importedDefaults } from './catalog.js';
import { environmentFor, renderEnvironment } from './environment.js';
import { prepareForm, renderForm } from './forms.js';
import { networkWalks, renderOccupants } from './occupants.js';
import { area, clamp, group, horizontalDistance, lateral, point } from './geometry.js';
import { createSite, fitForm, layoutNetwork, renderContext, renderGround, renderNetwork } from './site.js';
import { hull, makeLanding, routeMetrics } from './routes.js';
import { fitTowerCourtyard } from './tower-public.js';
import { metresPerUnit } from '../floor-study.js';
import { layerRole } from './floor-sections.js';

function orientImport(model, p, settings) {
  const form = new Group();
  const geometry = model.clone(true);
  const units = metresPerUnit[settings?.sourceUnits] ?? 1;
  const up = settings?.sourceUp === 'y' || settings?.sourceUp === 'z' ? settings.sourceUp : model.userData.sourceUp;
  if (up === 'z') geometry.rotation.x = -Math.PI / 2;
  form.add(geometry);
  form.scale.set(p.width * units / 100, p.height * units / 100, p.depth * units / 100);
  form.rotation.y = p.gesture * Math.PI / 180 - (settings?.rotation ?? 0) * Math.PI / 180;
  const box = new Box3().setFromObject(form);
  const center = box.getCenter(new Vector3());
  form.position.set(-center.x, -box.min.y, -center.z);
  form.name = 'Imported form';
  return { form, size: box.getSize(new Vector3()) };
}

function importedPlan({ form }, ctx) {
  form.position.y += ctx.grade;
  const total = new Box3().setFromObject(form);
  const boxes = [];
  form.traverse((part) => {
    if (!part.isMesh || layerRole(part.userData.sourceLabels ?? []) === 'context') return;
    const box = new Box3().setFromObject(part);
    const size = box.getSize(new Vector3());
    if (box.min.y > ctx.grade + 2 || Math.min(size.x, size.z) < 2 || size.y < 2.3) return;
    for (let i = boxes.length - 1; i >= 0; i -= 1) {
      if (box.clone().expandByScalar(.14).intersectsBox(boxes[i])) box.union(boxes.splice(i, 1)[0]);
    }
    boxes.push(box);
  });
  if (!boxes.length) boxes.push(total);
  const bodies = boxes.map(({ min, max }, i) => {
    const y = ctx.grade + .35;
    const ring = [
      point(min.x, y, min.z), point((min.x + max.x) / 2, y, min.z), point(max.x, y, min.z),
      point(max.x, y, (min.z + max.z) / 2), point(max.x, y, max.z), point((min.x + max.x) / 2, y, max.z),
      point(min.x, y, max.z), point(min.x, y, (min.z + max.z) / 2),
    ];
    const owner = `imported wing ${i + 1}`;
    return { candidates: [1, 3, 5, 7].map((at) => makeLanding(ring, at, y, 4.2, owner)),
      obstacle: { key: owner, from: ctx.grade, to: max.y, polygon: hull(ring) } };
  });
  const candidates = bodies.flatMap((body) => body.candidates);
  return { form, targets: Object.fromEntries(Object.keys(ctx.ports).map((key) => [key, { candidates }])),
    court: null, obstacles: bodies.map(({ obstacle }) => obstacle) };
}

function nativeFloorSource(type, plan, ctx) {
  const bodies = plan.pair ?? (plan.body ? [plan.body] : []);
  const links = type === 'tower' ? plan.bridges.map(({ gallery }) => gallery)
    : type === 'casino' ? [plan.gallery, plan.roofLink].filter(Boolean) : [];
  if (type === 'arena') {
    const g = ctx.grade, top = g + Math.max(4, plan.rows * .4 + 2.4);
    bodies.push({ rings: [plan.ring(.8, g), plan.ring(.93, top)], atrium: .62, atriumFrom: g + .20 });
  }
  return { bodies, links, podium: plan.podium, pitch: bodies[0]?.pitch ?? 3.6 };
}

function measureClearances(form, routes) {
  const parts = [];
  form.updateWorldMatrix(true, true);
  form.traverse((part) => {
    if (part.isMesh) parts.push({ part, bounds: new Box3().setFromObject(part) });
  });
  const ray = new Raycaster(point(), point(0, 1, 0), .10, 18);
  for (const route of routes) {
    if (route.tunnel || !route.points.length) continue;
    let clearance = Infinity;
    const { points } = route;
    const step = Math.max(1, Math.floor(points.length / 32));
    for (let i = step; i < points.length - 2; i += step) {
      const across = lateral(points, i);
      for (const fraction of [-.38, 0, .38]) {
        const q = points[i].clone().addScaledVector(across, route.width * fraction);
        const hits = parts.filter(({ bounds: { min, max } }) => q.x >= min.x && q.x <= max.x
          && q.z >= min.z && q.z <= max.z && q.y + .10 < max.y && q.y + 18 >= min.y);
        ray.ray.origin.copy(q);
        const first = ray.intersectObjects(hits.map(({ part }) => part), false)[0];
        if (first) clearance = Math.min(clearance, first.distance);
      }
    }
    if (Number.isFinite(clearance)) route.clearance = clearance;
  }
}

export function generate(iteration, imported, detailing) {
  const type = iteration.preset;
  if (type === 'imported' && !imported) return null;
  const base = formDetails(type)?.defaults ?? importedDefaults;
  const values = { ...base, ...iteration.params };
  const research = { ...researchDefaults, ...iteration.research };
  const params = {
    ...values,
    ...(type === 'tower' ? { ...panelSizesFor(iteration.params), beadsPerFloor: beadsFor(iteration.params) } : {}),
    fluidity: clamp(values.fluidity + (research.flow - 40) * .4, 0, 100),
    aperture: clamp((values.aperture ?? 48) + (research.threshold - 40) * .53, 0, 100),
    overlook: clamp((values.overlook ?? 62) + (research.encounter - 35) * .48, 0, 100),
    meeting: clamp((values.meeting ?? 70) + (research.encounter - 35) * .47, 0, 100),
    recess: clamp((values.recess ?? 50) + (research.threshold - 40) * .26, 0, 100),
  };
  const request = { ...iteration, research, courtyard: { use: 'seasonal', area: 68, ...iteration.courtyard } };
  const oriented = type === 'imported' ? orientImport(imported, params, request.form) : undefined;
  const site = createSite(type, request, oriented ? { ...params, width: Math.max(14, oriented.size.x),
    depth: Math.max(14, oriented.size.z) } : params);
  const grade = site.grade + ({ lift: .58, cut: -.17, through: .12, landform: .20 }[iteration.grounding] ?? 0);
  const detail = detailing ? { ...buildDefaults(), ...detailing, crossings: { ...buildDefaults().crossings, ...detailing.crossings } } : null;
  const environment = environmentFor(iteration.climate, site.a, params);
  const seasonalMode = courtyardUse(request.courtyard.use, iteration.climate?.month);
  const ctx = { ...site, grade, environment, detail, iteration: request, params, seasonalMode, shell: shellFor(params), walks: [] };
  ctx.terrace = (groundFloor, pitch, requested, max = 4) => {
    // Seek the requested programme level while checking the actual approach rise.
    const port = site.ports.high;
    const minimumRun = Math.max(8, horizontalDistance(port, site.pointAt) - 9);
    const levels = Array.from({ length: Math.max(1, Math.min(4, max)) }, (_, i) => i + 1);
    levels.sort((a, b) => {
      const score = (n) => Math.abs(n - requested) * 1.85
        + Math.max(0, Math.abs(groundFloor + n * pitch - port.y) / minimumRun - .065) * 55;
      return score(a) - score(b);
    });
    return groundFloor + levels[0] * pitch;
  };
  const root = new Group();
  root.name = 'Building';
  renderGround(root, ctx);
  const form = group(root, 'Form');
  let plan;
  let fit;
  if (type === 'imported') {
    plan = importedPlan(oriented, ctx);
    form.add(plan.form);
  } else {
    const requestedLean = type === 'tower' ? params.towerLean : 0;
    const neutral = requestedLean ? { ...params, towerLean: 0 } : params;
    const fitSite = requestedLean < 0 && site.overhang ? { ...site, overhang: false } : site;
    const resolved = fitForm(fitSite, neutral, (candidate) => prepareForm(type, candidate, ctx));
    ({ plan, fit } = resolved);
    ctx.params = requestedLean ? { ...resolved.params, towerLean: requestedLean } : resolved.params;
    if (requestedLean) plan = prepareForm(type, ctx.params, ctx);
  }
  if (type === 'tower') fitTowerCourtyard(plan, ctx);
  ctx.obstacles = plan.obstacles;
  ctx.courtPoint = plan.court;
  const routes = layoutNetwork(type, request, ctx, plan);
  ctx.routes = routes;
  const solarPanels = [];
  const gates = routes.filter(({ entry }) => entry).map(({ entry }) => entry);
  if (type !== 'imported') root.userData.arrivalView = renderForm(form, type, ctx.params, ctx, plan, gates, solarPanels);
  if (detail) measureClearances(form, routes);
  renderNetwork(root, routes, ctx);
  renderOccupants(root, [...networkWalks(routes, ctx), ...ctx.walks]);
  renderContext(root, ctx, routes.filter(({ tunnel }) => tunnel).map(({ tunnel, width }) => ({ ...tunnel, width })));
  root.userData.environmentFit = renderEnvironment(root, solarPanels, routes, ctx);
  root.userData.solarLight = request.climate?.shadows ? environment.climate.sun : null;
  root.userData.size = new Box3().setFromObject(form).getSize(new Vector3());
  if (type !== 'imported') root.userData.floorSource = nativeFloorSource(type, plan, ctx);
  root.userData.parcelFit = fit;
  root.userData.towerFit = plan.pair && type === 'tower' ? {
    pitch: plan.pitch, podiumLevels: plan.terraceIndex, floors: plan.pair.map((body) => body.rings.length - 1),
    lean: plan.lean, podiumOpenings: plan.podium.map(({ level, cut, outer, inner }) => ({
      level, sectors: cut?.length ?? 0, atriumArea: area(inner), terraceArea: area(outer) - area(inner),
    })),
    wrapOpening: { requested: params.podiumCut, resolved: plan.podium[0].cut.length * 100 / plan.podium[0].outer.length },
    bridgeLayout: request.connections?.sky?.layout ?? 'parallel',
    adaptableBays: form.userData.adaptableBays,
    roofs: plan.pair.map(({ roof }) => roof),
    placement: plan.placement,
    terraceEntrances: plan.terraceDoors.map(({ terrace, owner, solidBay }) => ({ level: terrace, tower: owner, throughCladding: solidBay })),
    lobbyTowers: [...new Set(routes.filter(({ tier }) => tier === 'low')
      .flatMap(({ entry, secondLobby }) => [entry?.owner, secondLobby?.entry?.owner]).filter((owner) => ['west', 'east'].includes(owner)))],
    available: plan.pair[0].rings.length - plan.terraceIndex - 2, requested: plan.requested, roofRequested: plan.roofRequested,
    spans: plan.bridges.map(({ type, floor, gallery, settings }) => ({
      type, floor, elevation: gallery.start.point.y, width: gallery.width, openSpan: gallery.span, curvature: gallery.depth,
      lane: gallery.lane, plan: settings.plan ?? 'bow',
    })),
  } : undefined;
  root.userData.arenaFit = form.userData.arenaFit;
  root.userData.casinoFit = form.userData.casinoFit;
  root.userData.design = {
    language: params.language, scenario: params.scenario, sanctuary: params.sanctuary,
    orientation: site.a * 180 / Math.PI, grade, cells: site.cells.map(({ label, area }) => ({ label, area })),
    rotation: request.form?.rotation ?? 0, boundary: request.form?.boundary ?? 'fit',
    panelModule: params.fabrication,
  };
  root.userData.shellStudy = type === 'imported' ? undefined : { ...ctx.shell, preset: type };
  root.userData.sitePlan = {
    palette: site.palette,
    encounterLinks: (ctx.socialLinks ?? []).map(({ mode, tiers, length }) => ({ mode, tiers, length })),
    courtyard: plan.basin ? { x: plan.basin.center.x, z: plan.basin.center.z, width: plan.basin.width,
      depth: plan.basin.depth, use: plan.basin.use, ring: plan.basin.ring.map((q) => [q.x, q.z]) } : undefined,
    paths: routes.map(({ tier, source, points, width, start, outlet, entry, failure, sourceJunction, outletJunction, terraceHeadroom,
      entrance, furniture, use, plazas, patinaCells, weatherShelters, pavement }) => ({
      tier, port: start.toArray(), endPort: outlet?.toArray(), points: points.map((q) => [q.x, q.z]),
      sourceJunction, outletJunction, pavement,
      entrance, furniture, use, plazas, patinaCells, weatherShelters, threshold: entry?.landing,
      terraceHeadroom,
      terraceRailJoins: entry?.railJoins?.map(({ point }) => point.toArray()),
      alternateLevel: entry?.alternateLevel, lift: Boolean(entry?.lift),
      profile: points.map((q) => q.y),
      mode: points.length ? 'built' : 'unfitted', width, program: entry?.program, landingOwner: entry?.owner, label: source.label, failure,
      landing: entry ? [entry.point.x, entry.point.z] : points.length ? [points.at(-1).x, points.at(-1).z] : null,
      height: entry?.point.y ?? points.at(-1)?.y ?? start.y,
    })),
    width: site.dimensions[0], depth: site.dimensions[1], name: site.cells.map(({ label }) => label).join(' / '),
    parcel: site.cells[0].ring, parcels: site.cells.map(({ ring }) => ring), district: site.survey ? type : null,
    origin: site.survey?.origin,
  };
  root.userData.buildMeasurements = routes.map((route) => ({
    tier: route.tier, length: route.length ?? 0,
    steepest: Math.max(route.steepest ?? 0, ...[route.branch, route.secondLobby].filter(Boolean).map((link) => routeMetrics(link).steepest)),
    sourceElevation: route.start.y, exitElevation: route.outlet?.y, clearance: route.terraceHeadroom ?? route.clearance ?? null,
    crossing: route.tunnel ? 'tunnel' : route.choice === 'elevated' ? 'elevated' : 'original',
    headroom: route.tunnel ? detail.headroom / 10 : null, failure: route.failure,
    requestedCrossing: route.choice, clearanceTarget: detail?.headroom / 10 || null,
    bearings: route.bearingStudy,
  }));
  if (request.form?.glazing === 'clear') applyMassingGlass(root);
  return root;
}
