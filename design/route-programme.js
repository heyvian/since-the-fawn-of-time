import { entranceForms, entranceOptions } from '../connections.js';
import { beam, box, closedShell, deck, group, horizontalDistance, lateral, mix, point, skin, solid, tangent } from './geometry.js';
import { inside } from './routes.js';
import { weatheredScreen, weatherTerrace } from './public-realm.js';
import { shellArch } from '../shell-study.js';

function tile(parent, at, direction, width, height, depth, finish, name) {
  const item = box(parent, at, width, height, depth, finish, name);
  item.rotation.y = Math.atan2(direction.x, direction.z);
  return item;
}

function clearOfMass(points, obstacles, y, height) {
  return !obstacles.some(({ polygon, from, to }) =>
    from < y + height && to > y + .16 && points.some((q) => inside(q, polygon, -.04)));
}

function terminal(route, ctx) {
  if (route.entry) return route.entry;
  if (!ctx.courtPoint || !route.through || route.points.length < 9) return null;
  const interior = route.points.slice(4, -4);
  const q = interior.reduce((a, b) => horizontalDistance(a, ctx.courtPoint) < horizontalDistance(b, ctx.courtPoint) ? a : b);
  if (horizontalDistance(q, ctx.courtPoint) > Math.max(13, ctx.dimensions[0] * .23)) return null;
  const i = route.points.indexOf(q);
  return { point: q, normal: tangent(route.points, i).negate(), tangent: lateral(route.points, i), width: route.width, landing: 'ground' };
}

export function arrivalForm(entry, settings, use) {
  const allowed = entranceOptions(entry.landing, use, entry.width);
  const family = settings.entrance;
  return family === 'auto' || (family !== 'plain' && !allowed.includes(family))
    ? allowed[settings.variation % allowed.length] : family;
}

