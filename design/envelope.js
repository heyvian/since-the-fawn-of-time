import { horizontalDistance, mix, tau } from './geometry.js';

const box = [[0, 0], [0, 1], [1, 1], [1, 0]];
const random = (x, y, seed) => {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 9.461) * 43758.5453;
  return n - Math.floor(n);
};

export function envelopeCell(quad, u, v) {
  return quad[0].clone().lerp(quad[3], u).lerp(quad[1].clone().lerp(quad[2], u), v);
}

function bisect(ring, center, other) {
  const dx = other[0] - center[0], dy = other[1] - center[1];
  const bisector = (other[0] ** 2 + other[1] ** 2 - center[0] ** 2 - center[1] ** 2) / 2;
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const a = bisector - p[0] * dx - p[1] * dy;
    const b = bisector - q[0] * dx - q[1] * dy;
    const cut = (a < 0) === (b < 0) ? [] : [[mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))]];
    return a >= 0 ? [p, ...cut] : cut;
  });
}

const fieldCache = new Map();
function layout(type, density, seed) {
  const variant = type === 'hex' ? 0 : seed % 31;
  const key = [type, density, variant].join('/');
  if (fieldCache.has(key)) return fieldCache.get(key);
  const across = density ? 2 : 1;
  const high = type === 'branching' ? 3 : 2;
  const distortion = { hex: 0, warped: .29, voronoi: .67, branching: .45 }[type];
  const seeds = [];
  for (let row = -1; row <= high; row += 1) {
    for (let col = -1; col <= across; col += 1) {
      const turn = (row % 2 + 1) % 2;
      const jitter = (seed) => random(col, row, variant + seed) - .5;
      const branch = type === 'branching' ? Math.sin(row * 1.6 + variant * .81) * .17 : 0;
      seeds.push([(col + .29 + turn * .50 + distortion * jitter(1) + branch) / across,
        (row + .48 + distortion * jitter(2)) / high]);
    }
  }
  const panes = seeds.flatMap((seed) => {
    let cell = box;
    for (const other of seeds) {
      if (cell.length < 3) return [];
      if (other !== seed) cell = bisect(cell, seed, other);
    }
    const area = Math.abs(cell.reduce((sum, p, i) => {
      const q = cell[(i + 1) % cell.length];
      return sum + p[0] * q[1] - p[1] * q[0];
    }, 0)) / 2;
    if (cell.length < 3 || area < .001) return [];
    const hub = cell.reduce(([x, y], [u, v]) => [x + u / cell.length, y + v / cell.length], [0, 0]);
    return [{ cell, hub }];
  });
  fieldCache.set(key, panes);
  return panes;
}

export function addCellField(quad, normal, kind, p, seed, cladding, add, allowance, relief = 0, layer) {
  const density = p.fieldScale > 55;
  const glass = (p.glazingStyle === 'full' ? .91 : p.glazingStyle === 'framed' ? .67 : .80)
    - (p.fieldScale - 40) / 100 * .09;
  for (const { cell, hub } of layout(kind, density, seed)) {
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
  }
}

function startSeam(p, floor) {
  const stagger = (floor % 3) / 3 + Math.sin(floor * .62) * .32;
  return ((p.seamRotation ?? 0) / 360 + stagger * (p.seamStagger ?? 0) / 100 * .49 + 2) % 1;
}

export function faceWave(p, fraction, height, kind) {
  const n = { grid: 2, hex: 6, warped: 5, voronoi: 4, branching: 3 }[kind] ?? 2;
  const drift = kind === 'grid' || kind === 'hex' ? 0 : Math.sin(height * tau * 1.5) * .32;
  return .50 + .50 * Math.cos(fraction * tau * n + drift + height * (p.seamStagger ?? 0) / 100);
}

function beadPoint(quad, normal, p, { floor, column, count }, u, v, allowance) {
  const mode = p.printCourse ?? 'floor';
  const gauge = (p.printAmount ?? 0) / 100;
  const lower = mode === 'wide' ? floor % 2 * .5 : 0;
  const upper = mode === 'wide' ? lower + .5 : mode === 'half' ? 2 : 1;
  const phase = startSeam(p, mode === 'wide' ? Math.floor(floor / 2) : floor);
  const inCourse = mix(lower, upper, v);
  const bead = Math.sin(Math.PI * inCourse) ** 2;
  const polar = (column + u) / count;
  const distance = Math.abs(((polar - phase + 1.5) % 1) - .5);
  const joint = 1 - .86 * Math.max(0, 1 - distance * 78);
  const q = envelopeCell(quad, u, v);
  const rise = (.06 + .58 * bead) * gauge * joint;
  const outside = q.clone().addScaledVector(normal, rise);
  return rise > 0 && allowance(outside) ? outside : q;
}

export function printBays(quad, normal, p, floor, column, count, add, allowance) {
  const mode = p.printCourse ?? 'floor';
  const phase = startSeam(p, mode === 'wide' ? Math.floor(floor / 2) : floor);
  const steps = mode === 'half' ? 10 : 8;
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
