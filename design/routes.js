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

export const publicGradeLimit = 1 / 12;

export function gradeProfile(points, heightAt, start = points[0], end = points.at(-1), limitsAt) {
  const lengths = [0];
  for (let i = 1; i < points.length; i += 1) lengths.push(lengths.at(-1) + horizontalDistance(points[i], points[i - 1]));
  const length = lengths.at(-1);
  if (length < .10) return null;
  const flat = Math.min(1.55, length * .24);
  const middle = length - 2 * flat;
  const flights = Math.max(1, Math.ceil((middle + 1.55) / (9 + 1.55)));
  const run = (middle - (flights - 1) * 1.55) / flights;
  const climb = run * flights * publicGradeLimit;
  if (Math.abs(start.y - end.y) > climb + 1e-8) return null;

  const boundaries = [flat, length - flat];
  for (let i = 0; i < flights - 1; i += 1) {
    const land = flat + (i + 1) * run + i * 1.55;
    boundaries.push(land, land + 1.55);
  }
  const stations = [...lengths, ...boundaries].sort((a, b) => a - b)
    .filter((s, i, all) => !i || s - all[i - 1] > .00001);
  let segment = 1;
  const heights = [];
  const grades = [];
  const bounds = [];
  const output = stations.map((s, i) => {
    while (lengths[segment] < s && segment < points.length - 1) segment += 1;
    const f = (s - lengths[segment - 1]) / Math.max(.00001, lengths[segment] - lengths[segment - 1]);
    const q = points[segment - 1].clone().lerp(points[segment], clamp(f, 0, 1));
    const elapsed = clamp(s - flat, 0, middle);
    const span = run + 1.55;
    const flight = Math.floor(elapsed / span);
    const use = flight * run + Math.min(run, elapsed - flight * span);
    const allowed = Math.min(climb, use * publicGradeLimit);
    const remaining = climb - allowed;
    const low = Math.max(start.y - allowed, end.y - remaining);
    const high = Math.min(start.y + allowed, end.y + remaining);
    const h = heightAt(q, s / length, s, length);
    grades.push(allowed);
    heights.push(i === 0 ? start.y : i === stations.length - 1 ? end.y : clamp(h, low, high));
    if (limitsAt) {
      const limits = limitsAt(q, i);
      bounds.push({ low: Math.max(low, limits.low), high: Math.min(high, limits.high) });
    }
    return q;
  });
  if (limitsAt) {
    for (let i = 1; i < bounds.length; i += 1) {
      const rise = grades[i] - grades[i - 1];
      bounds[i].low = Math.max(bounds[i].low, bounds[i - 1].low - rise);
      bounds[i].high = Math.min(bounds[i].high, bounds[i - 1].high + rise);
    }
    for (let i = bounds.length - 2; i >= 0; i -= 1) {
      const rise = grades[i + 1] - grades[i];
      bounds[i].low = Math.max(bounds[i].low, bounds[i + 1].low - rise);
      bounds[i].high = Math.min(bounds[i].high, bounds[i + 1].high + rise);
    }
    if (bounds.some(({ low, high }) => low > high + 1e-7)) return null;
    for (let i = 1; i < heights.length; i += 1) {
      const rise = grades[i] - grades[i - 1];
      heights[i] = clamp(heights[i], Math.max(bounds[i].low, heights[i - 1] - rise), Math.min(bounds[i].high, heights[i - 1] + rise));
    }
    return output.map((q, i) => q.setY(heights[i]));
  }
  for (let i = 1; i < heights.length; i += 1) {
    const rise = grades[i] - grades[i - 1];
    heights[i] = clamp(heights[i], heights[i - 1] - rise, heights[i - 1] + rise);
  }
  for (let i = heights.length - 2; i >= 0; i -= 1) {
    const rise = grades[i + 1] - grades[i];
    heights[i] = clamp(heights[i], heights[i + 1] - rise, heights[i + 1] + rise);
  }
  return output.map((q, i) => i === 0 ? start.clone() : i === output.length - 1 ? end.clone() : q.setY(heights[i]));
}

function profile(points, start, end, groundAt, mode, control) {
  return gradeProfile(points, (q, t) => {
    const shape = Math.sin(Math.PI * t) ** 2;
    const grade = groundAt(q.x, q.z) + .11;
    if (control.followGrade) return grade + Math.max(0, control.gradeBias) * .15 * shape;
    const offset = control.gradeBias * .28 + (mode === 'elevated' ? control.clearance * .45 : 0);
    const progress = mode === 'terrace' ? smooth(clamp(t / .42, 0, 1)) * .5
      + smooth(clamp((t - .58) / .42, 0, 1)) * .5 : t;
    const direct = start.y + (end.y - start.y) * progress + offset * shape;
    return direct + Math.max(0, grade - direct) * shape;
  }, start, end);
}

function fitTerraceProfile(points, width, entry, options, through = false) {
  if (!points || !options.terraceClearance) return { points, avoid: [] };
  const widthAt = (t) => options.routeWidth?.(width, through, t) ?? width;
  const check = options.terraceClearance.evaluate(points, widthAt, entry);
  if (!check.avoid.length) return { points, avoid: [] };
  const adjusted = gradeProfile(points, (q) => q.y, points[0], points.at(-1), (q, i) => {
    const { low, high } = check.limits[i] ?? { low: -Infinity, high: Infinity };
    return { low: Math.max(low, Math.min(q.y, options.groundAt(q.x, q.z) - .09)), high };
  });
  return adjusted && !options.terraceClearance.evaluate(adjusted, widthAt, entry).avoid.length
    ? { points: adjusted, avoid: [] } : { points: null, avoid: check.avoid };
}

