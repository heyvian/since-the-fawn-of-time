import { ShapeUtils, Vector2 } from '../vendor/three.js';
import { networkFinish, routeDefaults, routeUseFor, sites, tiers, towerPrograms, networkPort } from '../connections.js';
import { surveyFor, surveyedGrade } from '../parcel-layout.js';
import { siteCells } from './cells.js';
import { beam, box, buffer, clamp, deck, group, horizontalDistance, lateral, mesh, mix, point, shellBearing, skin, solid, tangent } from './geometry.js';
import { branchAt, gradeProfile, inside, publicGradeLimit, routeMetrics, solveApproach, solveThrough, sweptCrossings } from './routes.js';
import { renderRouteProgramme } from './route-programme.js';
import { renderEncounterLinks } from './public-realm.js';
import { shellArch } from '../shell-study.js';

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
  const groundAllowance = (q) => cells.some(({ ring }) => inCell(q.x, q.z, ring));
  const overhang = iteration.form?.boundary === 'overhang';
  const envelopeAllowance = (q) => groundAllowance(q) || (overhang && q.y > pointAt.y + 4.0 &&
    cells.some(({ ring }) => distanceToCell(q, ring) < 5.5));
  const palette = iteration.form?.palette ?? 'maya';
  return { id, survey, cells, a, pose, grade: pointAt.y, dimensions, pointAt, groundAt, traces, palette,
    ports, outlets, groundAllowance, envelopeAllowance, overhang };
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
    for (const [key, tier] of Object.entries(source.tiers)) {
      const kind = tiers[key].label;
      mesh(root, buffer(tier.mesh.positions, tier.mesh.indices), networkFinish(site.palette, key), `${kind} network · sampled Maya deck`);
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
  return Math.min(route.width * 1.15, v);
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
        if (branch && !points.some((q) => q.distanceTo(branch.points[0]) < .025)) {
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
    routes.push({ tier, source, settings, use: routeUseFor(type, tier, settings), start, outlet: main ? outlet : null, points, width: approach?.width ?? options.width,
      through: Boolean(main), entry, branch, failure, tunnel, choice, nominal: source.width, ...routeMetrics({ points }) });
  }
  return routes;
}

function routeCanopy(parent, route) {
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
    if (i === first || i === last || (i - first) % 7 === 0) {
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

function deckContact(registered, end, direction, across, width) {
  const { positions, indices } = registered.mesh;
  const faces = [];
  const reach = width + 4;
  for (let i = 0; i < indices.length; i += 3) {
    const vertices = [0, 1, 2].map((j) => {
      const k = indices[i + j] * 3;
      return point(positions[k], positions[k + 1], positions[k + 2]);
    });
    if (vertices.every((v) => horizontalDistance(v, end) > reach) ||
      vertices.every((v) => Math.abs(v.y - end.y) > 1.7)) continue;
    faces.push(vertices);
  }
  function nearest(q) {
    let winner = end;
    let score = Infinity;
    function consider(p) {
      const delta = p.y - end.y;
      if (Math.abs(delta) > 1.7) return;
      const error = horizontalDistance(p, q) ** 2 + delta ** 2 * 1.4;
      if (error >= score) return;
      score = error;
      winner = p;
    }
    for (const [a, b, c] of faces) {
      const dx = b.x - a.x, dz = b.z - a.z;
      const ex = c.x - a.x, ez = c.z - a.z;
      const d = dx * ez - dz * ex;
      if (Math.abs(d) < 1e-9) continue;
      const u = ((q.x - a.x) * ez - (q.z - a.z) * ex) / d;
      const v = (dx * (q.z - a.z) - dz * (q.x - a.x)) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) consider(a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v));
      else {
        for (const [start, finish] of [[a, b], [b, c], [c, a]]) {
          const x = finish.x - start.x, z = finish.z - start.z;
          const run = x * x + z * z;
          if (!run) continue;
          const t = clamp(((q.x - start.x) * x + (q.z - start.z) * z) / run, 0, 1);
          consider(start.clone().lerp(finish, t));
        }
      }
    }
    return winner.clone().setY(winner.y + .016);
  }
  const setback = Math.max(1.6, width * .49);
  for (const [distance, spread] of [[setback, .59], [.8, .70], [0, .91], [-3.0, .83], [-5.4, .83]]) {
    const mouth = end.clone().addScaledVector(direction, -distance);
    const left = nearest(mouth.clone().addScaledVector(across, -width * spread));
    const right = nearest(mouth.clone().addScaledVector(across, width * spread));
    if (horizontalDistance(left, right) > width * .22 && right.clone().sub(left).dot(across) > width * .18) return [left, right];
  }
  return null;
}

