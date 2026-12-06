import { courtyardPrograms } from '../connections.js';
import { area, atHeight, beam, box, center, clamp, closedShell, group, horizontalDistance, mix, point, skin, smooth, solid, tau } from './geometry.js';
import { districtRoutes } from './district-routes.js';
import { hull, inside } from './routes.js';
import { faceWave } from './envelope.js';
import { portalSpan } from './portals.js';

export function leanTowers(pair, requested, ctx) {
  const axis = center(pair[1].rings[0]).sub(center(pair[0].rings[0])).setY(0).normalize();
  const base = pair[0].rings[0][0].y;
  const ease = (height) => height * smooth(clamp(height / 18, 0, 1));
  const rate = Math.tan(requested * Math.PI / 180);
  const tips = pair.map(({ rings }) => ease(rings.at(-1)[0].y - base) * rate);
  if (!rate) return { requested, travel: tips, degrees: 0 };
  const shared = Math.min(...pair.map(({ rings }) => rings.length));
  function fits(factor) {
    for (let i = 1; i < shared; i += 1) {
      const west = Math.max(...pair[0].rings[i].map((q) => q.dot(axis)));
      const east = Math.min(...pair[1].rings[i].map((q) => q.dot(axis)));
      const drift = ease(pair[0].rings[i][0].y - base) * rate * factor;
      if (east - west - 2 * drift < 3.95) return false;
    }
    return pair.every(({ side, rings }) => rings.every((ring, i) => i === 0 || ring.every((q) =>
      ctx.envelopeAllowance(q.clone().addScaledVector(axis, -side * ease(q.y - base) * rate * factor)))));
  }
  let scale = 1;
  if (!fits(scale)) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 9; i += 1) {
      const fraction = (lo + hi) / 2;
      if (fits(fraction)) lo = fraction;
      else hi = fraction;
    }
    scale = lo;
  }
  for (const { side, rings } of pair) {
    for (const ring of rings) {
      for (const q of ring) q.addScaledVector(axis, -side * ease(q.y - base) * rate * scale);
    }
  }
  return { requested, travel: tips.map((q) => q * scale), degrees: Math.atan(rate * scale) * 180 / Math.PI };
}

export function fitTowerPlacement(pair, p, ctx) {
  const angle = p.towerPlacement * Math.PI / 180;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const pivot = ctx.pointAt;
  for (const { rings } of pair) {
    for (const ring of rings) for (const q of ring) {
      const x = q.x - pivot.x, z = q.z - pivot.z;
      q.x = pivot.x + x * cosine - z * sine;
      q.z = pivot.z + x * sine + z * cosine;
    }
  }
  const axis = center(pair[1].rings[0]).sub(center(pair[0].rings[0])).setY(0).normalize();
  const margin = .87 + p.ground * .0048;
  for (const body of pair) {
    const direction = axis.clone().multiplyScalar(body.side);
    const outline = hull(body.rings.flat());
    const boundary = outline.flatMap((q, i) => [q, q.clone().lerp(outline[(i + 1) % outline.length], .5)]);
    const fits = (d) => boundary.every((q) => ctx.groundAllowance(q.clone().addScaledVector(direction, d), margin));
    if (!fits(0)) continue;
    // Keep each blade in its first continuous legal stretch along the pair axis.
    let reach = 0;
    while (reach < Math.max(...ctx.dimensions) && fits(reach + 1)) reach += 1;
    let min = reach, max = reach + 1;
    for (let i = 0; i < 6; i += 1) {
      const test = (min + max) / 2;
      if (fits(test)) min = test;
      else max = test;
    }
    for (const ring of body.rings) for (const q of ring) q.addScaledVector(direction, min * p.towerSpacing / 100);
  }
  const feet = pair.map(({ rings }) => center(rings[0]));
  return { bearing: p.towerPlacement, centers: feet.map((q) => q.toArray()), pivot: pivot.toArray(),
    separation: horizontalDistance(feet[0], feet[1]) };
}

