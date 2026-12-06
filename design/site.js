import { ShapeUtils, Vector2 } from '../vendor/three.js';
import { networkFinish, routeDefaults, routeUseFor, sites, tiers, towerPrograms, networkPort } from '../connections.js';
import { surveyFor, surveyedGrade } from '../parcel-layout.js';
import { siteCells } from './cells.js';
import { beam, box, buffer, clamp, deck, group, horizontalDistance, lateral, mesh, mix, point, skin, smooth, solid } from './geometry.js';
import { branchAt, gradeProfile, inside, publicGradeLimit, routeMetrics, solveApproach, solveThrough, sweptCrossings } from './routes.js';
import { arrivalForm, renderRouteProgramme } from './route-programme.js';
import { renderEncounterLinks } from './public-realm.js';
import { buildJunctionDeck, districtSurface, renderSurveySurface } from './deck-junctions.js';
import { guardBand, landingRailJoins, segmentedGuards } from './guard-bands.js';
import { fitRouteBearings } from './supports.js';
import { terraceUnderside } from './terrace-clearance.js';
import { printApplies } from './envelope.js';

export function inCell(x, z, ring, margin = 0) {
  let inRing = false;
  let edge = Infinity;
  for (let i = 0; i < ring.length; i += 1) {
    const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length];
    if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) inRing = !inRing;
    if (!margin) continue;
    const dx = c - a, dz = d - b;
    const t = clamp(((x - a) * dx + (z - b) * dz) / Math.max(.0001, dx * dx + dz * dz), 0, 1);
    edge = Math.min(edge, Math.hypot(x - a - dx * t, z - b - dz * t));
  }
  return inRing && (!margin || edge >= margin);
}

function distanceToCell(q, ring) {
  let nearest = Infinity;
  for (let i = 0; i < ring.length; i += 1) {
    const [x, z] = ring[i], [a, b] = ring[(i + 1) % ring.length];
    const dx = a - x, dz = b - z;
    const t = clamp(((q.x - x) * dx + (q.z - z) * dz) / Math.max(.0001, dx * dx + dz * dz), 0, 1);
    nearest = Math.min(nearest, Math.hypot(q.x - x - dx * t, q.z - z - dz * t));
  }
  return nearest;
}

function extent(rings) {
  const all = rings.flatMap(({ ring }) => ring);
  return [Math.max(...all.map(([x]) => x)) - Math.min(...all.map(([x]) => x)),
    Math.max(...all.map(([, z]) => z)) - Math.min(...all.map(([, z]) => z))];
}

export function createSite(type, iteration, params) {
  const id = sites[iteration.site] ? iteration.site : sites[type] ? type : 'junction';
  const survey = surveyFor(type);
  const cells = siteCells[type] ?? [{ label: 'Study parcel', center: [0, 0], ring: [
    [-params.width * .69, -params.depth * .76], [params.width * .69, -params.depth * .76],
    [params.width * .69, params.depth * .76], [-params.width * .69, params.depth * .76],
  ] }];
  const groundAt = (x, z) => surveyedGrade(survey, x, z);
  const main = cells[0];
  const pointAt = point(main.center[0], groundAt(...main.center), main.center[1]);
  const a = (survey?.angle ?? 0) + (iteration.form?.rotation ?? 0) * Math.PI / 180;
  const dimensions = extent(cells);
  const pose = (q, index = 0) => {
    const cell = cells[index] ?? main;
    const angle = type === 'casino' ? (cell.axis ?? survey?.angle ?? 0) + (iteration.form?.rotation ?? 0) * Math.PI / 180 : a;
    return point(q.x * Math.cos(angle) - q.z * Math.sin(angle) + cell.center[0], q.y,
      q.x * Math.sin(angle) + q.z * Math.cos(angle) + cell.center[1]);
  };
  const traces = Object.fromEntries(Object.entries(sites[id].traces).map(([key, trace]) => [key,
    { ...trace, registered: survey?.tiers[key] }]));
  const ports = Object.fromEntries(Object.entries(traces).map(([key, trace]) => [key, networkPort(trace, dimensions[0] * 1.15, dimensions[1] * 1.15)]));
  const outlets = Object.fromEntries(Object.entries(traces).map(([key, trace]) => [key, networkPort(trace, dimensions[0] * 1.15, dimensions[1] * 1.15, true)]));
  const groundAllowance = (q, margin = 0) => cells.some(({ ring }) => inCell(q.x, q.z, ring, margin));
  const overhang = iteration.form?.boundary === 'overhang';
  const envelopeAllowance = (q) => groundAllowance(q) || (overhang && q.y > pointAt.y + 4.0 &&
    cells.some(({ ring }) => distanceToCell(q, ring) < 5.5));
  const palette = iteration.form?.palette ?? 'maya';
  return { id, survey, cells, a, pose, grade: pointAt.y, dimensions, pointAt, groundAt, traces, palette,
    ports, outlets, groundAllowance, envelopeAllowance, overhang, districtSurface: districtSurface(survey) };
}

