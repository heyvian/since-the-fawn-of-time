import { BufferGeometry, Float32BufferAttribute } from '../vendor/three.js';
import { courtyardPrograms, towerLinkDefaults } from '../connections.js';
import { languages } from './precedents.js';
import { buildGallery, fitGallery, galleryOpeningWidth } from './bridges.js';
import { area, atHeight, beam, box, buffer, center, clamp, cubic, deck, group, horizontalDistance, lateral, mesh, mix, point, skin, smooth, solid, tau } from './geometry.js';
import { fitPortal, portalBreaks, portalPoint, portalSpan } from './portals.js';
import { hull, makeLanding } from './routes.js';

function ringProfile({ width, depth, y, t = 0, p, dx = 0, dz = 0, angle = 0, reverse = 1, lift = 0, scale = 1 }) {
  const form = languages[p.language] ?? languages.ribbon;
  const ease = mix(form.exponent * 1.15, form.exponent * .93, p.fluidity / 100);
  const count = form.faceting > .6 ? 24 : 56;
  const twist = angle + reverse * (p.twist / 100 - .32) * .66 * smooth(t);
  const lobes = .05 + p.lobe / 100 * (p.language === 'porous' ? .15 : .10);
  const exponent = clamp(ease, .38, .98);
  const rise = Math.sin(t * Math.PI) * (p.lean - 35) / 100;
  return Array.from({ length: count }, (_, i) => {
    const a = i / count * tau;
    const c = Math.cos(a), s = Math.sin(a);
    const flare = 1 + lobes * (Math.cos(3 * a - .55 - t * 1.3) * .73 + Math.sin(2 * a + t) * .27);
    const x = Math.sign(c) * Math.abs(c) ** exponent * width * .5 * flare * scale;
    const z = Math.sign(s) * Math.abs(s) ** exponent * depth * .5 * flare * scale;
    return point(x * Math.cos(twist) - z * Math.sin(twist) + dx + rise * width * .18 * reverse,
      y + lift * (.67 * Math.sin(a - .54) + .33 * Math.cos(2 * a + twist)),
      x * Math.sin(twist) + z * Math.cos(twist) + dz + rise * depth * .30);
  });
}

function transform(ring, pose, cell = 0) {
  return ring.map((q) => pose(q, cell));
}

function inward(ring, factor) {
  const c = center(ring);
  return ring.map((q) => c.clone().lerp(q, factor).setY(q.y));
}

function entries(ring, key, width, target) {
  const origin = center(ring);
  const approach = target.clone().sub(origin).setY(0).normalize();
  return {
    candidates: ring.map((_, index) => makeLanding(ring, index, ring[0].y, width, key))
      .map((port) => ({ ...port, alignment: (1 - port.normal.dot(approach)) * 10 }))
      .filter((port) => port.normal.dot(approach) > .16)
      .sort((a, b) => a.alignment - b.alignment).filter((_, i) => i % 2 === 0).slice(0, 13),
  };
}

