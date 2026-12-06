import { beadsFor } from '../connections.js';
import { buffer, center, closedShell, group, horizontalDistance, mesh, mix, smooth, tau } from './geometry.js';
import { portalSpan } from './portals.js';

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

export function printedGlazing(quad, normal, p, add) {
  const amount = p.printAmount / 100;
  const bounds = [[.16, 0], [.5, 0], [.84, 0], [1, .16], [1, .5], [1, .84],
    [.84, 1], [.5, 1], [.16, 1], [0, .84], [0, .5], [0, .16]];
  const corners = [[.22, .25], [.50, .19], [.78, .24], [.91, .34], [.94, .49], [.91, .68],
    [.78, .80], [.50, .84], [.22, .80], [.09, .68], [.06, .49], [.09, .34]];
  const setback = .22 + amount * .33 - (p.windowRelief ?? 0) / 400;
  const top = bounds.map(([u, v]) => envelopeCell(quad, u, v));
  const inset = corners.map(([u, v]) => envelopeCell(quad, mix(u, .5, p.glazingStyle === 'framed' ? .11 : 0), v)
    .addScaledVector(normal, -setback));
  for (let i = 0; i < bounds.length; i += 1) {
    const j = (i + 1) % bounds.length;
    add([top[i], top[j], inset[j], inset[i]], 0);
  }
  add(inset, 1);
  const central = [inset[11], inset[9], inset[5], inset[3]];
  return central;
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

export function addCellField(quad, normal, kind, p, seed, cladding, add, allowance, relief = 0, layer) {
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
    const place = (u, v) => layer && p.printAmount ? beadPoint(quad, normal, p, layer, u, v, allowance) : envelopeCell(quad, u, v);
    const outer = cell.map(([u, v]) => place(u, v));
    const inset = cell.map(([u, v]) => place(mix(hub[0], u, space), mix(hub[1], v, space)));
    const proposed = inset.map((q) => q.clone().addScaledVector(normal, lift));
    const inner = lift < 0 || proposed.every(allowance) ? proposed : inset;
    for (let i = 0; i < cell.length; i += 1) {
      const j = (i + 1) % cell.length;
      add([outer[i], outer[j], inner[j], inner[i]], 0);
    }
    add(inner, cladding ? 0 : 1);
    if (kind === 'branching' && cell.length >= 4 && random(hub[0], hub[1], seed) > .26) {
      const tip = cell.reduce((a, b) => a[1] < b[1] ? a : b);
      const forks = cell.filter((q) => q[1] > hub[1]).sort((a, b) => a[0] - b[0]);
      if (forks.length < 2) continue;
      const roots = [tip, forks[0], forks.at(-1)];
      const hubV = mix(hub[1], tip[1], .13);
      const raised = (u, v) => place(u, v).addScaledVector(normal, lift + .018);
      for (const [j, end] of roots.entries()) {
        const u = mix(hub[0], end[0], space * .96), v = mix(hub[1], end[1], space * .96);
        const dx = u - hub[0], dy = v - hubV;
        const stem = j === 0 ? .020 : .012;
        const du = -dy * stem, dv = dx * stem;
        add([raised(hub[0] + du, hubV + dv), raised(u + du * .4, v + dv * .4),
          raised(u - du * .4, v - dv * .4), raised(hub[0] - du, hubV - dv)], 0);
      }
    }
  }
}

function startSeam(p, floor) {
  const stagger = (floor % 3) / 3 + Math.sin(floor * .62) * .32;
  return ((p.seamRotation ?? 0) / 360 + stagger * (p.seamStagger ?? 0) / 100 * .49 + 2) % 1;
}