export function fitForm(site, params, prepare) {
  const margin = (site.survey ? .70 : .3) + Math.max(0, Number(params.ground) || 0) / 100 * .48;
  function check(plan) {
    return plan.footprints.every(({ ring, cell, upper }) => {
      const boundary = site.cells[cell] ?? site.cells[0];
      return ring.every((q, i) => {
        const next = ring[(i + 1) % ring.length];
        const mid = q.clone().lerp(next, .5);
        return [q, mid].every((p) => inCell(p.x, p.z, boundary.ring, margin)
          || (upper && site.overhang && site.envelopeAllowance(p)));
      });
    });
  }
  let plan = prepare(params);
  if (check(plan)) return { plan, params, fit: { scale: 1, width: params.width, depth: params.depth, limiting: false, setback: margin, parcel: site.dimensions } };
  let lo = 0.12;
  let hi = 1;
  let fitted = { ...params, width: params.width * lo, depth: params.depth * lo };
  plan = prepare(fitted);
  for (let i = 0; i < 11; i += 1) {
    const scale = (lo + hi) / 2;
    const candidate = { ...params, width: params.width * scale, depth: params.depth * scale };
    const layout = prepare(candidate);
    if (check(layout)) { lo = scale; plan = layout; fitted = candidate; }
    else hi = scale;
  }
  return { plan, params: fitted, fit: { scale: lo, width: fitted.width, depth: fitted.depth, limiting: true, setback: margin, parcel: site.dimensions, failed: !check(plan) } };
}

function face(parent, boundary, y, finish, name) {
  const vectors = boundary.map(([x, z]) => new Vector2(x, z));
  const indices = ShapeUtils.triangulateShape(vectors, []).flat();
  const positions = [];
  const midpoint = ([x, z], [a, b]) => [(x + a) / 2, (z + b) / 2];
  const span = Math.max(...extent([{ ring: boundary }]));
  const subdivisions = clamp(Math.ceil(Math.log2(span / 9)), 0, 4);
  function triangle(a, b, c, depth) {
    if (!depth) {
      for (const [x, z] of [a, b, c]) positions.push(x, y(x, z), z);
      return;
    }
    const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
    triangle(a, ab, ca, depth - 1);
    triangle(ab, b, bc, depth - 1);
    triangle(ca, bc, c, depth - 1);
    triangle(ab, bc, ca, depth - 1);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [boundary[indices[i]], boundary[indices[i + 1]], boundary[indices[i + 2]]];
    const winding = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    triangle(a, winding > 0 ? b : c, winding > 0 ? c : b, subdivisions);
  }
  return mesh(parent, buffer(positions, null), finish, name);
}

export function renderGround(parent, site) {
  const siteGround = group(parent, 'Registered cell ground');
  for (const { label, ring } of site.cells) {
    const grade = (x, z) => site.groundAt(x, z) + .10;
    face(siteGround, ring, grade, 'ground', label + ' · ground plane');
    const bounds = group(siteGround, label + ' · boundary');
    for (let i = 0; i < ring.length; i += 1) {
      const [x, z] = ring[i], [a, b] = ring[(i + 1) % ring.length];
      beam(bounds, point(x, grade(x, z) + .018, z), point(a, grade(a, b) + .018, b), .052, 'shade', 'Surveyed cell edge', 4);
    }
  }
}

