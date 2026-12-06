import { beam, clamp, closedShell, deck, group, horizontalDistance, lateral, mix, shellBearing, skin, tangent } from './geometry.js';
import { gradeProfile, sweptCrossings } from './routes.js';
import { shellArch } from '../shell-study.js';

export function weatheredScreen(parent, spot, along, across, width, exposure) {
  const host = group(parent, 'Cellular patina screen');
  const scale = Math.min(width, 4.8);
  const height = 1.72 + exposure * .50;
  const columns = 4 + Math.round(exposure * 2);
  const length = columns * 3;
  function jitter(n) { return ((n * 119 + n * n * 29 + 73) % 101) / 101; }
  const seeds = Array.from({ length }, (_, i) => [
    (i % columns + mix(.22, .78, jitter(i + 4))) / columns,
    (Math.floor(i / columns) + mix(.19, .81, jitter(i + 183))) / 3,
  ]);
  function clip(polygon, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const limit = (b[0] ** 2 + b[1] ** 2 - a[0] ** 2 - a[1] ** 2) / 2;
    const value = ([x, y]) => x * dx + y * dy - limit;
    return polygon.flatMap((q, i) => {
      const v = polygon[(i + 1) % polygon.length];
      const x = value(q), y = value(v);
      const crossing = x * y < 0 ? [mix(q[0], v[0], x / (x - y)), mix(q[1], v[1], x / (x - y))] : null;
      return [x <= 0 ? q : null, crossing].filter(Boolean);
    });
  }
  const spatial = (u, v, depth = 0) => spot.clone().addScaledVector(along, (u - .5) * scale)
    .addScaledVector(across, depth).setY(spot.y + .17 + v * height);
  for (const [i, a] of seeds.entries()) {
    let poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const b of seeds) if (a !== b && poly.length) poly = clip(poly, a, b);
    if (poly.length < 3) continue;
    const wear = clamp(exposure * (.46 + .47 * (1 - a[1])) * mix(.77, 1.16, jitter(i + 31)), .22, .78);
    const outer = poly.map(([x, y]) => spatial(x, y));
    const hole = poly.map(([x, y]) => spatial(mix(a[0], x, wear), mix(a[1], y, wear), -.16));
    skin(host, [outer, hole], 'patina', 'Recessed and perforated wear cell', { wrap: true });
    const lining = hole.map((q) => q.clone().addScaledVector(across, -.13));
    skin(host, [hole, lining], 'shade', 'Deep reveal', { wrap: true });
  }
  for (const u of [0, 1]) beam(host, spatial(u, 0), spatial(u, 1), .084, 'shade', 'Screen jamb', 5);
  return seeds.length;
}

export function weatherTerrace(parent, spot, along, across, length, depth, ctx) {
  const { settings, horizontal, wind, enclosure, sun } = ctx.environment;
  const y = spot.y;
  const canShade = settings.shade > 28 && sun.y > .15 && Math.abs(horizontal.dot(across)) > .28;
  const canScreen = (settings.wind > 32 || enclosure > .29) && Math.abs(wind.dot(across)) > .26;
  if (!canShade && !canScreen) return false;
  const host = group(parent, 'Climate-shaped gathering shelter');
  const sunny = Math.sign(horizontal.dot(across));
  const windy = Math.sign(wind.dot(across));
  const above = (q, h) => q.clone().setY(y + h);
  const pins = [spot.clone().addScaledVector(along, -length * .46), spot.clone().addScaledVector(along, length * .46)];
  if (canShade) {
    const reach = mix(.39, .79, settings.shade / 100);
    const rows = [pins[0], spot, pins[1]].map((q, i) => Array.from({ length: 9 }, (_, j) => {
      const u = j / 8;
      return above(q.clone().addScaledVector(across, sunny * depth * mix(-.38, reach, u)),
        mix(2.82, 3.01, u) + (.19 + (i === 1 ? .36 : 0)) * ctx.shell.rise * shellArch(ctx.shell, 2 * u - 1));
    }));
    closedShell(host, rows, rows.map((row) => row.map((q) => q.clone().setY(q.y - ctx.shell.gauge * .38))),
      'sail', 'Solar-oriented terrace shell');
    for (const p of pins) {
      const foot = p.clone().addScaledVector(across, sunny * depth * .39);
      shellBearing(host, foot, above(foot, 2.97), along, .30, ctx.shell, 'Terrace shell springing');
    }
  }
  if (canScreen) {
    const side = pins.map((p) => p.clone().addScaledVector(across, windy * depth * .46));
    const h = mix(1.35, 2.17, Math.max(settings.wind / 100, enclosure));
    const bite = mix(.90, .62, settings.porosity / 100);
    skin(host, [side.map((q) => above(q, .28)), side.map((q) => above(q, h * bite))], 'viewScreen', 'Leeward seating screen');
  }
  return true;
}

