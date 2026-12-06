import { beadsFor } from '../connections.js';
import { clamp, horizontalDistance, mix, smooth, tau } from './geometry.js';

const box = [[0, 0], [0, 1], [1, 1], [1, 0]];
const random = (x, y, seed) => {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 9.461) * 43758.5453;
  return n - Math.floor(n);
};

export function envelopeCell(quad, u, v) {
  return quad[0].clone().lerp(quad[3], u).lerp(quad[1].clone().lerp(quad[2], u), v);
}

export function wallIsOpaque(body, p, floor, column) {
  const t = floor / (body.rings.length - 1);
  const seam = (p.gesture / 100 - .42) * smooth(t) * (body.side ?? 1) * .57;
  const pulse = Math.sin((column / body.rings[0].length + seam) * tau * (p.language === 'porous' ? 3 : 2) - .70);
  return body.belts ? !body.belts.includes(floor) && (floor > 0 || pulse > -.26)
    : pulse > (p.language === 'folded' ? .12 : .45 - .19 * mix(.1, .9, p.lobe / 100));
}

function bisect(ring, center, other, metric) {
  const dx = (other[0] - center[0]) * metric, dy = other[1] - center[1];
  const bisector = (dx * (other[0] + center[0]) + dy * (other[1] + center[1])) / 2;
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const a = bisector - p[0] * dx - p[1] * dy;
    const b = bisector - q[0] * dx - q[1] * dy;
    const cut = (a < 0) === (b < 0) ? [] : [[mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))]];
    return a >= 0 ? [p, ...cut] : cut;
  });
}

export function panelSpan(p) {
  return mix(4.3, .62, (p.fieldScale ?? 40) / 100);
}