export function renderContext(parent, site, tunnels = []) {
  const root = group(parent, 'Surrounding site');
  const source = site.survey;
  if (source) {
    const { extent, n } = source.terrain;
    const positions = [], indices = [];
    const size = n * 2 - 1;
    const step = 2 * extent / (size - 1);
    const cuts = tunnels.flatMap(({ openCuts, width }) => openCuts.map((station) => [station, width * .57]));
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        const x = row * step - extent, z = col * step - extent;
        const i = row * size + col;
        positions.push(x, site.groundAt(x, z) - .08, z);
        if (row && col && !cuts.some(([q, w]) => Math.hypot(x - step / 2 - q.x, z - step / 2 - q.z) < w + step * .40)) {
          indices.push(i, i - size, i - 1, i - 1, i - size, i - size - 1);
        }
      }
    }
    mesh(root, buffer(positions, indices), 'contextGround', 'Maya terrain · registered grade');
    for (const key of Object.keys(source.tiers)) {
      const kind = tiers[key].label;
      mesh(root, renderSurveySurface(source, key, site.joinedPaving?.[key]), networkFinish(site.palette, key), `${kind} network · sampled Maya deck`);
    }
    if (source.water.indices.length) mesh(root, buffer(source.water.positions, source.water.indices), 'river', 'Bow River');
  } else {
    box(root, point(0, -.96, 0), site.dimensions[0] * 2.6, .32, site.dimensions[1] * 2.6, 'contextGround', 'Study district terrain');
  }
  root.traverse((part) => {
    part.userData.previewContext = true;
    part.castShadow = false;
    part.receiveShadow = false;
  });
}

function gradeRoute(route, clearance, width, site) {
  const cover = site.detail.cover / 10 + Math.min(width * .265, 1.55) + .36;
  const values = gradeProfile(route, (q) => site.groundAt(q.x, q.z) - clearance - cover - .33);
  if (!values) return null;
  let low = 0, high = 0, start = null;
  for (const [i, q] of values.entries()) {
    if (q.y + clearance + cover >= site.groundAt(q.x, q.z)) start = null;
    else {
      start ??= i;
      if (i - start > high - low) { low = start; high = i; }
    }
  }
  if (high - low < 4 || routeMetrics({ points: values }).steepest > publicGradeLimit + 1e-5) return null;
  return { points: values, lo: low, hi: high, openCuts: values.filter((q, i) => (i < low || i > high) &&
    q.y < site.groundAt(q.x, q.z) - .2 && q.y > site.groundAt(q.x, q.z) - clearance) };
}

function adjustedWidth(route, t) {
  const atPort = mix(route.nominal, route.width, Math.min(1, t * 7));
  const v = route.through ? mix(atPort, route.nominal, Math.max(0, t * 7 - 6)) : atPort;
  const base = Math.min(route.width * 1.15, v);
  if (!route.landingShape) return base;
  const { length, spread } = route.landingShape;
  const q = route.points[Math.round(t * (route.points.length - 1))];
  const blend = smooth(clamp(1 - horizontalDistance(q, route.entry.point) / length, 0, 1));
  const collar = route.entry.deck ? 1 : smooth(clamp(horizontalDistance(q, route.entry.point) / 1.15, 0, 1));
  return base + spread * blend * collar;
}

function fitTowerArrival(link, route, ctx) {
  const { entry, points, width } = link;
  if (!entry || points.length < 3 || !(entry.deck || ['east', 'west'].includes(entry.owner))) return;
  const type = arrivalForm(entry, route.settings, route.use);
  const length = clamp(width * .82 + 1.4, 3.05, 7.2);
  const plate = entry.deck;
  if (!plate) entry.podium = ctx.terraceClearance.platform(entry.point.y);
  const clay = ['east', 'west'].includes(entry.owner) && printApplies(ctx.params, true) ? 'printBead' : 'path';
  const thickness = plate ? entry.point.y - terraceUnderside(plate.outer, ctx)[entry.index].y : .35 + ctx.shell.gauge * .52;
  const growth = { shell: .92, arch: .72, lobby: .52, colonnade: .60, terrace: 1, plain: .25 }[type];
  for (const scale of [1, .55, 0]) {
    const spread = Math.min(1.7, width * .31) * growth * scale;
    const fitting = { ...link, nominal: link === route ? route.nominal : width, through: false, landingShape: { length, spread, thickness, finish: clay } };
    const widthAt = (t) => adjustedWidth(fitting, t);
    if (scale && (ctx.terraceClearance.evaluate(points, widthAt, entry).avoid.length
      || sweptCrossings(points, widthAt, ctx.obstacles, entry.owner).length)) continue;
    link.landingShape = fitting.landingShape;
    if (plate) entry.railJoins = landingRailJoins(entry, widthAt(1), lateral(points, points.length - 1));
    if (link === route) route.entrance = type;
    return;
  }
}