export function parcelTerrace(ring, level, ctx) {
  const { pointAt: center, cells: [cell] } = ctx;
  const margin = 1.14 + ctx.params.ground * .0048;
  return ring.map((q) => {
    const ray = q.clone().sub(center).setY(0).normalize();
    let distance = Infinity;
    for (const [i, [x, z]] of cell.ring.entries()) {
      const [bx, bz] = cell.ring[(i + 1) % cell.ring.length];
      const u = bx - x, v = bz - z;
      const denominator = ray.x * v - ray.z * u;
      if (Math.abs(denominator) < 1e-7) continue;
      const t = ((x - center.x) * v - (z - center.z) * u) / denominator;
      const s = ((x - center.x) * ray.z - (z - center.z) * ray.x) / denominator;
      if (t > 0 && s >= 0 && s <= 1) distance = Math.min(distance, t);
    }
    if (!Number.isFinite(distance)) return q;
    const target = center.clone().addScaledVector(ray, distance * (.87 - level * .035)).setY(q.y);
    const growth = q.clone().lerp(target, .80);
    return ctx.groundAllowance(growth, margin) ? growth : q;
  });
}

export function podiumOpening(podium, params, ctx, doors, blades) {
  if (!params.podiumCut) return [];
  const { outer, inner, level } = podium;
  const count = outer.length;
  const eye = params.cutBearing * Math.PI / 180;
  const direction = ctx.pose(point(Math.sin(eye), 0, -Math.cos(eye))).sub(ctx.pointAt).setY(0).normalize();
  const origin = center(inner);
  const keep = doors.filter(({ owner, point }) => owner === 'podium' && Math.abs(point.y - outer[0].y) < .12);
  const bounds = blades.map(({ rings }) => hull(rings[Math.min(level, rings.length - 1)]));
  const available = outer.map((q, i) => {
    const next = (i + 1) % count;
    const mid = q.clone().lerp(outer[next], .5);
    const step = inner[i].clone().lerp(inner[next], .5);
    const row = [mid, step, mid.clone().lerp(step, .55)];
    return keep.every((gate) => horizontalDistance(gate.point, mid) > gate.width * .66 + .58)
      && bounds.every((polygon) => row.every((v) => !inside(v, polygon, -.34)));
  });
  const desired = Math.max(1, Math.round(count * params.podiumCut / 100 * mix(.70, 1, clamp(level / 3, 0, 1))));
  let result = [], score = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const run = [];
    for (let j = 0; j < desired && available[(i + j) % count]; j += 1) run.push((i + j) % count);
    if (!run.length) continue;
    const target = outer[run[Math.floor(run.length / 2)]].clone().sub(origin).setY(0).normalize().dot(direction);
    const rating = target + run.length / desired * .90;
    if (rating > score) { score = rating; result = run; }
  }
  return result;
}

function roundedPlan(width, depth, radius) {
  radius = Math.min(radius, width / 2, depth / 2);
  return Array.from({ length: 32 }, (_, i) => {
    const a = i / 32 * tau;
    const dx = Math.cos(a), dz = Math.sin(a);
    return [Math.sign(dx) * (width / 2 - radius) + radius * dx,
      Math.sign(dz) * (depth / 2 - radius) + radius * dz];
  });
}

function courtPoint(center, angle, x, z, height = 0) {
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  return point(center.x + x * cosine - z * sine, center.y + height, center.z + x * sine + z * cosine);
}

function separated(a, b) {
  return [a, b].some((polygon) => polygon.some((q, i) => {
    const next = polygon[(i + 1) % polygon.length];
    const normal = point(next.z - q.z, 0, q.x - next.x).normalize();
    const u = a.map((q) => q.dot(normal)), v = b.map((q) => q.dot(normal));
    return Math.max(...u) + .23 <= Math.min(...v) || Math.max(...v) + .23 <= Math.min(...u);
  }));
}