export function renderEncounterLinks(parent, routes, ctx, finishFor) {
  const intensity = ctx.iteration.research.encounter;
  if (intensity < 61) return [];
  const candidates = [];
  for (const [i, a] of routes.entries()) {
    if (a.tunnel || a.points.length < 8) continue;
    for (const b of routes.slice(i + 1)) {
      if (b.tunnel || b.points.length < 8) continue;
      const first = a.points.slice(3, -3).filter((_, j) => j % Math.max(2, Math.floor(a.points.length / 17)) === 0);
      const second = b.points.slice(3, -3).filter((_, j) => j % Math.max(2, Math.floor(b.points.length / 17)) === 0);
      for (const u of first) {
        for (const v of second) {
          const length = horizontalDistance(u, v);
          const rise = Math.abs(u.y - v.y);
          if (length < Math.max(4.2, (a.width + b.width) * .54) || length > mix(7.5, 17, intensity / 100)
            || rise > 3.25 || horizontalDistance(u, ctx.pointAt) > 32 || horizontalDistance(v, ctx.pointAt) > 32) continue;
          const heading = v.clone().sub(u).setY(0).normalize();
          if (Math.abs(heading.dot(tangent(a.points, a.points.indexOf(u)))) > .84
            || Math.abs(heading.dot(tangent(b.points, b.points.indexOf(v)))) > .84) continue;
          const width = Math.min(2.65, a.width * .75, b.width * .75);
          const lower = u.y <= v.y;
          if (width < 1.62) continue;
          const east = (lower ? v : u).clone();
          const west = (lower ? u : v).clone();
          const straight = Array.from({ length: 18 }, (_, j) => west.clone().lerp(east, j / 17));
          const ramp = gradeProfile(straight, (_, t) => mix(west.y, east.y, t));
          const crossings = ramp ?? straight;
          if (sweptCrossings(crossings, () => width + .45, ctx.obstacles).length) continue;
          if (routes.some((r) => r !== a && r !== b && r.points.some((q) => crossings.some((p) =>
            Math.abs(p.y - q.y) < 2.50 && horizontalDistance(p, q) < width * .53 + r.width * .54)))) continue;
          const treads = Math.ceil(rise / .17);
          if (!ramp && (intensity < 77 || length < treads * .285 + 2.35)) continue;
          candidates.push({ a, b, west, east, width, treads, ramp, straight, length,
            score: length + (ramp ? 0 : 4) + horizontalDistance(west, ctx.pointAt) * .25 });
        }
      }
    }
  }
  const built = [];
  const budget = intensity >= 88 ? 2 : 1;
  for (const item of candidates.sort((a, b) => a.score - b.score)) {
    if (built.length >= budget) break;
    if (built.some(({ points }) => points.some((q) => horizontalDistance(q, item.west) < 5 || horizontalDistance(q, item.east) < 5))) continue;
    const host = group(parent, item.ramp ? 'Inter-route graded connection' : 'Encounter stair and landings');
    const { straight, west, east, width, ramp, treads } = item;
    const finish = finishFor(item.a.tier);
    if (ramp) deck(host, ramp.map((q) => q.clone().setY(q.y + .035)), () => width, .24, finish, 'Graded link between routes');
    else {
      const heading = east.clone().sub(west).setY(0).normalize();
      const foot = west.clone().addScaledVector(heading, 1.11);
      const head = east.clone().addScaledVector(heading, -1.11);
      deck(host, [west.clone().setY(west.y + .034), foot.clone().setY(foot.y + .034)], () => width, .20, finish, 'Level stair landing');
      deck(host, [head.clone().setY(head.y + .034), east.clone().setY(east.y + .034)], () => width, .20, finish, 'Level stair landing');
      for (let j = 0; j < treads; j += 1) {
        const a = foot.clone().lerp(head, j / treads);
        const b = foot.clone().lerp(head, (j + 1) / treads);
        const height = b.y + .039;
        deck(host, [a.setY(height), b.setY(height)], () => width, .35, 'edge', 'Public stair tread');
      }
    }
    for (const sign of [-1, 1]) {
      const a = west.clone().addScaledVector(lateral(straight, 0), sign * width / 2).setY(west.y + .92);
      const b = east.clone().addScaledVector(lateral(straight, 0), sign * width / 2).setY(east.y + .92);
      beam(host, a, b, .060, 'shade', 'Handrail', 5);
    }
    built.push({ mode: ramp ? 'graded' : 'stair', points: ramp ?? straight, length: item.length, width,
      tiers: [item.a.tier, item.b.tier] });
  }
  return built;
}