export function layoutNetwork(type, iteration, ctx, plan) {
  const defaults = routeDefaults(ctx.id);
  const routes = [];
  for (const [tier, source] of Object.entries(ctx.traces)) {
    const settings = { ...defaults[tier], ...iteration.routes?.[tier] };
    const portalKey = type === 'tower' ? settings.program : tier;
    const regular = tier === 'low' && plan.publicAccess
      ? plan.publicAccess(routes.find((route) => route.tier === 'high')?.entry).entry
      : plan.targets[portalKey] ?? plan.targets[tier];
    const alternative = plan.arrivals?.[settings.landing]?.(tier, portalKey);
    let target = alternative ?? regular;
    if (settings.landing === 'ground') {
      const base = alternative ?? regular;
      const candidates = base?.candidates ?? (base ? [base] : []);
      target = { candidates: candidates.map((entry) => {
        const q = entry.point.clone().addScaledVector(entry.normal, 2.15 + Math.min(7, settings.width) * .52);
        q.y = ctx.groundAt(q.x, q.z) + .16;
        return { ...entry, point: q, owner: 'ground', label: 'Ground court' };
      }).filter(({ point: q }) => ctx.groundAllowance(q) || ctx.survey) };
    }
    const start = ctx.ports[tier];
    const outlet = ctx.outlets[tier];
    const detail = ctx.detail;
    const choice = detail?.crossings?.[tier] ?? 'original';
    const pattern = settings.pattern;
    const wantsThrough = choice === 'tunnel' || pattern === 'through' ||
      (tier === 'low' && ['arena', 'casino'].includes(type));
    const { encounter, threshold, flow } = ctx.iteration.research;
    const options = {
      width: tier === 'low' && type === 'arena' ? Math.min(settings.width + .75, ctx.params.passage) : settings.width,
      sweep: clamp((pattern === 'wrap' || pattern === 'spiral' ? 5.6 : 3.4) + (Math.abs(settings.sweep) + Math.abs(settings.turn ?? 0) * .35) / 18
        + (flow - 40) * .053, 1.4, 14),
      orbit: (pattern === 'spiral' ? 1.25 : pattern === 'wrap' ? .65 : 0) * (settings.turn ?? 0) / 100,
      signedSweep: settings.sweep / 65 * (.54 + flow / 86),
      threshold, encounter,
      preference: ctx.environment.preference, siteCenter: ctx.pointAt,
      groundAt: ctx.groundAt, mode: choice === 'elevated' || settings.mode === 'bridge' ? 'elevated' : settings.mode,
      followGrade: tier === 'low' && (type === 'tower' || type === 'casino')
        && choice === 'original' && settings.mode !== 'bridge',
      clearance: detail ? detail.headroom / 10 : 2.6, gradeBias: settings.gradeBias ?? 0,
      terraceClearance: ctx.terraceClearance,
      routeWidth: (width, through, t) => adjustedWidth({ nominal: source.width, width, through }, t),
    };
    // Approach rotation is a preference between real facade sockets, never a
    // post-fit bend or a movement of the network anchor.
    if (target?.candidates && settings.bearing) {
      const heading = settings.bearing * Math.PI / 180;
      const desired = target.candidates[0]?.normal ?? point(1, 0, 0);
      const direction = point(desired.x * Math.cos(heading) - desired.z * Math.sin(heading), 0,
        desired.x * Math.sin(heading) + desired.z * Math.cos(heading));
      target = { candidates: target.candidates.map((port) => ({ ...port, alignment: port.alignment + (1 - port.normal.dot(direction)) * 12 })) };
    }
    if (target?.candidates?.length === 0) target = null;
    let main;
    let branch;
    let failure;
    if (wantsThrough) {
      main = solveThrough(start, outlet, plan.obstacles, options, plan.court);
      if (!main) failure = 'The through alignment did not clear the massing; an exterior arrival was tested instead.';
      else if (target && (tier !== 'low' || type !== 'arena' || settings.landing !== 'auto')) {
        branch = branchAt(main, target, plan.obstacles, { ...options, width: Math.min(3.2, options.width) });
        if (branch && sweptCrossings(branch.points, () => branch.width, plan.obstacles, branch.entry.owner).length) branch = null;
        if (!branch && type === 'tower' && tier === 'low') {
          const narrow = { ...options, compact: true, width: Math.min(2.15, options.width) };
          const facing = main[Math.floor(main.length / 2)];
          const east = plan.otherLobby({ owner: 'west' }, facing);
          const both = { candidates: [...(target.candidates ?? [target]), ...east.candidates] };
          branch = branchAt(main, both, plan.obstacles, narrow, true);
          for (const port of [start, outlet]) {
            if (branch) break;
            const door = solveApproach(port, both, plan.obstacles, narrow);
            if (door && !sweptCrossings(door.points, () => door.width, plan.obstacles, door.entry.owner).length) branch = { ...door, networkPort: port };
          }
          if (!branch && plan.sharedLobby) branch = branchAt(main, plan.sharedLobby, plan.obstacles, narrow, true);
        }
        if (!branch) failure = 'The public through-way fits. The branch needs a longer run or a different landing with the 1:12 grade limit.';
      }
    }
    const approach = !main && target ? solveApproach(start, target, plan.obstacles, options) : null;
    if (!main && !approach) {
      routes.push({ tier, source, settings, start, outlet: wantsThrough ? outlet : null, points: [], width: options.width,
        failure: 'No clear route fit this landing with a 1:12 grade limit and level landings. Try a lower arrival or a longer route.' });
      continue;
    }
    const path = main ?? approach.points;
    let points = path;
    const profile = (t) => adjustedWidth({ nominal: source.width, width: approach?.width ?? options.width, through: !!main }, t);
    const collisions = sweptCrossings(path, profile, plan.obstacles, approach?.entry.owner);
    if (collisions.length) {
      routes.push({ tier, source, settings, start, outlet: main ? outlet : null, points: [], width: options.width,
        failure: 'A full-width deck would overlap the building here. The network port remains fixed; no clipping deck is drawn.' });
      continue;
    }
    let tunnel;
    if (main && choice === 'tunnel') {
      tunnel = gradeRoute(path, options.clearance, options.width, ctx);
      if (tunnel) {
        points = tunnel.points;
        if (branch && !branch.networkPort && !points.some((q) => q.distanceTo(branch.points[0]) < .025)) {
          branch = null;
          failure = 'The covered route meets both network ports. The surface programme branch needs a separate vertical connection.';
        }
      }
      else failure = 'Cover and ramp lengths did not fit at the locked elevations; the continuous surface route remains.';
    }
    const entry = approach?.entry ?? branch?.entry;
    if (entry) {
      entry.width = approach?.width ?? branch.width;
      entry.program = entry.label ?? (type === 'tower' ? towerPrograms[portalKey] : tier === 'high' ? 'Primary public threshold' : 'Secondary entrance');
      entry.tier = tier;
      entry.landing = settings.landing === 'auto'
        ? entry.owner === 'podium' ? 'balcony' : entry.owner ? 'interior' : 'ground' : settings.landing;
    }
    let secondLobby;
    if (tier === 'low' && plan.otherLobby && ['west', 'east'].includes(entry?.owner)) {
      const target = plan.otherLobby(entry, points[Math.floor(points.length / 2)]);
      const branchOptions = { ...options, compact: true, width: Math.min(2.65, options.width) };
      const narrow = { ...branchOptions, width: Math.min(1.95, options.width) };
      secondLobby = branchAt(points, target, plan.obstacles, branchOptions, true) ?? branchAt(points, target, plan.obstacles, narrow, true);
      if (!secondLobby) {
        const other = plan.otherLobby(entry, outlet);
        const arrival = solveApproach(outlet, other, plan.obstacles, branchOptions)
          ?? solveApproach(outlet, other, plan.obstacles, narrow);
        if (arrival && !sweptCrossings(arrival.points, () => arrival.width, plan.obstacles, arrival.entry.owner).length) {
          secondLobby = { ...arrival, networkPort: outlet };
        }
      }
      if (secondLobby) {
        Object.assign(secondLobby.entry, { width: secondLobby.width, tier, landing: 'interior', program: 'Residential lobby' });
      }
    }
    routes.push({ tier, source, settings, use: routeUseFor(type, tier, settings), start, outlet: main ? outlet : null, points, width: approach?.width ?? options.width,
      through: Boolean(main), entry, branch, secondLobby, failure, tunnel, choice, nominal: source.width, ...routeMetrics({ points }) });
  }
  if (ctx.terraceClearance) {
    for (const route of routes) {
      const parts = route.through ? [route, route.branch, route.secondLobby] : [route, route.secondLobby];
      for (const link of parts.filter((item) => item && !item.through)) fitTowerArrival(link, route, ctx);
      const checked = parts.filter((link) => link?.points.length && !link.tunnel).map((link) => {
        const actual = link === route ? route : { ...link, nominal: link.width, through: false };
        return ctx.terraceClearance.evaluate(link.points, (t) => adjustedWidth(actual, t), actual.through ? undefined : link.entry);
      });
      const minimum = Math.min(...checked.map(({ minimum }) => minimum));
      route.terraceHeadroom = Number.isFinite(minimum) ? minimum : null;
    }
  }
  return routes;
}

