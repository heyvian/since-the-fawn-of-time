import { beadsFor, panelSizesFor } from '../connections.js';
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

export function panelSpan(p, cladding) {
  const sizes = panelSizesFor(p);
  return (cladding ? sizes.claddingPanelSize : sizes.glazingPanelSize) / 100;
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
  for (const { cell, hub } of layout(kind, width, height, panelSpan(p, cladding), seed)) {
    const space = kind === 'branching' ? (cladding ? .70 : glass - .12 + random(hub[0], hub[1], seed) * .15)
      : cladding ? .89 : glass;
    const lift = cladding ? .08 + relief : -.025 + relief;
    const place = (u, v) => envelopeCell(quad, u, v);
    const pane = cell.map(([u, v]) => [mix(hub[0], u, space), mix(hub[1], v, space), lift]);
    if (profile?.printed && !cladding) {
      glazedCell(profile, cell, pane, relief, add);
    } else if (profile) {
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

export function beadSurface(quad, normal, p, { floor, column, columns = 1, count, coreAt, fade, sectionAt, normalAt, breaks = [], glassAt, phase }, allows) {
  const perFloor = beadsFor(p);
  const height = Math.abs(quad[1].y - quad[0].y);
  const bottom = (phase?.[0] ?? floor) * perFloor, top = (phase?.[1] ?? floor + 1) * perFloor;
  const span = Math.max(1e-6, top - bottom);
  const peak = Math.min(1.6, height / span * .34) * p.printAmount / 100;
  const courseAt = (v) => Math.floor(bottom + span * v);
  const seamAt = (v) => startSeam(p, courseAt(v));
  const stations = [0, 1];
  const layers = [];
  const section = !p.printAmount ? [] : perFloor <= 2 ? detailedSection : roundSection;
  for (let i = Math.floor(bottom); i < top; i += 1) {
    if (i > bottom + 1e-7 && i < top - 1e-7) layers.push((i - bottom) / span);
    for (const f of section) {
      const t = (i + f - bottom) / span;
      if (t > 1e-7 && t < 1 - 1e-7 && t > stations.at(-2) + 1e-7) stations.splice(-1, 0, t);
    }
  }
  const baseAt = sectionAt ?? ((u, v) => envelopeCell(quad, u, v));
  const at = (u, v, relief = 0, course = courseAt(v)) => {
    const q = baseAt(u, v);
    const direction = coreAt ? q.clone().sub(coreAt(v)).setY(0).normalize() : normalAt ? normalAt(u) : normal;
    const fraction = clamp(bottom + span * v - course, 0, 1);
    const arc = 2 * fraction - 1;
    const polar = (column + u * columns) / count;
    const seam = startSeam(p, course);
    const distance = Math.abs(((polar - seam + 1.5) % 1) - .5);
    const groove = 1 - .28 * (1 - smooth(clamp(distance / .014, 0, 1)));
    const curve = Math.sqrt(Math.max(0, 1 - arc * arc));
    const lift = p.printAmount
      ? (peak * groove + clamp(relief, -.26, Math.min(.22, peak * .21))) * curve * (fade ? fade(u, v) : 1) : relief;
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
    if (!p.printAmount) return [0, ...breaks, 1];
    const cuts = [0, ...breaks];
    for (const shift of [-1, 0, 1]) {
      const seam = (seamAt(v) + shift) * count;
      for (const delta of [-.014, 0, .014]) {
        const u = (seam + count * delta - column) / columns;
        if (u > 1e-6 && u < 1 - 1e-6) cuts.push(u);
      }
    }
    return [...cuts.sort((a, b) => a - b).filter((value, i) => i === 0 || value - cuts[i - 1] > 1e-7), 1];
  }
  return { at, stations, courseAt, seamCuts, baseAt, glassAt, normal, height, layers, breaks,
    startsOnLayer: Math.abs(bottom - Math.round(bottom)) < 1e-7, endsOnLayer: Math.abs(top - Math.round(top)) < 1e-7,
    printed: p.printAmount > 0 };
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

export function beadPatch(profile, points, type, add, place = ([u, v, relief], course) => profile.at(u, v, relief, course)) {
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
      if (face.length >= 3 && polygonArea(face) > 1e-10) add(face.map((coords) => place(coords, course)), type);
    }
  }
}

function glazedCell(profile, outer, pane, relief, add) {
  const u0 = pane.reduce((sum, [u]) => sum + u, 0) / pane.length;
  const v0 = pane.reduce((sum, [, v]) => sum + v, 0) / pane.length;
  const origin = profile.baseAt(u0, v0);
  const across = profile.baseAt(1, v0).sub(profile.baseAt(0, v0));
  const up = profile.baseAt(u0, 1).sub(profile.baseAt(u0, 0));
  const normal = across.clone().cross(up).normalize();
  if (normal.dot(profile.normal) < 0) normal.negate();
  const glassAt = profile.glassAt ?? ((u, v) => origin.clone().addScaledVector(across, u - u0)
    .addScaledVector(up, v - v0).addScaledVector(normal, -.025));
  const glass = ([u, v]) => glassAt(u, v);
  for (const [i, [u, v]] of outer.entries()) {
    const j = (i + 1) % outer.length;
    const frame = [[u, v, 0, 0], [...outer[j], 0, 0],
      [pane[j][0], pane[j][1], relief, 1], [pane[i][0], pane[i][1], relief, 1]];
    beadPatch(profile, frame, 3, add, ([x, y, depth, seat], course) => {
      const rim = profile.at(x, y, 0, course);
      // The broad frame follows the print, then returns to the planar glass edge.
      const lip = profile.at(x, y, depth, course);
      if (!(seat > 0)) return rim;
      return lip.lerp(glassAt(x, y), seat ** 4);
    });
  }
  if (!profile.glassAt) add(pane.map(glass), 1);

  const half = Math.min(.06, .016 / Math.max(.16, profile.height));
  const splits = [0, ...profile.breaks, 1];
  const strips = profile.layers.map((v) => [pane, v - half, v + half, glass]);
  const rim = ([u, v]) => profile.at(u, v);
  if (profile.startsOnLayer) strips.push([outer, 0, half * 2, rim]);
  if (profile.glassAt && profile.endsOnLayer) strips.push([outer, 1 - half * 2, 1, rim]);
  for (const [shape, low, high, place] of strips) {
    const band = trim(trim(shape, 1, low, 1), 1, high, -1);
    if (band.length < 3) continue;
    for (let i = 1; i < splits.length; i += 1) {
      const strip = trim(trim(band, 0, splits[i - 1], 1), 0, splits[i], -1);
      if (strip.length < 3 || polygonArea(strip) < 1e-9) continue;
      const back = strip.map(place);
      const front = back.map((q) => q.clone().addScaledVector(normal, .023));
      add(front, 4);
      for (let j = 0; j < front.length; j += 1) {
        const k = (j + 1) % front.length;
        add([back[j], back[k], front[k], front[j]], 4);
      }
    }
  }
}

export function beadPanel(profile, cladding, framed, relief, add, joint = 0, jointType = 0) {
  if (!cladding && profile.printed) {
    const x = framed ? .13 : Math.max(.035, joint);
    const y = framed ? .085 : .018;
    const pane = box.map(([u, v]) => [mix(x, 1 - x, u), mix(y, 1 - y, v)]);
    glazedCell(profile, box, pane, relief, add);
    return;
  }
  if (!framed && !relief && !joint) {
    beadPatch(profile, box.map(([u, v]) => [u, v, 0]), cladding ? 0 : 1, add);
    return;
  }
  const x = framed ? .085 : joint || .065;
  const y = framed ? .085 : relief ? .065 : 0;
  const pane = box.map(([u, v]) => [mix(x, 1 - x, u), mix(y, 1 - y, v), relief]);
  for (let i = 0; i < box.length; i += 1) {
    const next = (i + 1) % box.length;
    beadPatch(profile, [[...box[i], 0], [...box[next], 0], pane[next], pane[i]],
      cladding || framed ? 0 : joint && i % 2 === 0 ? jointType : 1, add);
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