function integratedDeck(parent, route, depth, finish, ctx) {
  const { points, source } = route;
  const last = points.length - 1;
  const section = ([a, b]) => [a, b, ...[1, .75, .5, .25, 0].map((u) => {
    const q = a.clone().lerp(b, u);
    return q.setY(q.y - depth * .63 - ctx.shell.gauge * .38
      - depth * .42 * ctx.shell.rise * shellArch(ctx.shell, 2 * u - 1));
  })];
  const rows = points.map((q, i) => {
    const across = lateral(points, i);
    const width = adjustedWidth(route, i / last);
    const begin = Math.max(0, 1 - i / 5);
    const end = route.through ? Math.max(0, 1 - (last - i) / 5) : 0;
    const pavement = q.clone().setY(q.y + (source.registered ? .019 * Math.max(begin, end) : 0));
    return section([pavement.clone().addScaledVector(across, -width / 2), pavement.clone().addScaledVector(across, width / 2)]);
  });
  if (source.registered) {
    const inside = points[Math.min(last, 2)].clone().sub(points[0]).setY(0).normalize();
    const mouth = deckContact(source.registered, route.start, inside, lateral(points, 0), adjustedWidth(route, 0));
    if (mouth) {
      const edge = mouth[0].clone().lerp(mouth[1], .5);
      const advance = edge.clone().sub(route.start).dot(inside);
      // Some survey vertices sit at the tip of the old pavement. Start the
      // new slab at its overlap with the existing deck, without doubling it.
      const overlap = advance > .25 ? points.findIndex((q) => q.clone().sub(route.start).dot(inside) > advance + .55) : 0;
      rows.splice(0, Math.min(Math.max(0, overlap), rows.length - 2), section(mouth));
      route.sourceJunction = mouth.map((q) => q.toArray());
    }
    if (route.through) {
      const inward = points[Math.max(0, last - 2)].clone().sub(points[last]).setY(0).normalize();
      const exit = deckContact(source.registered, route.outlet, inward, lateral(points, last), adjustedWidth(route, 1));
      if (exit) {
        const edge = exit[0].clone().lerp(exit[1], .5);
        const advance = edge.clone().sub(route.outlet).dot(inward);
        const overlap = advance > .25 ? rows.findLastIndex((row) => row[0].clone().lerp(row[1], .5)
          .sub(route.outlet).dot(inward) > advance + .55) : rows.length - 1;
        const cut = Math.max(2, overlap + 1);
        rows.splice(cut, rows.length - cut, section(exit));
        route.outletJunction = exit.map((q) => q.toArray());
      }
    }
  }
  solid(parent, rows, finish, route.through ? 'Public passage merged with the district decks' : 'Paved approach with surveyed deck junction');
}

function promenadeRails(parent, route, routes, ctx) {
  const { points } = route;
  const others = routes.flatMap((r) => r === route ? [r.branch].filter(Boolean) : [r, r.branch].filter(Boolean));
  for (const sign of [-1, 1]) {
    const sections = points.map((q, i) => {
      const width = adjustedWidth(route, i / (points.length - 1));
      const side = lateral(points, i).multiplyScalar(sign);
      return q.clone().addScaledVector(side, Math.max(.5, width / 2 - .14));
    });
    const safe = sections.map((q, i) => i > 3 && i < points.length - 4
      && q.y - ctx.groundAt(q.x, q.z) > .80
      && !ctx.obstacles.some(({ polygon, from, to }) => q.y + 1.12 > from && q.y < to && inside(q, polygon, -.16))
      && !others.some((path) => path.points.some((p) => Math.abs(p.y - q.y) < .35 && horizontalDistance(p, q) < path.width * .55 + .45)));
    const host = group(parent, 'Continuous pedestrian edge and guard');
    let span = 0;
    for (let i = 1; i < sections.length; i += 1) {
      if (!safe[i - 1] || !safe[i]) { span = 0; continue; }
      const a = sections[i - 1], b = sections[i];
      const head = (q) => q.clone().setY(q.y + 1.10);
      beam(host, head(a), head(b), .056, 'shade', '1.10 m promenade handrail', 5);
      if (!span || span > 2.30) {
        beam(host, a, head(a), .055, 'shade', 'Guard upright', 4);
        span = 0;
      }
      if (!safe[i + 1]) beam(host, b, head(b), .055, 'shade', 'Guard end post', 4);
      span += horizontalDistance(a, b);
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
    integratedDeck(host, route, depth, finish, ctx);
    if (route.branch) {
      const width = (t) => route.branch.width * mix(1.23, 1, Math.min(1, t * 5));
      // A shallow crown at the common paving seam keeps the two display skins
      // from occupying the same plane where the branch meets the main walk.
      const blend = route.branch.points.map((q, i) => q.clone().setY(q.y + Math.max(0, 1 - i / 5) * .026));
      deck(host, blend, width, depth, finish, 'Public branch to programme');
    }
    renderRouteProgramme(host, route, routes, ctx, (t) => adjustedWidth(route, t), finish);
    if (!route.tunnel) promenadeRails(host, route, routes, ctx);
    if (route.tunnel) lining(host, route, ctx.detail);
    else if (route.settings.mode === 'fabric') routeCanopy(host, route);
    if (!route.tunnel) {
      let length = 0;
      for (let i = 1; i < route.points.length - 1; i += 1) {
        const a = route.points[i - 1], q = route.points[i];
        length += horizontalDistance(a, q);
        if (length < (ctx.detail?.span ?? 8.5)) continue;
        length = 0;
        const base = ctx.groundAt(q.x, q.z) + .06;
        if (q.y - base < 1.15) continue;
        const clashes = routes.some((other) => other !== route && other.points.some((p) => p.y > base && p.y < q.y - .45
          && horizontalDistance(p, q) < other.width * .50 + .45));
        if (clashes) continue;
        shellBearing(host, q.clone().setY(base), q.clone().setY(q.y - depth * .60), tangent(route.points, i),
          (ctx.detail?.column ?? 58) / 100, ctx.shell, 'Flared path bearing to graded site');
      }
    }
    if (ctx.iteration.research?.patina > 0 && route.entry) {
      const q = route.entry.point;
      const seg = [q.clone().addScaledVector(route.entry.normal, -.20).setY(q.y + .012),
        q.clone().addScaledVector(route.entry.normal, .25 + ctx.iteration.research.patina / 130).setY(q.y + .012)];
      deck(host, seg, () => route.width * .81, .025, 'patina', 'Contact band at threshold');
    }
  }
}