function courtyardPlan(ctx, blades) {
  const p = ctx.params;
  const use = ctx.seasonalMode;
  const water = use === 'pool' || use === 'rink';
  const obstacles = blades.map(({ rings }) => hull(rings[0]));
  const axis = center(blades[1].rings[0]).sub(center(blades[0].rings[0]));
  const angles = [Math.atan2(axis.z, axis.x), ctx.a];
  const scale = Math.sqrt(ctx.iteration.courtyard.area / 68);
  const requestedWidth = Math.max(3.5, p.width * .26 * scale);
  const requestedDepth = Math.max(4.5, p.depth * .64 * scale);
  const fractions = [1, .87, .74, .61, .48, .35, .22, 0];
  const sizes = fractions.flatMap((w) => fractions.map((d) => [mix(2.35, requestedWidth, w), mix(2.65, requestedDepth, d)]))
    .sort(([aw, ad], [bw, bd]) => bw * bd - aw * ad);
  const offsets = [0, -1, 1].flatMap((x) => [0, -1, 1].map((z) => [x, z]))
    .sort(([ax, az], [bx, bz]) => Math.hypot(ax, az) - Math.hypot(bx, bz));
  const margin = water ? .79 : .45;
  for (const [width, depth] of sizes) {
    const apron = roundedPlan(width + margin * 2, depth + margin * 2, water ? .90 : 1.07);
    for (const [x, z] of offsets) {
      for (const angle of angles) {
        const origin = courtPoint(ctx.pointAt, angle, x * Math.min(3.5, p.width * .09), z * Math.min(4.5, p.depth * .11));
        const ring = apron.map(([a, b]) => courtPoint(origin, angle, a, b));
        if (ring.some((q, i) => !ctx.groundAllowance(q, .25)
          || !ctx.groundAllowance(q.clone().lerp(ring[(i + 1) % ring.length], .5), .25))) continue;
        if (obstacles.some((polygon) => !separated(ring, polygon))) continue;
        const grade = Math.max(ctx.groundAt(origin.x, origin.z), ...ring.map((q) => ctx.groundAt(q.x, q.z)));
        origin.y = grade + .30;
        return { width, depth, use, angle, ring, y: origin.y, center: origin, water,
          obstacle: water ? { key: 'seasonal basin', polygon: hull(ring), from: grade - .15, to: origin.y + 1.18 } : null };
      }
    }
  }
  return null;
}

export function fitTowerCourtyard(plan, ctx) {
  const { atriumOpening, atriumSpread, aperture } = ctx.params;
  const { podium, pair } = plan;
  const widths = podium[0].outer.map((_, i) => Math.max(.25,
    Math.min(...podium.map(({ outer }) => horizontalDistance(outer[i], ctx.pointAt))) - 2.75));
  const base = mix(.50, .87, atriumOpening / 100) + (aperture - 48) * .001;
  const upper = mix(base, 1, atriumSpread / 100);
  for (const [i, deck] of podium.entries()) {
    const opening = mix(base, upper, i / Math.max(1, podium.length - 1));
    deck.inner = deck.outer.map((q, j) => {
      const ray = q.clone().sub(ctx.pointAt).setY(0).normalize();
      return ctx.pointAt.clone().addScaledVector(ray, widths[j] * opening).setY(q.y);
    });
  }
  plan.basin = courtyardPlan(ctx, pair);
  if (!plan.basin?.obstacle) return;
  const { center, angle, width, depth, obstacle } = plan.basin;
  plan.obstacles.push(obstacle);
  const landing = [[width / 2 + 2.55, 0], [-width / 2 - 2.55, 0], [0, depth / 2 + 2.55], [0, -depth / 2 - 2.55]]
    .map(([x, z]) => courtPoint(center, angle, x, z).setY(plan.court.y))
    .find((q) => ctx.groundAllowance(q, .75) && plan.obstacles.every(({ polygon, from, to }) =>
      q.y < from || q.y > to || !inside(q, polygon, -.80)));
  if (landing) plan.court = landing;
}