function routeCanopy(parent, route, ctx) {
  const { points, settings } = route;
  const first = Math.max(2, Math.floor(points.length * .20));
  const last = points.length - 2;
  if (last - first < 3) return;
  const frame = group(parent, 'Tensioned approach canopy');
  const rows = [];
  const tension = settings.tension / 100;
  for (let i = first; i <= last; i += 1) {
    const q = points[i];
    const across = lateral(points, i);
    const t = (i - first) / (last - first);
    const width = adjustedWidth(route, i / (points.length - 1));
    const gutter = 2.8 + Math.sin(t * Math.PI * 2) * .2 - (1 - tension) * .54 * Math.sin(Math.PI * t);
    const row = Array.from({ length: 11 }, (_, j) => {
      const s = j / 5 - 1;
      const camber = (settings.crown * .23 + settings.pressure * .016)
        * (1 - s * s) * (1 - settings.sag * .006 * Math.sin(t * Math.PI));
      return q.clone().addScaledVector(across, s * width * .56).setY(q.y + gutter + camber);
    });
    if ((route.landingShape && horizontalDistance(q, route.entry.point) < route.landingShape.length + .65)
      || (ctx.terraceClearance && !ctx.terraceClearance.structureClears(row, q.y, Math.max(...row.map((v) => v.y))))) {
      if (rows.length > 1) skin(frame, rows, 'sail', 'Tensioned path membrane');
      rows.length = 0;
      continue;
    }
    if (rows.length % 7 === 0 || i === last) {
      for (const edge of [row[0], row.at(-1)]) {
        beam(frame, edge.clone().setY(q.y - .23), edge, .17, 'shade', 'Fabric canopy mast', 6);
      }
    }
    rows.push(row);
  }
  skin(frame, rows, 'sail', 'Tensioned path membrane');
}