function facadeBatch(parent, body, doors, solarPanels, p) {
  const apertures = doors.filter(({ owner }) => owner === body.key);
  // Keep cladding and glass on a common face where the enclosure joins a cut.
  const sealed = apertures.some(({ portal }) => portal);
  const shell = group(parent, 'Continuous envelope');
  const glass = group(parent, sealed ? 'Flush glazing' : 'Recessed glazing');
  const structure = group(parent, 'Envelope seams and structure');
  const layers = body.rings;
  const count = layers[0].length;
  const surface = [[], []];
  const faces = [[], []];
  const centers = layers.map(center);
  const wraps = p.language === 'folded' ? .12 : .19;
  function add(quad, type) {
    const offset = surface[type].length / 3;
    surface[type].push(...quad.flatMap((q) => q.toArray()));
    faces[type].push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
  }
  for (let floor = 0; floor < layers.length - 1; floor += 1) {
    const t = floor / (layers.length - 1);
    const row = layers[floor];
    const next = layers[floor + 1];
    const entries = apertures.filter((door) => Math.abs(door.point.y - row[0].y) < .14);
    const openings = entries.flatMap(({ portal }) => portal ? [portal] : []);
    for (let j = 0; j < count; j += 1) {
      const k = (j + 1) % count;
      const mid = row[j].clone().lerp(row[k], .5);
      const cleared = entries.some((door) => !door.portal && horizontalDistance(door.point, mid) < door.width * .65);
      if (cleared) continue;
      const az = j / count;
      const seam = (p.gesture / 100 - .42) * smooth(t) * (body.side ?? 1) * .57;
      const pulse = Math.sin((az + seam) * tau * (p.language === 'porous' ? 3 : 2) - .70);
      const cladding = pulse > (p.language === 'folded' ? .12 : .45 - wraps * mix(.1, .9, p.lobe / 100));
      const factor = sealed ? 1 : cladding ? 1.008 : .976;
      const quad = [centers[floor].clone().lerp(row[j], factor), centers[floor + 1].clone().lerp(next[j], factor),
        centers[floor + 1].clone().lerp(next[k], factor), centers[floor].clone().lerp(row[k], factor)];
      const cuts = openings.flatMap((portal) => {
        const span = portalSpan(portal, j);
        return span ? [{ span, head: portal.head / body.pitch }] : [];
      });
      if (cuts.length) {
        const [a, b, c, d] = quad;
        const stops = [...new Set([0, ...cuts.flatMap(({ span }) => span), 1])].sort((x, y) => x - y);
        for (let i = 1; i < stops.length; i += 1) {
          const lo = stops[i - 1], hi = stops[i];
          const mid = (lo + hi) * .5;
          const head = Math.max(0, ...cuts.filter(({ span }) => mid > span[0] && mid < span[1]).map((cut) => cut.head));
          const low = a.clone().lerp(d, lo), high = a.clone().lerp(d, hi);
          const topLow = b.clone().lerp(c, lo), topHigh = b.clone().lerp(c, hi);
          add([low.lerp(topLow, head), topLow, topHigh, high.lerp(topHigh, head)], cladding ? 0 : 1);
        }
        continue;
      }
      add(quad, cladding ? 0 : 1);
      if (!cladding) {
        const normal = point(-row[k].z + row[j].z, 0, row[k].x - row[j].x).normalize().negate();
        const usedWidth = horizontalDistance(row[j], row[k]);
        if (usedWidth > .10) solarPanels.push({ corners: quad, normal, width: usedWidth, phase: j });
      }
      if (floor % (body.rings.length > 16 ? 3 : 1) === 0 && j % (p.fabrication > 65 ? 3 : 6) === 0) {
        const stop = Math.min(body.rings.length - 1, floor + (body.rings.length > 16 ? 3 : 1));
        const a = centers[floor].clone().lerp(row[j], .997);
        const b = centers[stop].clone().lerp(layers[stop][j], .997);
        beam(structure, a, b, cladding ? .18 : .105, cladding ? 'edge' : 'shade', cladding ? 'Shell panel seam' : 'Glazing mullion', 4);
      }
    }
  }
  if (faces[0].length) mesh(shell, buffer(surface[0], faces[0]), 'clay', 'Flowing façade panels');
  if (faces[1].length) mesh(glass, buffer(surface[1], faces[1]), 'glass', sealed ? 'Flush façade glazing' : 'Glazing recessed behind the skin');
  for (const port of apertures) {
    if (port.portal) {
      if (!port.gallery) renderEntryClosure(parent, port.portal);
      continue;
    }
    const portal = group(parent, port.gallery ? 'Sky gallery thresholds' : 'Program entrance');
    const corners = [-1, 1].map((sign) => port.point.clone().addScaledVector(port.tangent, sign * port.width * .57));
    const high = Math.min(body.pitch * .88, 3.5);
    for (const corner of corners) {
      beam(portal, corner, corner.clone().setY(corner.y + high), .26, 'shade', 'Portal jamb', 4);
    }
    beam(portal, corners[0].clone().setY(corners[0].y + high), corners[1].clone().setY(corners[1].y + high),
      .34, 'clay', 'Portal header', 4);
  }
}

function renderEntryClosure(parent, portal) {
  const entrance = group(parent, 'Sealed entrance');
  const stations = [0, ...portalBreaks(portal), 1];
  const sections = stations.map((t) => [
    portalPoint(portal, t, 0), portalPoint(portal, t, portal.head),
    portalPoint(portal, t, portal.head, .16), portalPoint(portal, t, 0, .16),
  ]);
  solid(entrance, sections, 'glass', 'Glazed entrance doors and sidelights');
  solid(entrance, stations.map((t) => [
    portalPoint(portal, t, -.18, -.06), portalPoint(portal, t, 0, -.06),
    portalPoint(portal, t, 0, .65), portalPoint(portal, t, -.18, .65),
  ]), 'path', 'Flush entrance threshold');
  const doorHalf = Math.min(.29, 1.1 / portal.width);
  for (const fraction of [.5 - doorHalf, .5, .5 + doorHalf]) {
    beam(entrance, portalPoint(portal, fraction, 0, -.014), portalPoint(portal, fraction, portal.head, -.014),
      .09, 'shade', 'Entrance mullion', 4);
  }
}

function floors(parent, body, p, detailing) {
  const host = group(parent, 'Level floor plates');
  for (const [i, ring] of body.rings.entries()) {
    const slab = inward(ring, i === body.rings.length - 1 ? .996 : .96);
    solid(host, [atHeight(slab, slab[0].y - (detailing?.depth ?? 28) / 100), slab],
      i === body.rings.length - 1 ? 'path' : 'edge', i === body.rings.length - 1 ? 'Roof terrace' : 'Floor slab');
    if (detailing && detailing.system !== 'off' && i < body.rings.length - 1) {
      const structural = group(host, 'Columns tied to level slabs');
      for (let j = 2; j < ring.length; j += Math.max(5, Math.round(detailing.span / 1.6))) {
        const a = center(ring).lerp(ring[j], .68);
        const b = a.clone().setY(body.rings[i + 1][0].y);
        beam(structural, a, b, detailing.column / 100, 'shade', 'Gravity frame', 4);
      }
    }
  }
}

function baseToGrade(parent, ring, ctx) {
  const lower = ring.map((q) => q.clone().setY(Math.min(q.y - .26, ctx.groundAt(q.x, q.z) - .13)));
  const top = atHeight(ring, ring[0].y - .23);
  skin(parent, [lower, top], 'shade', 'Scribed foundation at site grade', { wrap: true });
}

function volumeObstacle(body, from = 0, to = body.rings.length - 1) {
  const first = body.rings[from];
  const last = body.rings[to];
  const subset = body.rings.slice(from, to + 1);
  return {
    key: body.key, from: first[0].y - .35, to: last[0].y + .02,
    polygon: hull(subset.flat().filter((_, index) => index % 2 === 0)),
  };
}