export function renderCourtyard(parent, study, ctx) {
  if (!study) return;
  const { center, angle, width, depth, y, ring, use, water } = study;
  const local = (a, b, height) => courtPoint(center, angle, a, b, height);
  const basin = roundedPlan(width, depth, water ? .65 : .98).map(([a, b]) => local(a, b, water ? -.09 : 0));
  const host = group(parent, courtyardPrograms[use]);
  if (!water) {
    solid(host, [atHeight(ring, y - .23), atHeight(ring, y)], use === 'garden' ? 'green' : 'path', 'Court surface');
    if (use === 'maze') {
      const passages = ctx.routes.flatMap((route) => [route, route.branch, route.secondLobby].filter(Boolean));
      const gates = districtRoutes.tower.map(({ bearing }) => (bearing * Math.PI / 180 - angle) % tau);
      const rows = width > 6.6 && depth > 9 ? [.93, .63, .35] : [.90, .46];
      for (const [level, factor] of rows.entries()) {
        const hedge = group(host, `Maze loop ${level + 1}`);
        const plan = roundedPlan(width * factor, depth * factor, .56);
        for (let i = 0; i < plan.length; i += 1) {
          const [a, b] = plan[i], [c, d] = plan[(i + 1) % plan.length];
          const azimuth = Math.atan2((a + c) / 2, -(b + d) / 2);
          const gate = gates[level % gates.length] + level * .75;
          if (Math.cos(azimuth - gate) > .76 || Math.cos(azimuth - gate - Math.PI) > .96) continue;
          const from = local(a, b, .38), to = local(c, d, .38);
          const mid = from.clone().lerp(to, .50);
          if (passages.some((route) => route.points.some((q) => Math.abs(q.y - y) < 1.62
            && [from, mid, to].some((p) => horizontalDistance(q, p) < route.width * .54 + .66)))) continue;
          beam(hedge, from, to, level === 0 ? .70 : .56, 'green', 'Low maze hedge', 5);
        }
      }
    }
    return;
  }
  const pool = use === 'pool';
  const rim = atHeight(basin, y + .065);
  skin(host, [atHeight(ring, y), rim, basin], 'edge', pool ? 'Tiled pool coping and public apron' : 'Public skate apron', { wrap: true });
  skin(host, [atHeight(ring, y - .30), atHeight(ring, y)], 'clay', 'Set-down basin wall', { wrap: true });
  solid(host, [atHeight(basin, y - .27), basin], pool ? 'poolBlue' : 'ice', pool ? 'Swimming water' : 'Skating ice');
  if (pool) {
    const lanes = width > 6.8 ? 4 : width > 4.2 ? 3 : 2;
    for (let j = 1; j <= lanes; j += 1) {
      const a = width * (j / (lanes + 1) - .5);
      beam(host, local(a, -depth * .39, -.054), local(a, depth * .39, -.054), .044, 'laneBlue', 'Swim lane marking', 4);
    }
    const ladder = local(width * .44, -depth * .23, .03);
    for (const side of [-1, 1]) {
      const bot = courtPoint(ladder, angle, 0, side * .25);
      beam(host, bot.clone().setY(y + .02), bot.clone().setY(y + .82), .066, 'shade', 'Pool ladder rail', 6);
    }
    const z0 = -depth * .23;
    for (const height of [.20, .42, .66]) beam(host, local(width * .44, z0 - .24, height), local(width * .44, z0 + .24, height), .05, 'shade', 'Pool ladder rung', 6);
    if (width > 3.5) ctx.walks.push({ points: [-.31, -.13, .13, .31].map((u) => local(width * u, depth / 2 + .43, .03)),
      width: .46, count: 2, speed: .76, hold: { kind: 'poolside', seconds: 12, facing: study.center } });
  } else {
    for (const [fraction, finish] of [[-.27, 'laneBlue'], [0, 'rinkRed'], [.27, 'laneBlue']]) {
      beam(host, local(-width * .47, depth * fraction, -.054), local(width * .47, depth * fraction, -.054),
        .054, finish, 'Rink line', 4);
    }
    const circle = Array.from({ length: 24 }, (_, j) => local(Math.cos(j / 24 * tau) * width * .15,
      Math.sin(j / 24 * tau) * width * .15, -.045));
    for (let j = 0; j < circle.length; j += 1) beam(host, circle[j], circle[(j + 1) % circle.length], .041, 'rinkRed', 'Centre ice circle', 4);
    skin(host, [rim, rim.map((q) => q.clone().setY(y + .85))], 'edge', 'Rink perimeter boards',
      { wrap: true, omit: (_, i) => [30, 31, 0, 1].includes(i) });
    const loop = Array.from({ length: 33 }, (_, i) => local(Math.cos(i / 32 * tau) * width * .32,
      Math.sin(i / 32 * tau) * depth * .37, -.08));
    ctx.walks.push({ points: loop, width: .62, speed: 1.83, count: 3, loop: true });
  }
  const seating = group(host, pool ? 'Public pool seating' : 'Skate changing benches');
  for (const side of [-1, 1]) {
    for (const along of [-.28, .24]) {
      const q = local(side * (width * .50 + .49), depth * along, .24);
      const seat = box(seating, q, .44, .48, Math.min(1.65, depth * .22), 'patina', pool ? 'Poolside bench' : 'Skate bench');
      seat.rotation.y = -angle;
    }
  }
}