function entrance(parent, route, routes, ctx, finish) {
  const end = terminal(route, ctx);
  if (!end) return;
  const { settings, use } = route;
  const variation = settings.variation;
  const family = arrivalForm(end, settings, use);
  if (route.landingShape || (ctx.terraceClearance && route.through)) return;
  route.entrance = family;
  if (family === 'plain') return;

  const q = end.point;
  const normal = end.normal;
  const across = end.tangent;
  const half = Math.max(1.12, end.width * .51 + .23);
  const { horizontal, sun, settings: weather } = ctx.environment;
  const depthExtra = sun.y > .08 ? Math.max(0, normal.dot(horizontal)) * weather.shade / 100 * 1.0 : 0;
  const length = mix(2.25, 4.55, (variation % 5) / 4) * (family === 'terrace' ? .81 : 1) + depthExtra;
  const flaring = .12 + (variation % 4) * .13;
  const height = family === 'lobby' ? 3.75 + (variation % 3) * .35 : 3.0 + (variation % 4) * .25;
  const stations = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const axis = q.clone().addScaledVector(normal, (end.deck ? .03 : .24) + length * t);
    const path = route.branch?.points ?? route.points;
    const nearest = path.reduce((a, b) => horizontalDistance(a, axis) <= horizontalDistance(b, axis) ? a : b);
    axis.y = Math.abs(nearest.y - q.y) < .75 ? nearest.y : q.y;
    const w = half + flaring * t * t;
    return { axis, w, t };
  });
  const edge = (station, sign) => station.axis.clone().addScaledVector(across, sign * station.w);
  const bounds = stations.flatMap((station) => [edge(station, -1), edge(station, 1)]);
  const otherPaths = routes.flatMap((r) => r === route ? [] : [r, r.branch].filter(Boolean));
  const conflict = otherPaths.some((r) => r.points.some((v) => v.y > q.y - .45 && v.y < q.y + height + .25
    && bounds.some((edge) => horizontalDistance(edge, v) < r.width * .50 + .22)));
  if (conflict || !clearOfMass(bounds, ctx.obstacles, q.y, height)
    || (ctx.terraceClearance && !ctx.terraceClearance.structureClears(bounds, q.y, q.y + height + 1))) {
    route.entrance = 'plain';
    return;
  }
  const host = group(parent, entranceForms[family]);
  if (!end.deck && (end.landing === 'ground' || family === 'terrace')) {
    for (const sign of [-1, 1]) {
      const strip = stations.map((station) => edge(station, sign).addScaledVector(across, sign * .10));
      deck(host, strip, (t) => .72 + .45 * t, .21, finish, 'Entrance paving shoulder');
    }
  }
  if (family === 'terrace') return;

  const raised = (p, h) => p.clone().setY(p.y + h);
  const lengthwise = family === 'colonnade' ? [0, 4, 8] : [0, 8];
  if (family === 'arch') {
    const location = stations[6];
    const rib = Array.from({ length: 17 }, (_, i) => {
      const angle = Math.PI * i / 16;
      const p = location.axis.clone().addScaledVector(across, location.w * Math.cos(angle));
      return raised(p, 2.12 + Math.sin(angle) * (height - 2.12));
    });
    for (let i = 1; i < rib.length; i += 1) beam(host, rib[i - 1], rib[i], .28, 'edge', 'Segmental entrance arch', 6);
    for (const sign of [-1, 1]) beam(host, edge(location, sign), raised(edge(location, sign), 2.16), .29, 'edge', 'Arch spring', 6);
  }
  for (const i of ['shell', 'arch'].includes(family) ? [] : lengthwise) {
    for (const sign of [-1, 1]) {
      const foot = edge(stations[i], sign);
      const head = foot.clone().addScaledVector(across, sign * .03);
      beam(host, foot, raised(head, height - .15), family === 'colonnade' ? .34 : .18, 'shade', 'Entrance support', 6);
    }
  }
  if (family === 'lobby') {
    for (const sign of [-1, 1]) {
      const wall = stations.map((station) => {
        const side = edge(station, sign);
        return [raised(side, .17), raised(side, height - .20)];
      });
      skin(host, wall, 'glass', 'Lobby sidelights');
    }
  }
  const rows = stations.map((station) => Array.from({ length: 11 }, (_, i) => {
    const f = i / 5 - 1;
    const p = station.axis.clone().addScaledVector(across, f * (station.w + .25));
    const fold = ctx.shell.rise * shellArch(ctx.shell, f) * (family === 'shell'
      ? .83 + flaring + .59 * Math.sin(station.t * Math.PI) : family === 'arch' ? .67 : .36) + .28 * station.t * f;
    return raised(p, height + fold);
  }));
  const lower = rows.map((row) => row.map((q) => q.clone().setY(q.y - Math.min(.34, ctx.shell.gauge))));
  closedShell(host, rows, lower, 'edge', 'Closed entrance shell');
  if (family === 'shell' || family === 'arch') {
    for (const sign of [-1, 1]) {
      const index = sign < 0 ? 0 : rows[0].length - 1;
      const surface = group(host, 'Folded shell springing');
      const base = edge(stations[3], sign).addScaledVector(across, sign * .28);
      const anchor = rows[3][index].clone().setY(rows[3][index].y - .09);
      const ribs = Array.from({ length: 8 }, (_, i) => {
        const t = i / 7;
        const q = base.clone().lerp(anchor, t).addScaledVector(across, sign * .25 * Math.sin(t * Math.PI));
        const span = .18 + t * t * (1.08 + flaring);
        const depth = mix(.22, .13, t);
        return [q.clone().addScaledVector(normal, -span), q.clone().addScaledVector(normal, span),
          q.clone().addScaledVector(normal, span).addScaledVector(across, sign * depth),
          q.clone().addScaledVector(normal, -span).addScaledVector(across, sign * depth)];
      });
      solid(surface, ribs, 'edge', 'Shell springer from footing to eave');
    }
  }
}

const optional = {
  arrival: ['bench', 'planter', 'bench'],
  promenade: ['bench', 'planter', 'bikes'],
  market: ['stall', 'bench', 'stall', 'planter'],
  cycle: ['bikes', 'bench', 'bikes'],
  quiet: ['bench', 'planter', 'bikes'],
};
const sizes = { bench: [1.32, 2.8], planter: [1.61, 3.1], bikes: [2.14, 3.2], stall: [2.37, 3.8], plaza: [2.65, 4.4] };