function towerPlan(p, ctx) {
  const g = ctx.grade + .24;
  const pitch = p.towerPitch / 10;
  const taller = Math.max(9, Math.floor((p.height - g) / pitch));
  const short = Math.max(6, Math.round(taller * (1 - p.asymmetry / 100 * .55)));
  const plazaLevel = ctx.terrace(g, pitch, p.podiumLevels, short - 3);
  const terraceIndex = Math.round((plazaLevel - g) / pitch);
  const pair = [short, taller].map((count, i) => {
    const side = i ? 1 : -1;
    const ratio = i ? 1 : .93;
    const rings = Array.from({ length: count + 1 }, (_, floor) => {
      const t = floor / count;
      const base = 1 + p.flare / 100 * .52 * (1 - t) ** 3;
      const waist = 1 - t * (.22 + p.gesture / 100 * .21) - .14 * Math.sin(Math.PI * t);
      const offset = p.width * (.175 + p.gap / 100 * .097);
      const wind = ctx.environment.windLocal;
      const shelter = p.sanctuary === 'sheltered' ? 1 : p.sanctuary === 'vented' ? -1 : 0;
      const windStep = side * shelter * ctx.environment.windWeight * (1 - t) ** 2;
      return transform(ringProfile({ width: p.width * .327 * ratio, depth: p.depth * (.49 + i * .044), y: g + floor * pitch, t, p, reverse: side,
        dx: side * (offset + t * p.width * .097) + wind.x * windStep * p.width * .13,
        dz: p.depth * (.069 + .09 * t) * side + wind.z * windStep * p.depth * .24,
        angle: side * (.12 + p.twist / 510) + ctx.environment.windYaw * (1 - t) ** 2,
        scale: base * waist }), ctx.pose);
    });
    return { key: i ? 'east' : 'west', title: i ? 'East tower' : 'West tower', rings, pitch, side };
  });
  const sky = { ...towerLinkDefaults.sky, perimeter: 82, ...ctx.iteration.connections?.sky };
  const roof = { ...towerLinkDefaults.roof, perimeter: 85, ...ctx.iteration.connections?.roof };
  const bridges = [];
  const preferred = clamp(Math.round(short * sky.level / 100), terraceIndex + 1, short - 1);
  const separation = Math.max(1, Math.round(short * sky.spacing / 100), Math.ceil((3.8 + sky.crown * .46) / pitch));
  const levels = Array.from({ length: Math.max(0, short - terraceIndex - 1) }, (_, i) => terraceIndex + 1 + i)
    .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
  function bridge(floor, settings, type) {
    const gallery = fitGallery(pair[0].rings[floor], pair[1].rings[floor], settings);
    if (!gallery) return;
    gallery.start.owner = 'west';
    gallery.end.owner = 'east';
    for (const [i, entry] of [gallery.start, gallery.end].entries()) {
      entry.width = galleryOpeningWidth(gallery);
      entry.gallery = true;
      entry.portal = fitPortal(pair[i], entry, floor, entry.width);
    }
    bridges.push({ gallery, floor, settings, type });
  }
  for (const floor of levels) {
    if (sky.mode === 'off' || bridges.length >= sky.count) break;
    if (bridges.some((span) => Math.abs(floor - span.floor) < separation)) continue;
    bridge(floor, sky, 'sky');
  }
  if (roof.mode !== 'off') bridge(short, roof, 'roof');
  const market = pair[0].rings[terraceIndex];
  const amenities = pair[1].rings[Math.max(1, terraceIndex - 1)];
  const targets = {
    commercial: entries(market, 'west', 5.9, ctx.ports.high),
    amenities: entries(amenities, 'east', 5.5, ctx.ports.moderate),
    residential: entries(pair[0].rings[0], 'west', 4.1, ctx.ports.low),
  };
  const obstacles = pair.flatMap((body) => [[0, 2], [2, 4], [4, 6]].map(([a, b]) =>
    volumeObstacle(body, Math.min(a, body.rings.length - 1), Math.min(b, body.rings.length - 1))));
  const court = ctx.pose(point(0, g, p.depth * .06));
  return { pair, bridges, obstacles, targets, terraceIndex, plazaLevel, pitch, court, requested: sky.mode === 'off' ? 0 : sky.count, roofRequested: roof.mode !== 'off',
    footprints: pair.flatMap((body) => body.rings.map((ring, i) => ({ cell: 0, ring, upper: i > 0 }))) };
}