export function solveApproach(start, portal, obstacles, options) {
  const { width, sweep, preference, groundAt, mode } = options;
  const possible = portal.candidates?.length ? portal.candidates : [portal];
  let best;
  for (const entry of possible) {
    if (entry.deck?.cut?.some((i) => i === entry.index || (i + 1) % entry.deck.outer.length === entry.index)) continue;
    const gate = entry.point.clone();
    const fitted = Math.min(width, entry.width);
    if (fitted < 1.55) continue;
    const courtDepth = 1.25 + ((options.encounter ?? 35) - 35) * .036;
    const forecourt = gate.clone().addScaledVector(entry.normal, options.compact ? 1.65 : Math.max(2.9, fitted * .8 + courtDepth));
    const compression = ((options.threshold ?? 40) - 40) * .035;
    const lead = forecourt.clone().addScaledVector(entry.normal, options.compact ? 1.12 : Math.max(1.85, fitted * .62 + compression));
    const allBlocks = obstacles
      .filter((block) => (options.followGrade && block.key === 'seasonal basin') ||
        (block.from < Math.max(start.y, gate.y) + 2.65 && block.to > Math.min(start.y, gate.y) + .15))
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
    const avoid = new Map();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const limits = [...narrow, ...avoid.values()];
      function solve(a, b) {
        return [[...core, ...avoid.values()], limits].map((block) => walkGraph(a, b, block, cost))
          .find((path) => path?.every((q, i) => !i || limits.every((ring) => !enters(path[i - 1], q, ring))));
      }
      const waypoint = approachWaypoint(start, lead, limits, options);
      const a = waypoint && solve(start, waypoint);
      const b = waypoint && solve(waypoint, lead);
      const graph = a && b ? [...a, ...b.slice(1)] : solve(start, lead);
      const fallback = graph ?? solve(start, forecourt);
      if (!fallback) break;
      const court = graph ? [forecourt, gate] : [gate];
      const curve = roundedPath([...fallback, ...court], limits, sweep);
      let candidate = 0;
      for (let i = 1; i < curve.length; i += 1) candidate += horizontalDistance(curve[i - 1], curve[i]);
      const gradeScore = Math.abs(start.y - gate.y) / Math.max(1, candidate);
      const alignment = Math.abs(entry.alignment ?? 0);
      const amount = candidate * (1 + gradeScore * 1.7) + alignment;
      if (best && best.score <= amount) break;
      const graded = profile(densify(curve), start, gate, groundAt, mode, options);
      const result = fitTerraceProfile(graded, fitted, entry, options);
      if (result.points) {
        best = { points: result.points, entry, width: fitted, score: amount, obstacleCount: allBlocks.length };
        break;
      }
      const count = avoid.size;
      for (const { key, polygon } of result.avoid) {
        const ring = expand(polygon, fitted * .58 + .36);
        if (![start, gate, forecourt].some((q) => inside(q, ring, -.03))) avoid.set(key, ring);
      }
      if (count === avoid.size) break;
    }
  }
  return best ?? null;
}

export function solveThrough(start, end, obstacles, options, via) {
  const { width, sweep, preference, siteCenter } = options;
  const relevant = obstacles.filter((block) => (options.followGrade && block.key === 'seasonal basin')
    || (block.from < Math.max(start.y, end.y) + 2.65 && block.to > Math.min(start.y, end.y) + .15));
  const hard = relevant.map(({ polygon }) => expand(polygon, width / 2 + .48));
  const wide = relevant.map(({ polygon }) => expand(polygon, width / 2 + 1.55));
  if (hard.some((ring) => inside(start, ring, .01) || inside(end, ring, .01))) return null;
  const cost = pathCost(preference.direction, siteCenter, preference.amount);
  const avoid = new Map();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const limits = [...hard, ...avoid.values()];
    function solve(a, b) {
      return [[...wide, ...avoid.values()], limits].map((blocks) => walkGraph(a, b, blocks, cost))
        .find((path) => path?.every((q, i) => !i || limits.every((ring) => !enters(path[i - 1], q, ring))));
    }
    let waypoint = via && limits.every((ring) => !inside(via, ring, .04)) ? via : null;
    let a = waypoint && solve(start, waypoint);
    let b = waypoint && solve(waypoint, end);
    if (!a || !b) {
      waypoint = approachWaypoint(start, end, limits, options);
      a = waypoint && solve(start, waypoint);
      b = waypoint && solve(waypoint, end);
    }
    const graph = a && b ? [...a, ...b.slice(1)] : solve(start, end);
    if (!graph) return null;
    const graded = profile(densify(roundedPath(graph, limits, sweep)), start, end, options.groundAt, options.mode, options);
    const result = fitTerraceProfile(graded, width, undefined, options, true);
    if (result.points) return result.points;
    const count = avoid.size;
    for (const { key, polygon } of result.avoid) {
      const ring = expand(polygon, width * .58 + .36);
      if (![start, end].some((q) => inside(q, ring, -.03))) avoid.set(key, ring);
    }
    if (count === avoid.size) break;
  }
  return null;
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

export function branchAt(route, target, obstacles, options, clear = false) {
  let best;
  const stride = Math.max(1, Math.floor(route.length / 22));
  for (let i = stride; i < route.length - stride; i += stride) {
    const threshold = solveApproach(route[i], target, obstacles, options);
    if (!threshold || (best && best.score <= threshold.score)) continue;
    if (clear && sweptCrossings(threshold.points, () => threshold.width, obstacles, threshold.entry.owner).length) continue;
    best = { ...threshold, startIndex: i, direction: tangent(route, i) };
  }
  return best;
}