function lining(parent, route, detail) {
  const clear = detail.headroom / 10;
  const shell = group(parent, 'Recessed passage');
  const crossing = route.points.slice(route.tunnel.lo - 1, route.tunnel.hi + 2);
  const sections = crossing.map((q, i) => {
    const side = lateral(crossing, i);
    const section = [];
    for (const outer of [true, false]) {
      const radius = route.width * .50 + (outer ? .32 : 0);
      const series = Array.from({ length: 13 }, (_, j) => {
        const t = j / 12 * Math.PI;
        return q.clone().addScaledVector(side, radius * Math.cos(t))
          .setY(q.y + clear + Math.sin(t) * Math.min(radius * .53, 1.55) + (outer ? .28 : 0));
      });
      const left = q.clone().addScaledVector(side, radius).setY(q.y - .24);
      const right = q.clone().addScaledVector(side, -radius).setY(q.y - .24);
      section.push(...(outer ? [left, ...series, right] : [right, ...series.reverse(), left]));
    }
    return section;
  });
  solid(shell, sections, 'clay', 'Arched tunnel lining');
}

function promenadeRails(parent, route, routes, ctx) {
  const { points } = route;
  const others = routes.flatMap((r) => (r === route ? [r.branch, r.secondLobby] : [r, r.branch, r.secondLobby]).filter(Boolean));
  for (const sign of [-1, 1]) {
    const join = route.entry?.railJoins?.find((end) => end.sign === sign);
    const sections = points.map((q, i) => {
      const width = adjustedWidth(route, i / (points.length - 1));
      const side = lateral(points, i).multiplyScalar(sign);
      const edge = q.clone().addScaledVector(side, Math.max(.5, width / 2 - .14));
      if (!join) return edge;
      const distance = horizontalDistance(q, route.entry.point);
      const mix = smooth(clamp(1 - distance / 1.65, 0, 1));
      return edge.lerp(join.point.clone().add(q.clone().sub(route.entry.point)), mix);
    });
    const safe = sections.map((q, i) => {
      const cap = sections[Math.min(i + 1, sections.length - 1)];
      const crosses = [q, q.clone().lerp(cap, .5), cap, points[i]].some((p) => {
        const lane = ctx.districtSurface(p, 1.45);
        return lane && lane.y > p.y - .50;
      });
      return i > 3 && (join || i < points.length - 4) && q.y - ctx.groundAt(q.x, q.z) > .80 && !crosses
        && !ctx.obstacles.some(({ polygon, from, to }) => q.y + 1.12 > from && q.y < to && inside(q, polygon, -.16))
        && !others.some((path) => path.points.some((p) => Math.abs(p.y - q.y) < .35 && horizontalDistance(p, q) < path.width * .55 + .45));
    });
    if (join) {
      safe[safe.length - 1] = true;
      if (horizontalDistance(sections.at(-2), join.point) < 1.8) safe[safe.length - 2] = true;
    }
    segmentedGuards(parent, sections, safe, ctx.params);
  }
}