function podiumProgram(parent, p, ctx, plan, doors) {
  const high = doors.find(({ program }) => program === 'commercial') ?? plan.targets.commercial.candidates[0];
  const low = doors.find(({ program }) => program === 'residential') ?? plan.targets.residential.candidates[0];
  if (!high || !low) return;
  const program = group(parent, 'Elevated public terrace');
  const weather = group(program, 'Sheltered market and workshop bays');
  const walk = group(program, 'Continuous public walk');
  const canopy = group(program, 'Terrace roof');
  const portals = group(program, 'Residential lobby address');
  const run = Math.min(p.depth * .43, p.rooms * 2.3);
  const side = high.tangent.clone();
  const out = high.normal.clone();
  const bay = run / p.rooms;
  const endpoint = high.point.clone().addScaledVector(side, run * .86);
  const start = high.point.clone().addScaledVector(side, -run * .12);
  const outer = cubic(start.clone().addScaledVector(out, .55), start.clone().lerp(endpoint, .28).addScaledVector(out, 1.4),
    endpoint.clone().addScaledVector(out, 1.35), endpoint.clone().addScaledVector(out, .46), 24);
  deck(walk, outer, () => 3.0, .30, 'path', 'Public walk at arrival level');
  const hood = p.sanctuary === 'sheltered' ? 3.45 : 2.92;
  const roof = outer.map((q, i) => {
    const t = i / (outer.length - 1);
    return [q.clone().addScaledVector(out, -1.55).setY(q.y + hood - .32),
      q.clone().setY(q.y + hood + Math.sin(t * Math.PI) * .52),
      q.clone().addScaledVector(out, 2.27).setY(q.y + hood - .61)];
  });
  skin(canopy, roof, 'edge', 'Folded terrace canopy');
  for (let i = 0; i < p.rooms; i += 1) {
    const offset = (i + .5) * bay - run * .12;
    const q = high.point.clone().addScaledVector(side, offset).addScaledVector(out, -1.03);
    const use = p.scenario === 'closed' ? 'Secured bay' : p.scenario === 'workshop' ? 'Workshop' : 'Market stall';
    const room = group(weather, `${use} ${i + 1}`);
    for (const sign of [-1, 1]) {
      const jamb = q.clone().addScaledVector(side, bay * sign * .46);
      beam(room, jamb, jamb.clone().setY(jamb.y + 2.7), .16, 'shade', 'Reusable bay frame', 4);
    }
    if (p.scenario === 'closed') {
      const closure = box(room, q.clone().setY(q.y + 1.31), bay * .89, 2.62, .14, 'shade', 'Independent shutter');
      closure.rotation.y = Math.atan2(out.x, out.z);
    } else {
      const bench = box(room, q.clone().addScaledVector(out, -.27).setY(q.y + .46), bay * .68, .92, .63,
        p.scenario === 'workshop' ? 'clay' : 'patina', p.scenario === 'workshop' ? 'Work surface' : 'Market counter');
      bench.rotation.y = Math.atan2(out.x, out.z);
    }
  }
  const threshold = low.point.clone().addScaledVector(low.normal, -mix(.18, 1.55, p.recess / 100));
  const lender = box(portals, threshold.clone().setY(low.point.y - .10), 2.8, .20, 2.65, 'patina', 'Daily lobby paving');
  lender.rotation.y = Math.atan2(low.normal.x, low.normal.z);
  return {
    from: outer[Math.min(outer.length - 1, 10)].clone().addScaledVector(out, 1.28).setY(high.point.y + 1.64),
    to: threshold.clone().lerp(high.point, .72).setY(high.point.y + 1.4),
  };
}

function courtyard(parent, ctx, plan) {
  const { point: c, width, depth } = ctx.court;
  const mode = ctx.iteration.courtyard?.use ?? 'terrace';
  const deckRing = transform(ringProfile({ width, depth, y: c.y, p: ctx.params, scale: .95 }), (q) => q.add(c.clone().setY(0)));
  const finish = mode === 'pool' ? 'water' : mode === 'rink' ? 'ice' : mode === 'garden' ? 'green' : 'path';
  const host = group(parent, courtyardPrograms[mode]);
  solid(host, [atHeight(deckRing, c.y - .14), deckRing], finish, 'Seasonal surface');
  if (mode === 'rink' || mode === 'pool') {
    const h = mode === 'rink' ? .70 : .34;
    skin(host, [deckRing, atHeight(deckRing, c.y + h)], 'edge', mode === 'rink' ? 'Rink edge' : 'Pool coping', { wrap: true });
  }
}

function renderTower(parent, p, ctx, plan, doors, solarPanels) {
  const root = group(parent, 'Twin towers');
  const all = [...doors, ...plan.bridges.flatMap(({ gallery }) => [gallery.start, gallery.end])];
  for (const body of plan.pair) {
    for (const door of doors.filter(({ owner, gallery }) => owner === body.key && !gallery)) {
      const floor = body.rings.findIndex((ring) => Math.abs(door.point.y - ring[0].y) < .14);
      if (floor >= 0) door.portal = fitPortal(body, door, floor, door.width);
    }
    const host = group(root, body.title);
    baseToGrade(host, body.rings[0], ctx);
    floors(host, body, p, ctx.detail);
    facadeBatch(host, body, all, solarPanels, p);
    const final = body.rings.at(-1);
    const rim = group(host, 'Roof perimeter');
    const top = final.map((q, i) => q.clone().setY(q.y + .40 + .12 * Math.sin(i / final.length * tau)));
    const roofDoor = all.find((door) => door.owner === body.key && door.portal && !door.portal.next);
    if (!roofDoor) skin(rim, [final, top], 'edge', 'Rising roof parapet', { wrap: true });
    else {
      for (let j = 0; j < final.length; j += 1) {
        const k = (j + 1) % final.length;
        const cut = portalSpan(roofDoor.portal, j);
        const bands = cut ? [[0, cut[0]], [cut[1], 1]] : [[0, 1]];
        for (const band of bands) {
          if (band[1] - band[0] < 1e-6) continue;
          skin(rim, [band.map((f) => final[j].clone().lerp(final[k], f)),
            band.map((f) => top[j].clone().lerp(top[k], f))], 'edge', 'Rising roof parapet');
        }
      }
    }
  }
  const spans = group(parent, 'Curved inter-tower connections');
  let index = 0;
  for (const { gallery, settings, type, floor } of plan.bridges) {
    const host = group(spans, type === 'roof' ? 'Roof transfer gallery' : `Sky gallery ${++index} · level ${floor}`);
    buildGallery(host, gallery, settings, p.language, ctx.detail);
    if (type === 'roof') {
      const body = plan.pair[1];
      const roof = center(body.rings.at(-1));
      const foot = roof.clone().setY(gallery.end.point.y);
      const lift = group(host, 'Higher roof access');
      beam(lift, foot, roof, 2.4, 'glass', 'Plumb lift enclosure', 4);
      if (horizontalDistance(gallery.end.point, foot) > .10) deck(lift, [gallery.end.point, foot], () => 2.4, .28, 'path', 'Lift lobby connection');
    }
  }
  ctx.court = { point: plan.court.clone().setY(plan.court.y - .14), width: p.width * .27 * ctx.iteration.courtyard.area / 68, depth: p.depth * .28 };
  courtyard(parent, ctx, plan);
  return podiumProgram(parent, p, ctx, plan, doors);
}