export function growRoofShoulders(pair, p, ctx) {
  const outward = center(pair[1].rings[0]).sub(center(pair[0].rings[0])).setY(0).normalize();
  const wind = ctx.environment.wind;
  const strength = { blade: 0, ribbon: .58, shell: .66, visor: 1, cap: 1.30, split: .48 }[p.crownForm];
  const margin = .72 + p.ground * .0048;
  const allowed = (q) => ctx.groundAllowance(q, margin) || (ctx.overhang && ctx.envelopeAllowance(q));
  for (const [index, body] of pair.entries()) {
    const top = body.rings.length - 1;
    const other = pair[1 - index];
    const ring = body.rings[top];
    const baseArea = area(ring);
    const requested = p.roofGrowth / 100 * strength * 3.4;
    if (!requested) { body.roof = { projection: 0, area: baseArea, added: 0 }; continue; }
    const direction = outward.clone().multiplyScalar(body.side).addScaledVector(wind, -.86).normalize();
    const levels = body.rings.slice(-4);
    let terraceFactors = ring.map(() => 1);
    for (let i = levels.length - 1; i >= 1; i -= 1) {
      const rim = levels[i];
      const reference = top - levels.length + i + 1;
      const core = center(rim);
      const opposing = other.rings[reference] ?? [];
      const bound = opposing.length ? Math.max(...opposing.map((q) => q.dot(direction))) : -Infinity;
      const far = Math.max(...opposing.map((v) => v.dot(outward) * body.side));
      const spring = (i / (levels.length - 1)) ** (p.crownForm === 'cap' ? 2.35 : 1.65);
      const vectors = rim.map((q) => {
        const radial = q.clone().sub(core).setY(0).normalize();
        const bias = p.crownForm === 'cap' ? .69 + .31 * Math.max(0, radial.dot(direction))
          : .25 + .75 * Math.max(0, radial.dot(direction)) ** 1.7;
        return radial.multiplyScalar(bias * requested * spring);
      });
      const clear = (q) => allowed(q) && (q.dot(direction) > bound + 3.95 || q.dot(outward) * body.side > far + 3.95);
      let factors = rim.map((q, j) => {
        let lo = 0, hi = terraceFactors[j];
        for (let attempt = 0; attempt < 7; attempt += 1) {
          const trial = (lo + hi) / 2;
          if (clear(q.clone().addScaledVector(vectors[j], trial))) lo = trial;
          else hi = trial;
        }
        return lo;
      });
      factors = factors.map((n, j) => Math.min(n, n * .44 + .28 * (factors[(j + rim.length - 1) % rim.length] + factors[(j + 1) % rim.length])));
      const expand = () => rim.map((q, j) => q.clone().addScaledVector(vectors[j], factors[j]));
      for (let pass = 0; pass < 3; pass += 1) {
        const outline = expand();
        for (let j = 0; j < outline.length; j += 1) {
          const next = (j + 1) % outline.length;
          if (allowed(outline[j].clone().lerp(outline[next], .5))) continue;
          const factor = pass === 2 ? 0 : .45;
          factors[j] *= factor;
          factors[next] *= factor;
        }
      }
      const built = expand();
      body.rings[reference] = built;
      if (reference === top) {
        terraceFactors = factors;
        const projection = Math.max(...built.map((q, j) => horizontalDistance(q, ring[j])));
        const actual = area(built);
        body.roof = { requested, projection, area: actual, added: Math.max(0, actual - baseArea) };
      }
    }
  }
}