function furnish(host, kind, q, along, across, shell) {
  function part(width, height, depth, rise, finish, name, offset = 0) {
    const position = q.clone().addScaledVector(along, offset).setY(q.y + rise);
    tile(host, position, along, width, height, depth, finish, name);
  }
  if (kind === 'bench') {
    part(.56, .16, 2.30, .46, 'patina', 'Bench seat');
    part(.16, .31, 2.30, .76, 'patina', 'Bench back');
    for (const sign of [-1, 1]) part(.48, .39, .18, .22, 'shade', 'Bench legs', .79 * sign);
  } else if (kind === 'planter') {
    part(1.08, .46, 2.65, .23, 'clay', 'Planter wall');
    part(.89, .28, 2.43, .48, 'green', 'Planting');
    for (const sign of [-1, 1]) part(.53, .31, .61, .58, 'green', 'Low planting', .69 * sign);
  } else if (kind === 'bikes') {
    for (const offset of [-.78, 0, .78]) {
      const mid = q.clone().addScaledVector(along, offset);
      const left = mid.clone().addScaledVector(across, -.26);
      const right = mid.clone().addScaledVector(across, .26);
      const leftTop = left.clone().setY(q.y + .74), rightTop = right.clone().setY(q.y + .74);
      beam(host, left, leftTop, .049, 'shade', 'Bicycle parking hoop', 5);
      beam(host, right, rightTop, .049, 'shade', 'Bicycle parking hoop', 5);
      beam(host, leftTop, rightTop, .049, 'shade', 'Bicycle parking hoop', 5);
    }
  } else if (kind === 'stall') {
    renderMarketStall(host, q, along, across, shell);
  } else {
    part(.85, .31, 2.95, .16, 'patina', 'Gathering terrace seat');
    part(.85, .31, 2.95, .46, 'patina', 'Second tier of gathering seats');
  }
}

export function renderMarketStall(parent, q, along, across, shell, size = 1) {
  const host = group(parent, 'Canopied market stall');
  const at = (u, v, h) => q.clone().addScaledVector(along, u * size).addScaledVector(across, v * size)
    .setY(q.y + h * size);
  tile(host, at(0, .23, .47 / size), along, .63 * size, .85, 2.48 * size, 'patina', 'Market counter');
  for (const [i, offset] of [-.71, .71].entries()) {
    const rows = Array.from({ length: 7 }, (_, r) => Array.from({ length: 9 }, (_, j) => {
      const u = j / 4 - 1, v = (r / 6 - .5) * 1.38;
      return at(offset + v, u * (1 + .09 * Math.cos(v * Math.PI)), (2.21 + .42 * shell.rise * shellArch(shell, u)
        + v * u * .16) / size);
    }));
    closedShell(host, rows, rows.map((row) => row.map((p) => p.clone().setY(p.y - shell.gauge * .29))),
      i === 0 ? 'marketCanvas' : 'marketCanvasAlt', 'Folded market shelter');
  }
  const back = [-1.38, 0, 1.38].map((u) => [at(u, .58, 0), at(u, .79, .82 / size), at(u, .95, 2.24 / size)]);
  closedShell(host, back, back.map((row) => row.map((p) => p.clone().addScaledVector(across, .07))),
    'marketCanvasAlt', 'Market shelf and shell springing');
}