function arenaPlan(p, ctx) {
  const g = ctx.grade;
  const br = p.language === 'folded' ? .84 : .91;
  const ring = (fraction, height, lift = 0) => transform(ringProfile({
    width: p.width, depth: p.depth, y: height, angle: (p.twist - 50) / 420, t: 0,
    p: { ...p, lobe: p.lobe * .52 }, lift, scale: fraction,
  }), ctx.pose);
  const radius = Math.min(p.width, p.depth) * .5;
  const pitch = p.rowPitch / 100;
  const aisle = 1.8;
  const requested = p.rows;
  const available = Math.max(2, Math.floor((radius * (.76 - .39) - aisle) / pitch));
  const rows = Math.min(requested, available, Math.max(2, Math.floor((p.height * .54 - 3.25) / .44)));
  const landingRing = ring(br, g + .35);
  const threshold = entries(landingRing, 'bowl', 7.4 + p.aperture * .048, ctx.ports.high);
  const targets = {
    high: threshold,
    moderate: entries(landingRing, 'bowl', 5.5, ctx.ports.moderate),
    low: entries(landingRing, 'bowl', 5.0, ctx.ports.low),
  };
  const lower = ring(br * .99, g + .06);
  return { ring, rows, requested, pitch, radius, targets,
    obstacles: [{ key: 'bowl', from: g - 2, to: g + p.height * .67, polygon: hull(lower) }],
    footprints: [{ cell: 0, ring: lower, upper: false }, { cell: 0, ring: ring(1.01, g + p.height), upper: true }],
    court: ctx.pose(point(0, g, p.depth * .48)), br,
  };
}

