import { courtyardPrograms } from '../connections.js';
import { atHeight, beam, box, center, clamp, closedShell, group, horizontalDistance, mix, point, shellBearing, skin, smooth, solid, tau } from './geometry.js';
import { districtRoutes } from './district-routes.js';
import { hull, inside } from './routes.js';
import { shellArch } from '../shell-study.js';

export function leanTowers(pair, requested, ctx) {
  const axis = ctx.pose(point(1, 0, 0)).sub(ctx.pointAt).setY(0).normalize();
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
  return Array.from({ length: 32 }, (_, i) => {
    const a = i / 32 * tau;
    const dx = Math.cos(a), dz = Math.sin(a);
    return [Math.sign(dx) * (width / 2 - radius) + radius * dx,
      Math.sign(dz) * (depth / 2 - radius) + radius * dz];
  });
}

export function courtyardPlan(p, ctx, blades, court) {
  const use = ctx.seasonalMode;
  const water = use === 'pool' || use === 'rink';
  const obstacles = blades.map(({ rings }) => hull(rings[0]));
  const area = ctx.iteration.courtyard.area / 68;
  const requested = { width: Math.max(3.5, p.width * .26 * Math.sqrt(area)),
    depth: Math.max(4.5, p.depth * .64 * Math.sqrt(area)) };
  for (const scale of [1, .86, .71, .59, .46]) {
    for (const x of [0, -.055, .055]) {
      const width = requested.width * scale, depth = requested.depth * scale;
      const yard = { x: x * p.width, z: .045 * p.depth, width, depth, use };
      const margin = water ? .79 : .45;
      const ring = roundedPlan(width + margin * 2, depth + margin * 2, water ? .90 : 1.07)
        .map(([a, b]) => ctx.pose(point(a + yard.x, court.y, b + yard.z)));
      if (ring.some((q) => !ctx.groundAllowance(q) || obstacles.some((polygon) => inside(q, polygon, -.15)))) continue;
      const grade = Math.max(...ring.map((q) => ctx.groundAt(q.x, q.z)));
      const center = ctx.pose(point(yard.x, grade + .30, yard.z));
      return { ...yard, ring, y: center.y, center, water,
        obstacle: water ? { key: 'seasonal basin', polygon: hull(ring), from: grade - .15, to: center.y + 1.18 } : null };
    }
  }
  return null;
}

export function renderCourtyard(parent, study, ctx) {
  if (!study) return;
  const { x, z, width, depth, y, ring, use, water } = study;
  const local = (a, b, height) => ctx.pose(point(x + a, y + height, z + b));
  const basin = roundedPlan(width, depth, water ? .65 : .98).map(([a, b]) => local(a, b, water ? -.09 : 0));
  const host = group(parent, courtyardPrograms[use]);
  if (!water) {
    solid(host, [atHeight(ring, y - .23), atHeight(ring, y)], use === 'garden' ? 'green' : 'path', 'Court surface');
    if (use === 'maze') {
      const passages = ctx.routes.flatMap((route) => [route, route.branch].filter(Boolean));
      const gates = districtRoutes.tower.map(({ bearing }) => (bearing * Math.PI / 180 + ctx.a) % tau);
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
      const bot = ladder.clone().addScaledVector(ctx.pose(point(0, 0, 1)).sub(ctx.pointAt).setY(0), side * .25);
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
      seat.rotation.y = -ctx.a;
    }
  }
}