function polygonArea(cell) {
  return Math.abs(cell.reduce((sum, p, i) => {
    const q = cell[(i + 1) % cell.length];
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0)) / 2;
}

const fieldCache = new Map();
function layout(type, width, height, target, seed) {
  const across = Math.max(1, Math.min(7, Math.round(width / target)));
  const high = Math.max(1, Math.min(6, Math.round(height / (target * (width < target * .60 ? 1.35 : .85)))));
  const aspect = Math.max(.125, Math.round(width / Math.max(.07, height) * 8) / 8);
  const variant = type === 'hex' ? 0 : seed % 23;
  const key = [type, across, high, aspect, variant].join('/');
  if (fieldCache.has(key)) return fieldCache.get(key);
  const variation = { hex: 0, warped: .26, voronoi: .61, branching: .43 }[type];
  let seeds = [];
  for (let row = 0; row < high; row += 1) {
    for (let col = 0; col < across; col += 1) {
      const stagger = across > 1 ? (row % 2 ? .22 : -.22) : 0;
      const jitter = (seed) => random(col, row, variant + seed) - .50;
      const branch = type === 'branching' ? Math.sin(row * 1.6 + variant * .81) * .12 : 0;
      seeds.push([(col + .5 + stagger + variation * jitter(1) + branch) / across,
        (row + .5 + variation * jitter(2)) / high]);
    }
  }
  let cells;
  while (true) {
    cells = seeds.map((seed) => seeds.reduce((cell, other) => other === seed ? cell : bisect(cell, seed, other, aspect ** 2), box));
    const minimum = .36 / (across * high);
    const rejected = cells.map(polygonArea).reduce((sliver, area, i) => area < minimum && (sliver < 0 || area < polygonArea(cells[sliver])) ? i : sliver, -1);
    if (rejected < 0 || seeds.length === 1) break;
    seeds = seeds.filter((_, i) => i !== rejected);
  }
  const panes = cells.map((cell) => ({
    cell, hub: cell.reduce(([x, y], [u, v]) => [x + u / cell.length, y + v / cell.length], [0, 0]),
  }));
  if (fieldCache.size > 1900) fieldCache.clear();
  fieldCache.set(key, panes);
  return panes;
}

export function addCellField(quad, normal, kind, p, seed, cladding, add, allowance, relief = 0, profile) {
  const width = (horizontalDistance(quad[0], quad[3]) + horizontalDistance(quad[1], quad[2])) * .5;
  const height = (Math.abs(quad[1].y - quad[0].y) + Math.abs(quad[2].y - quad[3].y)) * .5;
  if (width < .19 || height < .19) {
    add(quad, cladding ? 0 : 1);
    return;
  }
  const glass = p.glazingStyle === 'full' ? .91 : p.glazingStyle === 'framed' ? .71 : .84;
  for (const { cell, hub } of layout(kind, width, height, panelSpan(p), seed)) {
    const space = kind === 'branching' ? (cladding ? .70 : glass - .12 + random(hub[0], hub[1], seed) * .15)
      : cladding ? .89 : glass;
    const lift = cladding ? .08 + relief : -.025 + relief;
    const place = (u, v) => envelopeCell(quad, u, v);
    const pane = cell.map(([u, v]) => [mix(hub[0], u, space), mix(hub[1], v, space), lift]);
    if (profile) {
      for (let i = 0; i < cell.length; i += 1) {
        const j = (i + 1) % cell.length;
        beadPatch(profile, [[...cell[i], 0], [...cell[j], 0], pane[j], pane[i]], 0, add);
      }
      beadPatch(profile, pane, cladding ? 0 : 1, add);
    } else {
      const outer = cell.map(([u, v]) => place(u, v));
      const inset = pane.map(([u, v]) => place(u, v));
      const proposed = inset.map((q) => q.clone().addScaledVector(normal, lift));
      const inner = lift < 0 || proposed.every(allowance) ? proposed : inset;
      for (let i = 0; i < cell.length; i += 1) {
        const j = (i + 1) % cell.length;
        add([outer[i], outer[j], inner[j], inner[i]], 0);
      }
      add(inner, cladding ? 0 : 1);
    }
    if (kind === 'branching' && cell.length >= 4 && random(hub[0], hub[1], seed) > .26) {
      const tip = cell.reduce((a, b) => a[1] < b[1] ? a : b);
      const forks = cell.filter((q) => q[1] > hub[1]).sort((a, b) => a[0] - b[0]);
      if (forks.length < 2) continue;
      const roots = [tip, forks[0], forks.at(-1)];
      const hubV = mix(hub[1], tip[1], .13);
      const raised = (u, v) => [u, v, lift + .018];
      for (const [j, end] of roots.entries()) {
        const u = mix(hub[0], end[0], space * .96), v = mix(hub[1], end[1], space * .96);
        const dx = u - hub[0], dy = v - hubV;
        const stem = j === 0 ? .020 : .012;
        const du = -dy * stem, dv = dx * stem;
        const fork = [raised(hub[0] + du, hubV + dv), raised(u + du * .4, v + dv * .4),
          raised(u - du * .4, v - dv * .4), raised(hub[0] - du, hubV - dv)];
        if (profile) beadPatch(profile, fork, 0, add);
        else add(fork.map(([u, v, h]) => place(u, v).addScaledVector(normal, h)), 0);
      }
    }
  }
}

export function faceWave(p, fraction, height, kind) {
  const n = { grid: 2, hex: 6, warped: 5, voronoi: 4, branching: 3 }[kind] ?? 2;
  const drift = kind === 'grid' || kind === 'hex' ? 0 : Math.sin(height * tau * 1.5) * .32;
  return .50 + .50 * Math.cos(fraction * tau * n + drift + height * (p.seamStagger ?? 0) / 100);
}


function startSeam(p, course) {
  const stagger = (course % 3) / 3 + Math.sin(course * .62) * .32;
  return ((p.seamRotation ?? 0) / 360 + stagger * (p.seamStagger ?? 0) / 100 * .49 + 2) % 1;
}

export function printApplies(p, cladding) {
  const scope = p?.printScope ?? 'both';
  return Boolean(p?.printAmount && (scope === 'both' || scope === (cladding ? 'cladding' : 'glazing')));
}

const roundSection = [0, .025, .07, .16, .31, .5, .69, .84, .93, .975, 1];
const detailedSection = [0, .009, .025, .06, .115, .19, .28, .39, .5, .61, .72, .81, .885, .94, .975, .991, 1];

export function beadSurface(quad, normal, p, { floor, column, columns = 1, count, coreAt, fade }, allows) {
  const perFloor = beadsFor(p);
  const peak = Math.min(1.6, Math.abs(quad[1].y - quad[0].y) / perFloor * .34) * p.printAmount / 100;
  const bottom = floor * perFloor, top = bottom + perFloor;
  const courseAt = (v) => Math.floor(bottom + perFloor * v);
  const seamAt = (v) => startSeam(p, courseAt(v));
  const stations = [0, 1];
  const section = perFloor <= 2 ? detailedSection : roundSection;
  for (let i = Math.floor(bottom); i < top; i += 1) {
    for (const f of section) {
      const t = (i + f - bottom) / perFloor;
      if (t > 1e-7 && t < 1 - 1e-7 && t > stations.at(-2) + 1e-7) stations.splice(-1, 0, t);
    }
  }
  const at = (u, v, relief = 0, course = courseAt(v)) => {
    const q = envelopeCell(quad, u, v);
    const direction = coreAt ? q.clone().sub(coreAt(v)).setY(0).normalize() : normal;
    const fraction = clamp(bottom + perFloor * v - course, 0, 1);
    const arc = 2 * fraction - 1;
    const polar = (column + u * columns) / count;
    const seam = startSeam(p, course);
    const distance = Math.abs(((polar - seam + 1.5) % 1) - .5);
    const groove = 1 - .28 * (1 - smooth(clamp(distance / .014, 0, 1)));
    const extent = peak * Math.sqrt(Math.max(0, 1 - arc * arc)) * groove * (fade ? fade(u) : 1);
    const lift = extent + clamp(relief, -.26, Math.min(.22, peak * .21)) * Math.sqrt(Math.max(0, 1 - arc * arc));
    if (Math.abs(lift) < 1e-9) return q;
    const outside = q.clone().addScaledVector(direction, lift);
    if (lift < 0 || allows(outside)) return outside;
    let lo = 0, hi = lift;
    for (let i = 0; i < 7; i += 1) {
      const mid = (lo + hi) / 2;
      if (allows(q.clone().addScaledVector(direction, mid))) lo = mid;
      else hi = mid;
    }
    return q.addScaledVector(direction, lo);
  };
  function seamCuts(v) {
    const cuts = [0];
    for (const shift of [-1, 0, 1]) {
      const seam = (seamAt(v) + shift) * count;
      for (const delta of [-.014, 0, .014]) {
        const u = (seam + count * delta - column) / columns;
        if (u > 1e-6 && u < 1 - 1e-6) cuts.push(u);
      }
    }
    return [...cuts.sort((a, b) => a - b), 1];
  }
  return { at, stations, courseAt, seamCuts };
}

// Clip in façade coordinates so panels, glazing and returns use the same bead sections.
function trim(points, axis, value, sign) {
  return points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length];
    const x = (a[axis] - value) * sign, y = (b[axis] - value) * sign;
    if (x * y >= -1e-16) return x >= -1e-8 ? [a] : [];
    const t = x / (x - y);
    const cross = a.map((n, j) => mix(n, b[j], t));
    return x >= 0 ? [a, cross] : [cross];
  });
}