function renderArena(parent, p, ctx, plan, doors, solarPanels) {
  const host = group(parent, 'Arena bowl');
  const seat = group(host, 'Seating bands and aisles');
  const pitch = group(host, 'Event floor');
  const ground = ctx.grade;
  const ring = plan.ring;
  const field = ring(.36, ground - .18);
  solid(pitch, [atHeight(field, ground - .27), field], 'green', 'Field surface');
  const edge = ring(.395, ground - .11);
  skin(pitch, [edge, field], 'path', 'Event perimeter apron', { wrap: true });
  let places = 0;
  for (let r = 0; r < plan.rows; r += 1) {
    const i = .408 + r * plan.pitch / plan.radius;
    const y = ground + .16 + r * .40;
    const inside = ring(i, y), outside = ring(i + plan.pitch / plan.radius, y + .28);
    for (let j = 0; j < inside.length; j += 1) {
      if (j % Math.round(inside.length / 8) === 0) continue;
      places += horizontalDistance(inside[j], inside[(j + 1) % inside.length]);
    }
    skin(seat, [inside, outside], r % 2 ? 'edge' : 'clay', `Seat tread ${r + 1}`, {
      wrap: true, omit: (_, j) => j % Math.round(inside.length / 8) === 0,
    });
    skin(seat, [atHeight(outside, y + .40), outside], 'shade', 'Riser', { wrap: true, omit: (_, j) => j % Math.round(inside.length / 8) === 0 });
  }
  const envelope = group(parent, 'Canopy and concourse');
  const upperY = ground + p.height * .56;
  const upper = ring(plan.br * .95, upperY);
  const lower = ring(plan.br, ground + .35);
  const bowlBody = { key: 'bowl', title: 'Concourse', rings: [lower, atHeight(upper, ground + 3.7), upper], pitch: 3.6 };
  baseToGrade(envelope, lower, ctx);
  facadeBatch(envelope, bowlBody, doors, solarPanels, p);
  const concourse = group(host, 'Public edge and controlled concourse');
  const shell = group(envelope, 'Folded roof');
  const crease = group(shell, 'Radial panel joints');
  const sweep = p.gesture / 100;
  const aperture = .45 + p.aperture / 530;
  const high = doors.find((port) => port.tier === 'high') ?? plan.targets.high.candidates[0];
  const low = doors.find((port) => port.tier === 'low') ?? plan.targets.low.candidates[0];
  const close = (point) => Math.exp(-(horizontalDistance(point, high.point) ** 2) / Math.max(1, p.width ** 2 * .072));
  const roof = [ring(1.006, ground + p.height * .55, p.height * .13 * sweep),
    ring(.96, ground + p.height * .78, p.height * .17 * sweep),
    ring(.73 + p.lobe * .0004, ground + p.height * .98, p.height * .12 * sweep),
    ring(aperture, ground + p.height * .77, p.height * .22 * sweep)];
  for (const [r, row] of roof.entries()) {
    for (const [j, q] of row.entries()) {
      q.y += close(q) * p.meeting / 100 * p.height * (.16 - r * .035);
      if (r > 0) q.y += Math.sin(j / row.length * tau * 8) * p.lobe * .015 * (r === 2 ? 1 : .40);
    }
  }
  skin(shell, roof, 'edge', 'Pleated canopy skin', { wrap: true });
  const underside = roof.map((row, i) => row.map((q) => q.clone().setY(q.y - (.34 + Math.sin(i / 3 * Math.PI) * .54))));
  skin(shell, underside, 'clay', 'Continuous canopy soffit', { wrap: true });
  for (const i of [0, 3]) skin(shell, [roof[i], underside[i]], 'shade', 'Closed roof hem', { wrap: true });
  const interval = p.fabrication >= 60 ? 3 : 5;
  for (let j = 0; j < roof[0].length; j += interval) {
    for (let row = 0; row < roof.length - 1; row += 1) {
      beam(crease, roof[row][j], roof[row + 1][j], .13, 'shade', 'Pleat seam');
    }
  }
  const door = high.point.clone().addScaledVector(high.normal, -mix(.7, 4.0, p.recess / 100));
  const curb = door.clone().addScaledVector(high.tangent, -Math.min(high.width * .20, mix(.65, 1.6, p.meeting / 100)));
  deck(concourse, [high.point, curb], (t) => mix(high.width * .87, 5.2, t), .22, 'path', 'Recessed ticket approach');
  const meeting = group(concourse, 'Sheltered meeting place');
  const seatRadius = mix(2.7, 6.2, p.meeting / 100);
  const meetingCenter = high.point.clone().addScaledVector(high.tangent, seatRadius + p.passage * .55)
    .addScaledVector(high.normal, .55);
  const meetingRing = ringProfile({ width: seatRadius * 1.53, depth: seatRadius * 1.08, y: ground + .38,
    dx: meetingCenter.x, dz: meetingCenter.z, p, scale: .99 });
  solid(meeting, [atHeight(meetingRing, ground + .10), meetingRing], 'path', 'Waiting terrace');
  for (let i = -1; i <= 1; i += 1) {
    const a = meetingCenter.clone().addScaledVector(high.tangent, i * seatRadius * .39).setY(ground + .73);
    const b = a.clone().addScaledVector(high.normal, -.89);
    beam(meeting, a, b, .44, 'shade', 'Waiting bench', 4);
  }
  const gate = group(concourse, 'Recessed ticket doors');
  for (let i = -1; i <= 1; i += 1) {
    const latch = curb.clone().addScaledVector(high.tangent, i * 1.35).setY(ground + .42);
    const checkpoint = box(gate, latch.clone().setY(ground + 1.55), .98, 2.20, .18, 'glass', 'Ticket portal');
    checkpoint.rotation.y = Math.atan2(high.normal.x, high.normal.z);
    if (p.scenario === 'event') {
      for (let row = 1; row <= 3; row += 1) {
        const post = latch.clone().addScaledVector(high.normal, row * .95);
        beam(gate, post, post.clone().setY(post.y + .85), .12, 'patina', 'Event queue post');
      }
    }
  }
  const marker = group(concourse, 'Daylight and underpass threshold');
  for (const sign of [-1, 1]) {
    const q = low.point.clone().addScaledVector(low.tangent, sign * p.passage * .51).addScaledVector(low.normal, .85);
    beam(marker, q, q.clone().setY(q.y + 2.4), .23, 'edge', 'Public wayfinding fin');
  }
  parent.userData.arenaFit = { rows: plan.rows, requested: p.rows, pitch: plan.pitch, seats: Math.floor(places / .53) };
  return { from: high.point.clone().addScaledVector(high.normal, p.passage + 3.6).setY(ground + 1.63),
    to: meetingCenter.clone().lerp(door, .55).setY(ground + 1.55) };
}

function venuePlan(p, ctx) {
  const pitch = p.civicPitch / 10;
  const floorCount = Math.max(3, Math.floor(p.height / pitch));
  const lower = clamp(Math.round(floorCount * (1 - p.asymmetry / 136)), 2, floorCount - 1);
  const ground = ctx.grade + .43;
  const pair = [floorCount, lower].map((count, index) => {
    const side = index ? 1 : -1;
    const rings = Array.from({ length: count + 1 }, (_, floor) => {
      const t = floor / count;
      return transform(ringProfile({ width: p.width * (index ? .41 : .53), depth: p.depth * (index ? .62 : .79), t,
        y: ground + floor * pitch, p, dx: side * p.width * (.12 + p.gap * .0031),
        dz: side * p.depth * (.06 + .05 * t),
        angle: side * (.18 + p.lean / 220),
        scale: .96 + Math.sin(t * Math.PI * 1.23) * (.09 + p.lobe * .0013) - t * (.27 + p.flare * .001), reverse: side,
      }), ctx.pose, index);
    });
    return { key: index ? 'casino' : 'culture', title: index ? 'Casino' : 'Cultural centre', rings, pitch, side };
  });
  // Keep the exhibition address on level one. Carry the longer shared span
  // one floor higher so the fixed public network can pass underneath it.
  const level = 2;
  const galleryStyle = { mode: 'shell', perimeter: mix(47, 96, p.gesture / 100), sweep: p.gesture * .70, width: 3.2 + p.overlook * .043,
    crown: 3.5, pressure: 27, tension: 61, sag: 20 };
  const gallery = fitGallery(pair[0].rings[level], pair[1].rings[level], galleryStyle);
  if (gallery) {
    gallery.start.owner = 'culture';
    gallery.end.owner = 'casino';
    for (const [i, port] of [gallery.start, gallery.end].entries()) {
      port.gallery = true;
      port.width = galleryOpeningWidth(gallery);
      port.portal = fitPortal(pair[i], port, level, port.width);
    }
  }
  const street = center(pair[0].rings[0]).lerp(center(pair[1].rings[0]), .50).setY(ground);
  const targets = {
    high: entries(pair[0].rings[1], 'culture', 6.2, ctx.ports.high),
    moderate: entries(pair[1].rings[0], 'casino', 4.3, ctx.ports.moderate),
    low: entries(pair[0].rings[0], 'culture', 5.2, ctx.ports.low),
  };
  return { pair, gallery, galleryStyle, street, level,
    publicAccess: (door) => venueAccess(door ?? gallery?.start ?? targets.high.candidates[0], street, ctx, p),
    obstacles: pair.map((body) => volumeObstacle(body, 0, Math.min(3, body.rings.length - 1))), targets,
    court: street, footprints: pair.flatMap((body, i) => body.rings.map((ring, j) => ({ ring, cell: i, upper: j > 0 }))),
  };
}