export function renderRoof(parent, body, p, ctx, door) {
  const ring = body.rings.at(-1);
  const mid = center(ring);
  const wide = ctx.pose(point(0, 0, 1)).sub(ctx.pointAt).setY(0).normalize();
  const narrow = point(wide.z, 0, -wide.x);
  const reach = Math.max(...ring.map((q) => Math.abs(q.clone().sub(mid).dot(wide))));
  const breadth = Math.max(...ring.map((q) => Math.abs(q.clone().sub(mid).dot(narrow))));
  const safe = (q, distance = 1.4) => !door || horizontalDistance(q, door.point) > door.width * .62 + distance;
  if (p.roofUse !== 'plain') {
    const host = group(parent, p.roofUse === 'walk' ? 'Roof lookout walk' : 'Roof patio');
    const perimeter = ring.map((q) => mid.clone().lerp(q, .91).setY(q.y + .07));
    const inner = perimeter.map((q) => mid.clone().lerp(q, .68).setY(q.y));
    skin(host, [perimeter, inner], 'path', 'Roof lookout paving', { wrap: true });
    const walk = perimeter.map((q, i) => q.clone().lerp(inner[i], .48));
    const clear = walk.findIndex((q) => !safe(q, .35));
    const loop = Array.from({ length: walk.length }, (_, i) => walk[(Math.max(-1, clear) + i + 1) % walk.length]);
    const stop = loop.findIndex((q) => !safe(q, .35));
    const run = stop < 0 ? loop : loop.slice(0, stop);
    if (run.length > 2) ctx.walks.push({ points: run, width: .83, count: 2, speed: .84 });
    const wind = ctx.environment.wind;
    const selected = new Set();
    const weighted = perimeter.map((q, i) => {
      const next = perimeter[(i + 1) % perimeter.length];
      const radial = q.clone().lerp(next, .50).sub(mid).setY(0).normalize();
      return { i, exposure: radial.dot(wind), fits: safe(q, .25) && safe(next, .25) };
    }).filter(({ fits, exposure }) => fits && exposure > -.04).sort((a, b) => b.exposure - a.exposure);
    const screening = Math.min(1, p.roofWind / 100 * .79 + ctx.environment.settings.wind / 100 * .34
      + ctx.environment.enclosure * .16);
    for (const { i } of weighted.slice(0, Math.round(weighted.length * screening))) selected.add(i);
    const roofHeight = 1.10 + screening * .80;
    const glass = group(host, 'Windward clear-view roof screens');
    for (const i of selected) {
      const a = perimeter[i], b = perimeter[(i + 1) % perimeter.length];
      const topA = a.clone().setY(a.y + roofHeight), topB = b.clone().setY(b.y + roofHeight);
      skin(glass, [[a.clone().setY(a.y + .23), b.clone().setY(b.y + .23)], [topA, topB]], 'viewScreen', 'Clear wind baffle');
      beam(glass, a, topA, .055, 'shade', 'Screen jamb', 4);
      beam(glass, topA, topB, .043, 'shade', 'Screen top rail', 5);
    }
    const seat = mid.clone().addScaledVector(wind, -.32 * Math.min(breadth, reach));
    if (p.roofUse === 'patio' && safe(seat)) {
      for (const sign of [-1, 1]) {
        const q = seat.clone().addScaledVector(wide, sign * reach * .42).setY(mid.y + .28);
        if (!safe(q)) continue;
        const bench = box(host, q, Math.min(.61, breadth * .55), .44, Math.min(1.75, reach * .70), 'patina', 'Leeward patio bench');
        bench.rotation.y = Math.atan2(wide.x, wide.z);
      }
      const planter = seat.clone().setY(mid.y + .22);
      box(host, planter, Math.min(1.05, breadth), .42, .90, 'green', 'Roof planter');
    } else if (safe(seat)) {
      beam(host, seat.clone().addScaledVector(wide, -.55).setY(mid.y + .99),
        seat.clone().addScaledVector(wide, .55).setY(mid.y + .99), .078, 'shade', 'Facing-view rail');
    }
  }
  if (p.crownForm === 'blade') return;
  const crown = group(parent, { ribbon: 'Ribbon crown', shell: 'Vaulted shell crown',
    visor: 'Cantilevered crown hat', split: 'Split crown fins' }[p.crownForm]);
  if (p.crownForm === 'split') {
    for (const sign of [-1, 1]) {
      const toe = mid.clone().addScaledVector(narrow, sign * breadth * .73);
      if (!safe(toe, .44)) continue;
      const rows = [-1, -.35, .41, 1].map((t) => {
        const q = toe.clone().addScaledVector(wide, t * reach * .80);
        const rise = .46 + (1 - Math.abs(t + .08)) * (1.8 + p.lean / 170);
        const outward = q.clone().addScaledVector(narrow, sign * .23);
        return [q, outward, outward.clone().setY(mid.y + rise), q.clone().setY(mid.y + rise + .12)];
      });
      solid(crown, rows, 'edge', 'Closed crown fin');
    }
    return;
  }
  const overhang = p.crownForm === 'visor' ? 1.07 : .84;
  const position = mid.clone().addScaledVector(wide, reach * .23);
  const canopy = [-1, -.64, -.30, .20, .55, 1].map((t) => {
    const q = position.clone().addScaledVector(wide, t * reach * .56);
    const w = breadth * overhang * mix(.63, 1, 1 - Math.abs(t));
    const y = mid.y + 2.8 + (1 - t * t) * (p.crownForm === 'ribbon' ? .69 : .27);
    const count = 13;
    return Array.from({ length: count }, (_, i) => {
      const u = i / (count - 1) * 2 - 1;
      const arch = ctx.shell.rise * shellArch(ctx.shell, u) * (p.crownForm === 'shell' ? (1.10 - .36 * t * t) : .29);
      return q.clone().addScaledVector(narrow, w * u).setY(y + .125 * t * (1 + u) + arch);
    });
  });
  const footprint = canopy.flat();
  if (!safe(position, .58) || footprint.some((q) => !ctx.envelopeAllowance(q))) return;
  closedShell(crown, canopy, canopy.map((row) => row.map((q) => q.clone().setY(q.y - ctx.shell.gauge))), 'edge', 'Crown canopy');
  for (const i of [1, 4]) {
    const section = canopy[i];
    const a = section[2].clone().setY(section[2].y - ctx.shell.gauge * .82);
    const b = section.at(-3).clone().setY(section.at(-3).y - ctx.shell.gauge * .82);
    for (const head of [a, b]) {
      const foot = head.clone().lerp(mid.clone().setY(head.y), .22).setY(mid.y);
      if (safe(foot, .33)) shellBearing(crown, foot, head, wide, .34, ctx.shell, 'Crown shell springing');
    }
  }
}