export function beadPatch(profile, points, type, add) {
  const minY = Math.min(...points.map((p) => p[1]));
  const maxY = Math.max(...points.map((p) => p[1]));
  for (let i = 1; i < profile.stations.length; i += 1) {
    const low = profile.stations[i - 1], high = profile.stations[i];
    if (high - low < 1e-8 || high < minY + 1e-8 || low > maxY - 1e-8) continue;
    const strip = trim(trim(points, 1, low, 1), 1, high, -1);
    if (strip.length < 3) continue;
    const middle = (low + high) / 2;
    const course = profile.courseAt(middle);
    const cuts = profile.seamCuts(middle);
    for (let j = 1; j < cuts.length; j += 1) {
      const face = trim(trim(strip, 0, cuts[j - 1], 1), 0, cuts[j], -1);
      if (face.length >= 3 && polygonArea(face) > 1e-10) add(face.map(([u, v, relief]) => profile.at(u, v, relief, course)), type);
    }
  }
}

export function beadPanel(profile, cladding, framed, relief, add) {
  if (!framed && !relief) {
    beadPatch(profile, box.map(([u, v]) => [u, v, 0]), cladding ? 0 : 1, add);
    return;
  }
  const frame = framed ? .085 : .065;
  const pane = box.map(([u, v]) => [mix(frame, 1 - frame, u), mix(frame, 1 - frame, v), relief]);
  for (let i = 0; i < box.length; i += 1) {
    const next = (i + 1) % box.length;
    beadPatch(profile, [[...box[i], 0], [...box[next], 0], pane[next], pane[i]], cladding || framed ? 0 : 1, add);
  }
  beadPatch(profile, pane, cladding ? 0 : 1, add);
}

export function beadReturn(profile, quad, u, add) {
  for (let i = 1; i < profile.stations.length; i += 1) {
    const a = profile.stations[i - 1], b = profile.stations[i];
    const seam = [envelopeCell(quad, u, a), envelopeCell(quad, u, b)];
    const edge = [profile.at(u, a), profile.at(u, b)];
    const openA = edge[0].distanceToSquared(seam[0]) > 1e-10;
    const openB = edge[1].distanceToSquared(seam[1]) > 1e-10;
    if (!openA && !openB) continue;
    const face = [seam[0], ...(openA ? [edge[0]] : []), ...(openB ? [edge[1]] : []), seam[1]];
    add(u ? face : face.reverse(), 0);
  }
}
