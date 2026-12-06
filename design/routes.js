import { clamp, cubic, horizontalDistance, lateral, point, smooth, tangent } from './geometry.js';

const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);

export function hull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  function half(list) {
    const end = [];
    for (const q of list) {
      while (end.length > 1 && cross(end.at(-2), end.at(-1), q) <= 1e-7) end.pop();
      end.push(q);
    }
    end.pop();
    return end;
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

export function inside(q, polygon, epsilon = 0) {
  return polygon.every((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    return cross(a, b, q) >= epsilon * horizontalDistance(a, b);
  });
}

function expand(polygon, offset) {
  return polygon.map((q, i) => {
    const a = polygon[(i + polygon.length - 1) % polygon.length];
    const b = polygon[(i + 1) % polygon.length];
    const n = point(q.z - a.z, 0, a.x - q.x).normalize();
    const m = point(b.z - q.z, 0, q.x - b.x).normalize();
    return q.clone().addScaledVector(n.add(m).normalize(), offset / Math.max(.34, Math.sqrt((1 + point(q.z - a.z, 0, a.x - q.x).normalize().dot(m)) / 2)));
  });
}

// A convex segment clip returns a nonempty interval only if the segment
// enters the interior. Skimming an offset edge is an admissible graph edge.
function enters(a, b, polygon) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < polygon.length; i += 1) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    const k = cross(p, q, a) - .018;
    const d = cross(p, q, b) - .018 - k;
    if (Math.abs(d) < 1e-9) {
      if (k <= 0) return false;
      continue;
    }
    const t = -k / d;
    if (d > 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
    if (hi - lo < 1e-6) return false;
  }
  return hi - lo > 1e-6;
}

function walkGraph(start, end, blocks, cost) {
  if (blocks.every((polygon) => !enters(start, end, polygon)) && !cost) return [start, end];
  const vertices = [start, end, ...blocks.flat().filter((q) => blocks.every((shape) => !inside(q, shape, .018)))];
  const scores = vertices.map(() => Infinity);
  const from = vertices.map(() => -1);
  const closed = new Set();
  scores[0] = 0;
  while (true) {
    let i = -1;
    for (let k = 0; k < vertices.length; k += 1) {
      if (!closed.has(k) && scores[k] < (i < 0 ? Infinity : scores[i])) i = k;
    }
    if (i < 0) return null;
    if (i === 1) {
      const path = [];
      for (let node = 1; node >= 0; node = from[node]) path.unshift(vertices[node]);
      return path;
    }
    closed.add(i);
    for (let j = 1; j < vertices.length; j += 1) {
      if (closed.has(j) || blocks.some((polygon) => enters(vertices[i], vertices[j], polygon))) continue;
      const distance = horizontalDistance(vertices[i], vertices[j]);
      const next = scores[i] + distance * (cost ? cost(vertices[i], vertices[j]) : 1);
      if (next >= scores[j]) continue;
      scores[j] = next;
      from[j] = i;
    }
  }
}

function pathCost(direction, siteCenter, weight) {
  if (Math.abs(weight) < .04) return undefined;
  return (a, b) => {
    const midpoint = a.clone().lerp(b, .5).sub(siteCenter);
    return 1 - weight * .21 * clamp(midpoint.dot(direction) / 35, -1, 1);
  };
}

function approachWaypoint(start, end, limits, options) {
  if (!options.orbit && Math.abs(options.signedSweep) < .08 && options.preference.amount < .12) return null;
  const delta = end.clone().sub(start).setY(0);
  const length = delta.length();
  if (length < 8) return null;
  const across = point(-delta.z, 0, delta.x).normalize();
  const bend = options.orbit + options.signedSweep
    + options.preference.direction.dot(across) * options.preference.amount * .8;
  const offset = clamp(bend, -1.6, 1.6) * Math.min(length * .19, 8.75);
  if (Math.abs(offset) < 1.25) return null;
  const waypoint = start.clone().lerp(end, .52).addScaledVector(across, offset);
  return limits.every((ring) => !inside(waypoint, ring, .04)) ? waypoint : null;
}