function junctionRails(parent, { loops, sides }, route, branches, ctx) {
  const gates = [route.through ? null : route.entry, ...branches.map((branch) => branch.entry)].filter(Boolean);
  const joins = gates.flatMap((entry) => entry.railJoins ?? []);
  const mouths = branches.flatMap(({ points, width }) => points.slice(0, -1).flatMap((a, i) => {
    if (horizontalDistance(a, points[0]) > route.width / 2 + width + 2) return [];
    const b = points[i + 1];
    const axis = b.clone().sub(a).setY(0);
    return [{ a, b, axis, width }];
  }));
  const crossesMouth = (q, outward) => mouths.some(({ a, b, axis, width }) => {
    if (Math.abs(axis.dot(outward)) < .24 * axis.length()) return false;
    const t = clamp(q.clone().sub(a).setY(0).dot(axis) / Math.max(1e-8, axis.lengthSq()), 0, 1);
    const onApproach = a.clone().lerp(b, t);
    return Math.abs(q.y - onApproach.y) < 1.2 && horizontalDistance(q, onApproach) < width / 2 - .08;
  });
  const atJoin = (q) => joins.find(({ point }) => q.distanceTo(point) < .40)?.point ?? q;
  const nearEntrance = (q, outward, entry) => {
    const local = q.clone().sub(entry.point);
    return Math.abs(local.y) < .22 && Math.abs(local.dot(entry.normal)) < (entry.deck ? 1.25 : .40)
      && Math.abs(local.dot(entry.tangent)) < entry.width / 2 + .30 && outward.dot(entry.normal) < -.24;
  };
  const host = group(parent, 'Guard along the joined walkway perimeter');
  for (const loop of loops) {
    const edges = loop.flatMap((a, i) => {
      const b = loop[(i + 1) % loop.length];
      const outward = point(a.z - b.z, 0, b.x - a.x).normalize();
      const count = Math.ceil(horizontalDistance(a, b) / .72);
      return Array.from({ length: count }, (_, j) => {
        const start = a.clone().lerp(b, j / count);
        const end = a.clone().lerp(b, (j + 1) / count);
        const mid = start.clone().lerp(end, .5);
        // Clip edges along a survey seam are inside the public walk. Only the
        // sweep sides own an exposed guard edge.
        const alongSide = sides.some(([a, b]) => {
          const axis = b.clone().sub(a).setY(0);
          if (Math.abs(axis.dot(outward)) > axis.length() * .16) return false;
          const t = clamp(mid.clone().sub(a).setY(0).dot(axis) / Math.max(1e-8, axis.lengthSq()), 0, 1);
          return horizontalDistance(mid, a.clone().lerp(b, t)) < .035;
        });
        const district = [.18, .72].every((distance) =>
          ctx.districtSurface(mid.clone().addScaledVector(outward, distance), .18 + distance * .08));
        const across = mid.clone().addScaledVector(outward, .12);
        const opening = crossesMouth(mid, outward) || gates.some((entry) => nearEntrance(mid, outward, entry));
        const obstructed = ctx.obstacles.some(({ polygon, from, to }) => mid.y + 1.12 > from
          && mid.y < to && inside(mid, polygon, -.16));
        const exposed = alongSide && !opening && !obstructed && mid.y - ctx.groundAt(mid.x, mid.z) > .80;
        return { start, end, exposed, guard: exposed && !district && !route.walkSurface(across, .48) };
      });
    });
    // A short survey mismatch between two guards cannot serve as a route opening.
    const firstGuard = edges.findIndex(({ guard }) => guard);
    if (firstGuard < 0) continue;
    let gap = [];
    for (let i = 1; i <= edges.length; i += 1) {
      const edge = edges[(firstGuard + i) % edges.length];
      if (!edge.guard) { gap.push(edge); continue; }
      if (gap.every(({ exposed }) => exposed)
        && gap.reduce((length, { start, end }) => length + horizontalDistance(start, end), 0) < .70) {
        for (const part of gap) part.guard = true;
      }
      gap = [];
    }
    const opening = edges.findIndex(({ guard }) => !guard);
    let stations = [];
    const append = (q) => {
      if (!stations.length || horizontalDistance(stations.at(-1), q) >= .09) stations.push(q);
    };
    const flush = () => {
      guardBand(host, stations, ctx.params);
      stations = [];
    };
    if (opening < 0) {
      for (const { start } of edges) append(start);
      if (stations.length > 2 && horizontalDistance(stations.at(-1), stations[0]) < .09) stations.pop();
      guardBand(host, stations, ctx.params, true);
      continue;
    }
    for (let i = 1; i <= edges.length; i += 1) {
      const { start, end, guard } = edges[(opening + i) % edges.length];
      if (!guard) { flush(); continue; }
      if (!stations.length) append(atJoin(start));
      append(end);
      if (!edges[(opening + i + 1) % edges.length].guard) {
        const terminal = atJoin(end);
        if (stations.length > 1 && horizontalDistance(stations.at(-2), terminal) < .09) stations.pop();
        if (stations.length && horizontalDistance(stations.at(-1), terminal) < .09) stations[stations.length - 1] = terminal;
        else append(terminal);
      }
    }
  }
}