export function renderRouteProgramme(parent, route, routes, ctx, widthAt, finish) {
  if (route.tunnel) return;
  entrance(parent, route, routes, ctx, finish);
  const { points, settings } = route;
  const { encounter, patina } = ctx.iteration.research;
  const publicUse = ['market', 'arrival', 'promenade'].includes(route.use);
  const plazas = publicUse && encounter > 43 ? Math.round(encounter / 39) : 0;
  const budget = Math.round(settings.furnishings / 100 * (points.length > 36 ? 5 : 3)) + plazas;
  route.furniture = [];
  route.stays = [];
  route.plazas = 0;
  route.patinaCells = 0;
  route.weatherShelters = 0;
  if (!budget || points.length < 7) return;
  const options = optional[route.use] ?? optional.promenade;
  const others = routes.flatMap((r) => r === route ? (r.branch ? [r.branch] : []) : [r, r.branch].filter(Boolean));
  const made = [];
  const placed = ctx.routeFurnished ??= [];
  const last = points.length - 1;
  const stops = Array.from({ length: last - 5 }, (_, i) => i + 3)
    .sort((a, b) => horizontalDistance(points[a], ctx.pointAt) - horizontalDistance(points[b], ctx.pointAt));
  const siteReach = Math.max(16, Math.min(46, Math.max(ctx.dimensions[0], ctx.dimensions[1]) * .44));
  for (const i of stops) {
    if (made.length >= budget) break;
    const q = points[i];
    if (route.landingShape && horizontalDistance(q, route.entry.point) < route.landingShape.length + 2) continue;
    if (horizontalDistance(q, ctx.pointAt) > siteReach || made.some((p) => horizontalDistance(q, p) < 5.7)
      || (route.entry && horizontalDistance(q, route.entry.point) < 5.5)) continue;
    const run = horizontalDistance(points[i - 2], points[i + 2]);
    if (Math.abs(points[i + 2].y - points[i - 2].y) > Math.max(.12, run * .10)) continue;
    const along = tangent(points, i);
    const across = lateral(points, i);
    const width = widthAt(i / last);
    const allowed = options.filter((kind) => width >= (kind === 'stall' ? 5.1 : kind === 'bikes' ? 2.45 : 2.1));
    const kind = route.plazas < plazas && width >= 3.6 && (route.use !== 'market' || made.length > 0)
      ? 'plaza' : allowed[made.length % allowed.length];
    if (!kind) continue;
    const scale = kind === 'plaza' ? mix(.95, 1.67, encounter / 100) : 1;
    const [depth, length] = sizes[kind].map((value) => value * scale);
    for (const sign of i % 2 ? [-1, 1] : [1, -1]) {
      const shift = sign * (width / 2 + depth * .53 + .18);
      const spot = q.clone().addScaledVector(across, shift).setY(q.y + .045);
      const footprint = [-1, 1].flatMap((s) => [-1, 1].map((t) =>
        spot.clone().addScaledVector(across, s * depth * .49).addScaledVector(along, t * length * .5)));
      const intrudes = points.some((station, at) => Math.abs(at - i) > 1 && Math.abs(station.y - q.y) < 2.6
        && horizontalDistance(station, spot) < widthAt(at / last) * .5 + depth * .42);
      if (intrudes || placed.some(({ point, radius }) => Math.abs(point.y - q.y) < 2.6
        && horizontalDistance(point, spot) < radius + length * .52)
        || footprint.some((point) => ctx.districtSurface(point))
        || (ctx.terraceClearance && !ctx.terraceClearance.structureClears(footprint, q.y, q.y + (kind === 'stall' ? 2.6 : 1.15)))
        || !clearOfMass(footprint, ctx.obstacles, q.y, kind === 'stall' ? 2.6 : 1.1)
        || [...others, ...(ctx.socialLinks ?? [])].some((r) => r.points.some((station) => Math.abs(station.y - q.y) < 2.6
          && horizontalDistance(station, spot) < r.width * .55 + depth * .55))) continue;
      const layby = group(parent, kind === 'stall' ? 'Market terrace' : kind === 'plaza' ? 'Encounter plaza' : 'Furnished lay-by');
      tile(layby, spot.clone().addScaledVector(across, -sign * .18).setY(q.y - .055), along,
        depth + .51, .18, length, finish, 'Paved terrace');
      furnish(layby, kind, spot, along, across, ctx.shell);
      if (['stall', 'plaza', 'bench'].includes(kind)) {
        const mid = q.clone().addScaledVector(across, sign * (width / 2 - .24));
        const dest = spot.clone().addScaledVector(across, -sign * (kind === 'stall' ? .72 : .69));
        route.stays.push({ index: i, kind: kind === 'stall' ? 'market' : 'terrace',
          capacity: kind === 'bench' ? 2 : 3, points: [q, mid, dest], facing: spot });
      }
      if (kind === 'plaza') route.plazas += 1;
      if (kind === 'plaza' || kind === 'bench') {
        const roofSafe = footprint.every((v) => ctx.envelopeAllowance(v.clone().setY(v.y + 2.9)));
        if (roofSafe && (!ctx.terraceClearance || ctx.terraceClearance.structureClears(footprint, q.y, q.y + 3.15))
          && weatherTerrace(layby, spot, along, across, length, depth, ctx)) route.weatherShelters += 1;
      }
      if (patina > 43 && publicUse && !route.patinaCells && kind !== 'stall') {
        const support = spot.clone().addScaledVector(across, sign * depth * .42);
        route.patinaCells += weatheredScreen(layby, support, along, across.clone().multiplyScalar(sign), length, patina / 100);
      }
      const grade = ctx.groundAt(spot.x, spot.z);
      if (spot.y - grade > 1.10) {
        beam(layby, spot.clone().setY(grade), spot.clone().setY(q.y - .13), .33, 'shade', 'Terrace support', 6);
      }
      route.furniture.push(kind);
      made.push(q);
      placed.push({ point: spot, radius: length * .56 });
      break;
    }
  }
}