function venueAccess(goal, street, ctx, p) {
  const scale = mix(2.7, 5.1, p.overlook / 100);
  const landing = goal.point.clone().addScaledVector(goal.normal, scale * .63);
  const inclination = Math.max(-.58, Math.min(.58, street.clone().sub(landing).setY(0).normalize().dot(goal.tangent)));
  const outward = goal.normal.clone().addScaledVector(goal.tangent, inclination).normalize();
  const probe = landing.clone().addScaledVector(outward, scale * .52 + 7.5);
  const estimatedRise = Math.max(.9, landing.y - ctx.groundAt(probe.x, probe.z) - .22);
  const lower = landing.clone().addScaledVector(outward, scale * .52 + (estimatedRise / .175 + 1) * .275 + 2.0);
  lower.y = ctx.groundAt(lower.x, lower.z) + .22;
  const rise = Math.max(.9, landing.y - lower.y);
  const number = Math.ceil(rise / .175);
  const run = number * .275;
  const approach = landing.clone().sub(lower).setY(0);
  const length = approach.length();
  approach.normalize();
  const stairEnd = landing.clone().addScaledVector(approach, -scale * .47);
  const stairStart = stairEnd.clone().addScaledVector(approach, -run).setY(lower.y);
  const side = point(approach.z, 0, -approach.x);
  const lift = stairEnd.clone().addScaledVector(side, scale * .72).setY(lower.y);
  const publicThreshold = (length >= run + 1.1 ? stairStart : lower).clone().setY(lower.y);
  return { goal, scale, landing, lower, rise, number, run, approach, length, stairEnd, stairStart, side, lift,
    entry: { point: publicThreshold, normal: approach.clone().negate(), width: 2.8, tangent: side, label: 'Public stair and lift' } };
}