function roundedPath(points, blocks, radius) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[i - 1], p = points[i], b = points[i + 1];
    let cut = Math.min(radius, horizontalDistance(a, p) * .38, horizontalDistance(p, b) * .38);
    let rounded;
    for (let attempt = 0; attempt < 5 && cut > .03; attempt += 1) {
      const front = p.clone().lerp(a, cut / Math.max(.001, horizontalDistance(a, p)));
      const back = p.clone().lerp(b, cut / Math.max(.001, horizontalDistance(b, p)));
      const curve = cubic(front, front.clone().lerp(p, .67), back.clone().lerp(p, .67), back, 9);
      if (curve.every((q, j) => blocks.every((shape) => !inside(q, shape, .005) &&
        (j === 0 || !enters(curve[j - 1], q, shape))))) {
        rounded = curve;
        break;
      }
      cut *= .5;
    }
    out.push(...(rounded ?? [p]));
  }
  out.push(points.at(-1));
  return out;
}

function densify(path, step = 1.35) {
  const result = [path[0].clone()];
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1], b = path[i];
    const d = horizontalDistance(a, b);
    if (d < .01) continue;
    const n = Math.max(1, Math.ceil(d / step));
    for (let j = 1; j < n; j += 1) result.push(a.clone().lerp(b, j / n));
    result.push(b.clone());
  }
  return result;
}

function profile(points, start, end, groundAt, mode, control) {
  const lengths = [0];
  for (let i = 1; i < points.length; i += 1) lengths.push(lengths.at(-1) + horizontalDistance(points[i], points[i - 1]));
  const length = lengths.at(-1) || 1;
  return points.map((q, index) => {
    if (index === 0) return start.clone();
    if (index === points.length - 1) return end.clone();
    const t = lengths[index] / length;
    // Level paving at either end avoids a step at the existing deck or door.
    const fade = t * t * (3 - 2 * t);
    const shape = Math.sin(Math.PI * t) ** 2;
    const grade = groundAt(q.x, q.z) + .11;
    if (control.followGrade) {
      const descent = .14;
      const fromStart = start.y - descent * lengths[index];
      const fromEnd = end.y - descent * (length - lengths[index]);
      const cut = grade + Math.max(0, control.gradeBias) * .15 * shape;
      return q.clone().setY(Math.max(fromStart, fromEnd, cut));
    }
    const offset = control.gradeBias * .28 + (mode === 'elevated' ? control.clearance * .45 : 0);
    const gradeProgress = mode === 'terrace' ? smooth(clamp(t / .42, 0, 1)) * .5
      + smooth(clamp((t - .58) / .42, 0, 1)) * .5 : fade;
    const direct = start.y + (end.y - start.y) * gradeProgress + offset * shape;
    const rise = Math.max(0, grade - direct) * shape;
    return q.clone().setY(direct + rise);
  });
}

export function solveApproach(start, portal, obstacles, options) {
  const { width, sweep, preference, groundAt, mode } = options;
  const possible = portal.candidates?.length ? portal.candidates : [portal];
  let best;
  for (const entry of possible) {
    const gate = entry.point.clone();
    const fitted = Math.min(width, entry.width);
    if (fitted < 1.55) continue;
    const forecourt = gate.clone().addScaledVector(entry.normal, Math.max(3.1, fitted * .8 + 1.25));
    const lead = forecourt.clone().addScaledVector(entry.normal, Math.max(2.5, fitted * .62));
    const allBlocks = obstacles
      .filter((block) => block.from < Math.max(start.y, gate.y) + 2.65 && block.to > Math.min(start.y, gate.y) + .15)
      .map(({ polygon, key }) => ({ polygon, key }));
    const limits = allBlocks.map(({ polygon, key }) => ({ ring: expand(polygon, fitted / 2 + .48), key }));
    const hard = limits.filter(({ ring }) => !inside(start, ring, -.03));
    if (hard.length < limits.length) continue;
    const narrow = hard.map(({ ring }) => ring);
    if (hard.some(({ ring, key }) => key !== entry.owner && enters(lead, gate, ring))) continue;
    const soft = allBlocks.map(({ polygon }) => expand(polygon, fitted / 2 + 1.65));
    const core = soft.filter((ring) => !inside(start, ring, .01) && !inside(forecourt, ring, .01));
    // First solve with an extra margin for curvature. The fallback has the same
    // minimum swept-width envelope but may have a tighter corner.
    const cost = pathCost(preference.direction, options.siteCenter, preference.amount);
    function solve(a, b) {
      return [core, narrow].map((block) => walkGraph(a, b, block, cost))
        .find((path) => path?.every((q, i) => !i || narrow.every((ring) => !enters(path[i - 1], q, ring))));
    }
    const waypoint = approachWaypoint(start, lead, narrow, options);
    const a = waypoint && solve(start, waypoint);
    const b = waypoint && solve(waypoint, lead);
    const graph = a && b ? [...a, ...b.slice(1)] : solve(start, lead);
    const fallback = graph ?? solve(start, forecourt);
    if (!fallback) continue;
    const court = graph ? [forecourt, gate] : [gate];
    const curve = roundedPath([...fallback, ...court], narrow, sweep);
    let candidate = 0;
    for (let i = 1; i < curve.length; i += 1) candidate += horizontalDistance(curve[i - 1], curve[i]);
    const gradeScore = Math.abs(start.y - gate.y) / Math.max(1, candidate);
    const alignment = Math.abs(entry.alignment ?? 0);
    const amount = candidate * (1 + gradeScore * 1.7) + alignment;
    if (best && best.score <= amount) continue;
    const points = profile(densify(curve), start, gate, groundAt, mode, options);
    best = { points, entry, width: fitted, score: amount, obstacleCount: allBlocks.length };
  }
  return best ?? null;
}