export function renderRoof(parent, body, p, ctx, door) {
  const ring = body.rings.at(-1);
  const mid = center(ring);
  const rhythm = p.claddingField !== 'grid' ? p.claddingField : p.glazingField;
  const wind = ctx.environment.wind;
  const outside = center(body.rings[0]).sub(ctx.pointAt).setY(0).normalize();
  const featureSide = wind.clone().addScaledVector(outside, .50).normalize();
  const glass = group(parent, 'Windward clear-view roof screens');
  const crown = group(parent, 'Façade-grown crown');
  const use = ['visor', 'cap'].includes(p.crownForm) && p.roofUse === 'plain' ? 'patio' : p.roofUse;
  const safe = (q, clearance = 1) => !door || horizontalDistance(q, door.point) > door.width * .55 + clearance;
  const screening = clamp(p.roofWind / 100 * .76 + ctx.environment.settings.wind / 100 * .35, 0, 1);
  const rise = .3 + p.roofRise / 100 * 2.9;
  const zero = ring[0].y;

  const describe = (q, fraction) => {
    const radial = q.clone().sub(mid).setY(0).normalize();
    const exposed = radial.dot(featureSide);
    const windward = radial.dot(wind);
    const fold = Math.max(0, exposed);
    const side = Math.abs(radial.dot(outside));
    const beat = faceWave(p, fraction, 1, rhythm);
    const lift = {
      blade: .26 + .28 * fold, ribbon: .16 + .73 * fold ** 1.5,
      shell: .14 + 1.18 * fold ** 2, visor: .12 + .66 * fold ** 2, cap: .08 + .29 * fold ** 2,
      split: .09 + .86 * side ** 3,
    }[p.crownForm];
    const top = 1.08 + rise * lift * (.81 + beat * .32) + p.contextEcho / 100 * fold ** 3 * .38;
    const curl = p.crownForm === 'shell' ? fold ** 2 * Math.min(2.68, rise * .87)
      : p.crownForm === 'ribbon' || p.crownForm === 'visor' ? fold * Math.min(1.62, rise * .47) : fold * .18;
    const flare = Math.min(.27, curl * .20);
    const rows = [0, .22, .51, .78, 1].map((t) => {
      const displacement = Math.sin(t * Math.PI) * flare - t ** 2.7 * curl;
      const shifted = q.clone().addScaledVector(radial, displacement).setY(zero + top * t);
      return ctx.envelopeAllowance(shifted) ? shifted : q.clone().setY(shifted.y);
    });
    return { rows, radial, top, windward };
  };

  const count = ring.length;
  const open = [];
  const solidSections = [[]];
  // The roof bridge opening is cut into the grown edge at the exact façade station.
  const cut = door ? ring.map((_, i) => portalSpan(door.portal, i)) : [];
  const first = cut.findIndex(Boolean);
  for (let j = 0; j < count; j += 1) {
    const i = (j + Math.max(0, first)) % count, next = (i + 1) % count;
    const spans = cut[i] ? [[0, cut[i][0]], [cut[i][1], 1]] : [[0, 1]];
    for (const [lo, hi] of spans) {
      if (hi - lo < 1e-5) continue;
      const start = ring[i].clone().lerp(ring[next], lo);
      const end = ring[i].clone().lerp(ring[next], hi);
      const a = describe(start, (i + lo) / count), b = describe(end, (i + hi) / count);
      const screen = use !== 'plain' && Math.min(a.top, b.top) < 1.86 && Math.max(a.windward, b.windward) > 1 - screening * 1.8;
      const strip = solidSections.at(-1);
      const continuous = strip.length && strip.at(-1).rows[0].distanceTo(a.rows[0]) < .002;
      if (screen) {
        open.push([a, b]);
        if (strip.length) solidSections.push([]);
      } else if (continuous) strip.push(b);
      else if (strip.length) solidSections.push([a, b]);
      else strip.push(a, b);
    }
  }
  for (const strip of solidSections) {
    if (strip.length < 2) continue;
    const wrap = strip[0].rows[0].distanceTo(strip.at(-1).rows[0]) < .002;
    if (wrap) strip.pop();
    const outer = strip.map(({ rows }) => rows);
    const lining = strip.map(({ rows, radial }) => rows.map((q) => q.clone().addScaledVector(radial, -ctx.shell.gauge)));
    closedShell(crown, outer, lining, 'edge', 'Crown canopy', wrap);
  }
  for (const [a, b] of open) {
    const above = (r) => r.rows[0].clone().setY(zero + 1.16 + screening * .67);
    const ends = [a.rows[0], b.rows[0]];
    const heads = [above(a), above(b)];
    const sill = ends.map((q) => q.clone().setY(q.y + .18));
    skin(glass, [ends, sill], 'edge', 'Façade sill at roof openings');
    skin(glass, [sill, heads], 'viewScreen', 'Clear wind baffle');
    const following = open.find(([next]) => next.rows[0].distanceTo(b.rows[0]) < .002);
    beam(glass, ends[0], heads[0], .055, 'shade', 'Screen jamb', 4);
    if (!following) beam(glass, ends[1], heads[1], .055, 'shade', 'Screen jamb', 4);
    beam(glass, heads[0], heads[1], .047, 'shade', 'Screen top rail', 5);
  }
  if (use === 'plain') return;
  const terrace = group(parent, use === 'walk' ? 'Roof lookout walk' : 'Roof patio');
  const route = ring.map((q) => mid.clone().lerp(q, .59).setY(zero + .036));
  const blocked = route.findIndex((q) => !safe(q));
  const loop = Array.from({ length: route.length }, (_, i) => route[(blocked + i + 1) % route.length]);
  const stop = loop.findIndex((q) => !safe(q));
  const clear = stop < 0 ? [...loop, loop[0]] : loop.slice(0, stop);
  if (clear.length > 2) ctx.walks.push({ points: clear, width: .75, count: 2, speed: .84, loop: stop < 0 });
  if (use === 'patio') {
    for (const direction of [outside, outside.clone().negate()]) {
      const q = mid.clone().addScaledVector(direction, Math.min(1.15, Math.sqrt(body.roof.area) * .23))
        .addScaledVector(wind, -.45).setY(zero + .25);
      if (!safe(q, .42)) continue;
      const bench = box(terrace, q, .51, .47, .98, 'patina', 'Patio seat');
      bench.rotation.y = Math.atan2(direction.z, -direction.x);
    }
  }
}