export function renderNetwork(parent, routes, ctx) {
  const root = group(parent, 'Fixed site routes and thresholds');
  ctx.socialLinks = renderEncounterLinks(root, routes, ctx, (tier) => networkFinish(ctx.palette, tier));
  for (const route of routes) {
    if (!route.points.length) continue;
    const host = group(root, `${tiers[route.tier].label} · ${route.source.label}`);
    const depth = ctx.detail ? ctx.detail.depth / 100 : .31;
    const finish = networkFinish(ctx.palette, route.tier);
    if (route.landingShape && route.entry.solidBay === false) route.landingShape.finish = 'path';
    const branches = [route.branch, route.secondLobby].filter(Boolean).map((link) => {
      if (link.landingShape && link.entry.solidBay === false) link.landingShape.finish = 'path';
      const profile = { ...link, nominal: link.width, through: false };
      const joined = !link.networkPort && !route.tunnel
        && route.points[link.startIndex]?.distanceTo(link.points[0]) < .025;
      const widthAt = (t) => adjustedWidth(profile, t) + (joined ? link.width * .23 * (1 - Math.min(1, t * 5)) : 0);
      const paving = { ...link, tier: route.tier, source: route.source, start: link.points[0] };
      return { link, route: paving, widthAt, joined };
    });
    const joined = branches.filter((branch) => branch.joined);
    const perimeter = buildJunctionDeck(host, route, (t) => adjustedWidth(route, t), depth, finish, ctx, joined);
    for (const { link, route: paving, widthAt, joined } of branches) {
      const branch = group(host, link === route.secondLobby ? 'Low network access to the second lobby' : 'Public branch to programme');
      if (!joined) buildJunctionDeck(branch, paving, widthAt, depth, finish, ctx);
      link.walkSurface = paving.walkSurface;
      if (link === route.secondLobby || link.landingShape) {
        const approach = { ...route, ...link, outlet: null, tunnel: null, through: false, nominal: link.width };
        if (!joined) promenadeRails(branch, approach, routes.filter((item) => item !== route), ctx);
        fitRouteBearings(branch, approach, ctx, depth);
      }
    }
    renderRouteProgramme(host, route, routes, ctx, (t) => adjustedWidth(route, t), finish);
    if (joined.length) {
      ctx.joinedPaving ??= {};
      ctx.joinedPaving[route.tier] = perimeter.paving;
      junctionRails(host, perimeter, route, joined.map(({ route }) => route), ctx);
    }
    else if (!route.tunnel) promenadeRails(host, route, routes, ctx);
    if (route.tunnel) lining(host, route, ctx.detail);
    else if (route.settings.mode === 'fabric') routeCanopy(host, route, ctx);
    if (!route.tunnel) fitRouteBearings(host, route, ctx, depth);
    if (ctx.iteration.research?.patina > 0 && route.entry && !route.landingShape && !route.branch?.landingShape) {
      const q = route.entry.point;
      const seg = [q.clone().addScaledVector(route.entry.normal, -.20).setY(q.y + .012),
        q.clone().addScaledVector(route.entry.normal, .25 + ctx.iteration.research.patina / 130).setY(q.y + .012)];
      deck(host, seg, () => route.width * .81, .025, 'patina', 'Contact band at threshold');
    }
  }
}