export function solveThrough(start, end, obstacles, options, via) {
  const { width, sweep, preference, siteCenter } = options;
  const relevant = obstacles.filter((block) => block.from < Math.max(start.y, end.y) + 2.65 && block.to > Math.min(start.y, end.y) + .15);
  const hard = relevant.map(({ polygon }) => expand(polygon, width / 2 + .48));
  const wide = relevant.map(({ polygon }) => expand(polygon, width / 2 + 1.55));
  if (hard.some((ring) => inside(start, ring, .01) || inside(end, ring, .01))) return null;
  const cost = pathCost(preference.direction, siteCenter, preference.amount);
  function solve(a, b) {
    return [wide, hard].map((blocks) => walkGraph(a, b, blocks, cost))
      .find((path) => path?.every((q, i) => !i || hard.every((ring) => !enters(path[i - 1], q, ring))));
  }
  let graph;
  if (via && hard.every((ring) => !inside(via, ring, .04))) {
    const a = solve(start, via);
    const b = solve(via, end);
    if (a && b) graph = [...a, ...b.slice(1)];
  }
  if (!graph) {
    const waypoint = approachWaypoint(start, end, hard, options);
    const a = waypoint && solve(start, waypoint);
    const b = waypoint && solve(waypoint, end);
    graph = a && b ? [...a, ...b.slice(1)] : solve(start, end);
  }
  if (!graph) return null;
  return profile(densify(roundedPath(graph, hard, sweep)), start, end, options.groundAt, options.mode, options);
}

export function sweptCrossings(points, widthAt, obstacles, portalOwner) {
  const hits = new Set();
  for (const [i, q] of points.entries()) {
    const side = lateral(points, i);
    const width = widthAt(i / Math.max(1, points.length - 1));
    const footprint = [q, q.clone().addScaledVector(side, width / 2), q.clone().addScaledVector(side, -width / 2)];
    for (const item of obstacles) {
      if (item.key === portalOwner && i >= points.length - 5) continue;
      if (item.from >= q.y + 2.5 || item.to <= q.y + .08) continue;
      if (footprint.some((p) => inside(p, item.polygon, .04))) hits.add(item.key);
    }
  }
  return [...hits];
}

export function routeMetrics(route) {
  const { points } = route;
  let length = 0;
  let steepest = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1], b = points[i];
    const run = horizontalDistance(a, b);
    length += a.distanceTo(b);
    if (run > .06) steepest = Math.max(steepest, Math.abs(b.y - a.y) / run);
  }
  return { length, steepest };
}

export function makeLanding(ring, index, y, width, owner) {
  const poly = ring.map((q) => q.clone().setY(y));
  const i = ((index % poly.length) + poly.length) % poly.length;
  const q = poly[i];
  const a = poly[(i + poly.length - 1) % poly.length];
  const b = poly[(i + 1) % poly.length];
  const direction = b.clone().sub(a).normalize();
  const normal = point(direction.z, 0, -direction.x);
  return { point: q, normal, tangent: direction, width, index: i, owner };
}

export function branchAt(route, target, obstacles, options) {
  let best;
  const stride = Math.max(1, Math.floor(route.length / 22));
  for (let i = stride; i < route.length - stride; i += stride) {
    const threshold = solveApproach(route[i], target, obstacles, options);
    if (!threshold || (best && best.score <= threshold.score)) continue;
    best = { ...threshold, startIndex: i, direction: tangent(route, i) };
  }
  return best;
}