function renderVenue(parent, p, ctx, plan, doors, solarPanels) {
  const gallery = plan.gallery;
  const allDoors = gallery ? [...doors, gallery.start, gallery.end] : doors;
  for (const body of plan.pair) {
    const host = group(parent, body.title);
    baseToGrade(host, body.rings[0], ctx);
    floors(host, body, p, ctx.detail);
    facadeBatch(host, body, allDoors, solarPanels, p);
    const cap = group(host, 'Roof landscape');
    const roof = body.rings.at(-1);
    const deckRing = inward(roof, .61);
    const ridge = roof.map((q, i) => q.clone().setY(q.y + 1.0 + p.flare / 100 * 2.1 * (1 + Math.sin(i / roof.length * tau - .55))));
    skin(cap, [roof, ridge, atHeight(deckRing, roof[0].y + .18)], 'edge', 'Folded roof rim', { wrap: true });
  }
  const { goal, scale, landing, lower, rise, number, run, approach, length, stairEnd, stairStart, side, lift, entry } =
    plan.publicAccess(doors.find((door) => door.tier === 'high'));
  const rail = group(parent, 'Encounter · public exhibition landing');
  const direction = goal.tangent;
  const publicRing = ringProfile({ width: scale * 1.9, depth: scale * 1.5, y: goal.point.y,
    p, dx: landing.x, dz: landing.z, angle: Math.atan2(direction.z, direction.x), scale: .96 });
  solid(rail, [atHeight(publicRing, goal.point.y - .34), publicRing], 'path', 'Public exhibition deck');
  if (gallery) {
    const covered = group(parent, 'Covered encounter gallery');
    buildGallery(covered, gallery, plan.galleryStyle, p.language, ctx.detail);
    const supports = group(covered, 'Gallery bearings clear of public routes');
    const routes = ctx.routes.flatMap((route) => [route, route.branch].filter(Boolean));
    const candidates = [.29, .71];
    for (const position of candidates) {
      const index = Math.round(position * (gallery.points.length - 1));
      const q = gallery.points[index];
      const edge = lateral(gallery.points, index);
      for (const sign of [-1, 1]) {
        const base = q.clone().addScaledVector(edge, sign * (gallery.width * .64 + 1.2));
        base.y = ctx.groundAt(base.x, base.z);
        const bearing = q.clone().addScaledVector(edge, sign * gallery.width * .39);
        bearing.y -= Math.max(.42, gallery.span / 25) * .71;
        if (bearing.y - base.y < 1.75 || routes.some((route) => route.points.some((p) =>
          horizontalDistance(p, base) < route.width / 2 + 1.0))) continue;
        beam(supports, base, bearing, .52, 'shade', 'Grounded gallery pier', 6);
      }
    }
  }

  const access = group(rail, 'Public stair and step-free lift');
  if (length >= run + 1.1) {
    for (let i = 0; i < number; i += 1) {
      const q = stairStart.clone().lerp(stairEnd, (i + .5) / number);
      const top = lower.y + rise * (i + 1) / number;
      const tread = box(access, q.setY(top - .115), 2.15, .23, .286, 'edge', 'Public stair tread');
      tread.rotation.y = Math.atan2(approach.x, approach.z);
    }
  } else {
    const setback = Math.min(3.0, run * .45);
    const turn = stairEnd.clone().addScaledVector(approach, -setback).setY(lower.y + rise * .47);
    for (const [a, b, steps] of [[lower, turn, Math.ceil(number / 2)], [turn, stairEnd, Math.floor(number / 2)]]) {
      const tangent = b.clone().sub(a).setY(0);
      if (tangent.length() < .05) continue;
      const width = tangent.length() / steps;
      for (let i = 0; i < steps; i += 1) {
        const q = a.clone().lerp(b, (i + .5) / steps).setY(mix(a.y, b.y, (i + 1) / steps) - .115);
        const tread = box(access, q, 1.90, .23, width + .01, 'edge', 'Public stair tread');
        tread.rotation.y = Math.atan2(tangent.x, tangent.z);
      }
    }
    box(access, turn.clone().setY(turn.y - .12), 1.95, .24, 1.45, 'path', 'Stair landing');
  }
  beam(access, lift, lift.clone().setY(landing.y + 2.45), 2.1, 'glass', 'Public lift shaft', 4);
  const lifted = lift.clone().setY(landing.y);
  if (horizontalDistance(lifted, landing) > .1) deck(access, [lifted, landing], () => 2.08, .36, 'path', 'Step-free upper landing');
  const publicThreshold = entry.point;
  if (horizontalDistance(publicThreshold, lift) > .1) deck(access, [publicThreshold, lift], () => 1.95, .29, 'path', 'Step-free lower landing');

  if (p.scenario !== 'quiet') {
    const art = group(rail, p.scenario === 'festival' ? 'Festival installation' : 'Changing exhibition');
    for (let i = 0; i < (p.scenario === 'festival' ? 7 : 4); i += 1) {
      const q = landing.clone().addScaledVector(side, (i - 1.5) * scale * .17).addScaledVector(approach, -.27);
      beam(art, q, q.clone().addScaledVector(side, Math.sin(i * 1.7) * .56).setY(q.y + 1.35 + .38 * i), .22, 'patina', 'Installation blade', 5);
    }
  }
  const casino = doors.find(({ owner, tier }) => owner === 'casino' && tier === 'moderate') ?? gallery?.end;
  if (casino) {
    const q = casino.point.clone().addScaledVector(casino.normal, -mix(.45, 2.55, p.recess / 100));
    const body = group(parent, 'Separate controlled casino threshold');
    const screen = box(body, q.clone().setY(q.y + 1.36), casino.width * .73, 2.72, .16, 'patina', 'Recessed controlled door');
    screen.rotation.y = Math.atan2(casino.normal.x, casino.normal.z);
  }
  parent.userData.casinoFit = { pitch: plan.pair[0].pitch,
    levels: plan.pair.map((body) => body.rings.length - 1),
    spans: gallery ? [{ index: plan.level, width: gallery.width, openSpan: gallery.span, kind: 'Public encounter gallery' }] : [] };
  return { from: lower.clone().addScaledVector(approach, -1.9).setY(lower.y + 1.65),
    to: landing.clone().setY(landing.y + .95) };
}

function customPlan(p, ctx) {
  const levels = Math.max(2, Math.round(p.height / 3.8));
  const pitch = p.height / levels;
  const body = { key: 'custom', pitch, title: 'Custom construction', rings: Array.from({ length: levels + 1 }, (_, i) =>
    transform(ringProfile({ width: p.width, depth: p.depth, y: ctx.grade + i * pitch, t: i / levels, p,
      scale: 1 - i / levels * p.gesture * .0042 }), ctx.pose)) };
  return { body, obstacles: [volumeObstacle(body, 0, Math.min(3, levels))],
    targets: Object.fromEntries(Object.entries(ctx.ports).map(([key, port]) => [key, entries(body.rings[0], 'custom', 4, port)])),
    footprints: body.rings.map((ring, i) => ({ ring, cell: 0, upper: i > 0 })),
  };
}

export function prepareForm(type, params, ctx) {
  const plans = { arena: arenaPlan, casino: venuePlan, tower: towerPlan, custom: customPlan };
  return plans[type](params, ctx);
}

export function renderForm(parent, type, params, ctx, plan, doors, solarPanels) {
  if (type === 'arena') return renderArena(parent, params, ctx, plan, doors, solarPanels);
  if (type === 'casino') return renderVenue(parent, params, ctx, plan, doors, solarPanels);
  if (type === 'tower') return renderTower(parent, params, ctx, plan, doors, solarPanels);
  const body = plan.body;
  baseToGrade(parent, body.rings[0], ctx);
  floors(parent, body, params, ctx.detail);
  facadeBatch(parent, body, doors, solarPanels, params);
}