export function printTowerBands(parent, body, p, doors, allowance) {
  if (!p.printAmount) return;
  const grade = p.printAmount / 100;
  const step = 1 / beadsFor(p);
  const host = group(parent, 'Continuous printed façade courses');
  const rings = body.rings;
  const count = rings[0].length;
  const top = rings.length - 1;
  const positions = [], indices = [];
  const apertures = doors.filter(({ owner, portal }) => owner === body.key && portal);
  function ringAt(level) {
    const low = Math.max(0, Math.min(top - 1, Math.floor(level)));
    const t = level - low;
    return rings[low].map((q, i) => q.clone().lerp(rings[low + 1][i], t));
  }
  for (let floor = Math.min(.16, step * .46), course = 0; floor < top - .055; floor += step, course += 1) {
    const band = Math.min(.35 * Math.sqrt(step), step * .46, floor * .90, (top - floor) * .85);
    const profile = [[-1, .12], [-.81, .51], [-.53, .82], [-.18, 1], [.16, .99], [.51, .81], [.83, .49], [1, .12]];
    const levels = profile.map(([v, arc]) => {
      const ring = ringAt(floor + v * band);
      return { ring, arc, center: center(ring) };
    });
    const y0 = levels[0].ring[0].y, y1 = levels.at(-1).ring[0].y;
    const openings = apertures.filter(({ portal }) => y0 < portal.datum + portal.head + .08 && y1 > portal.datum - .06);
    const seam = startSeam(p, course) * count;
    const module = Math.floor(seam);
    const runs = [[]];
    for (let index = 0; index < count; index += 1) {
      const i = (index + module) % count;
      const j = (i + 1) % count;
      const interval = Math.floor(floor);
      const fraction = floor - interval;
      const window = p.printAmount > 32 && fraction > .26 && fraction < .79 && !wallIsOpaque(body, p, interval, i);
      if (window || openings.some(({ portal }) => portalSpan(portal, i))) {
        if (runs.at(-1).length) runs.push([]);
        continue;
      }
      const divisions = i === module ? [0, ...[seam - module - .18, seam - module, seam - module + .18]
        .filter((n) => n > .001 && n < .999), 1] : [0, 1];
      for (let segment = 1; segment < divisions.length; segment += 1) {
        const a = divisions[segment - 1], b = divisions[segment];
        if (b - a < .001) continue;
        const frame = (t) => levels.map(({ ring, arc, center }) => {
          const q = ring[i].clone().lerp(ring[j], t);
          const normal = q.clone().sub(center).setY(0).normalize();
          const distance = Math.abs(((i + t - seam + count * 1.5) % count) - count / 2);
          const groove = 1 - .28 * Math.max(0, 1 - distance * 5.5);
          const lift = grade * (.10 + .96 * arc) * Math.sqrt(step) * groove;
          let lo = 0, hi = lift;
          if (allowance(q.clone().addScaledVector(normal, lift))) lo = lift;
          else for (let k = 0; k < 5; k += 1) {
            const t = (lo + hi) / 2;
            if (allowance(q.clone().addScaledVector(normal, t))) lo = t;
            else hi = t;
          }
          return { outer: q.clone().addScaledVector(normal, lo), inner: q.clone().addScaledVector(normal, -.073) };
        });
        const aFrame = frame(a), bFrame = frame(b);
        const previous = runs.at(-1);
        if (previous.length && previous.at(-1)[0].outer.distanceTo(aFrame[0].outer) < .002) previous.push(bFrame);
        else if (previous.length) runs.push([aFrame, bFrame]);
        else previous.push(aFrame, bFrame);
      }
    }
    for (const run of runs) {
      if (run.length < 2) continue;
      const top = run.map((section) => section.map(({ outer }) => outer));
      const bottom = run.map((section) => section.map(({ inner }) => inner));
      const piece = closedShell(host, top, bottom, 'printBead', 'Rounded extruded print bead');
      const offset = positions.length / 3;
      for (const n of piece.geometry.attributes.position.array) positions.push(n);
      for (const n of piece.geometry.index.array) indices.push(n + offset);
      piece.geometry.dispose();
      host.remove(piece);
    }
  }
  if (indices.length) mesh(host, buffer(positions, indices), 'printBead', 'Rounded extruded clay beads');
}

export function faceWave(p, fraction, height, kind) {
  const n = { grid: 2, hex: 6, warped: 5, voronoi: 4, branching: 3 }[kind] ?? 2;
  const drift = kind === 'grid' || kind === 'hex' ? 0 : Math.sin(height * tau * 1.5) * .32;
  return .50 + .50 * Math.cos(fraction * tau * n + drift + height * (p.seamStagger ?? 0) / 100);
}

function beadPoint(quad, normal, p, { floor, column, count, columns = 1 }, u, v, allowance) {
  const countPerFloor = beadsFor(p);
  const gauge = (p.printAmount ?? 0) / 100;
  const lower = floor * countPerFloor;
  const upper = lower + countPerFloor;
  const phase = startSeam(p, Math.floor(lower));
  const inCourse = mix(lower, upper, v);
  const bead = Math.sin(Math.PI * inCourse) ** 2;
  const polar = (column + u * columns) / count;
  const distance = Math.abs(((polar - phase + 1.5) % 1) - .5);
  const joint = 1 - .86 * Math.max(0, 1 - distance * 78);
  const q = envelopeCell(quad, u, v);
  const rise = (.06 + .58 * bead) * gauge * joint;
  const outside = q.clone().addScaledVector(normal, rise);
  return rise > 0 && allowance(outside) ? outside : q;
}

export function printBays(quad, normal, p, floor, column, count, add, allowance) {
  const phase = startSeam(p, Math.floor(floor * beadsFor(p)));
  const steps = Math.max(8, Math.ceil(beadsFor(p) * 4));
  if (horizontalDistance(quad[0], quad[3]) < .06) return;
  const layer = { floor, column, count };
  const vertex = (u, v) => beadPoint(quad, normal, p, layer, u, v, allowance);
  const u = [0, 1];
  const hinge = phase * count - column;
  if (hinge > 0 && hinge < 1) u.splice(1, 0, ...[hinge - .15, hinge, hinge + .15].filter((v) => v > 0 && v < 1));
  for (let j = 0; j < steps; j += 1) {
    for (let i = 1; i < u.length; i += 1) {
      add([vertex(u[i - 1], j / steps), vertex(u[i - 1], (j + 1) / steps),
        vertex(u[i], (j + 1) / steps), vertex(u[i], j / steps)], 0);
    }
  }
}
