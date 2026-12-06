import { ShapeUtils, Vector2 } from '../vendor/three.js';
import clipping from '../vendor/clipper.js';
import { buffer, clamp, horizontalDistance, lateral, mesh, mix, point, smooth } from './geometry.js';
import { shellArch } from '../shell-study.js';

const nearby = .38;
const separation = .004;
const surveyCache = new WeakMap();
const cellSize = 6;
const rounded = (value) => Math.round(value * 1e6) / 1e6;
const plan = (q) => [rounded(q.x), rounded(q.z)];

function extent(ring) {
  return [Math.min(...ring.map(([x]) => x)), Math.min(...ring.map(([, z]) => z)),
    Math.max(...ring.map(([x]) => x)), Math.max(...ring.map(([, z]) => z))];
}

function intersects(a, b, pad = 0) {
  return a[0] <= b[2] + pad && a[2] >= b[0] - pad && a[1] <= b[3] + pad && a[3] >= b[1] - pad;
}

function surface(a, b, c) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const ex = c.x - a.x, ez = c.z - a.z;
  const det = dx * ez - dz * ex;
  if (Math.abs(det) < 1e-7) return null;
  return (x, z, inside = false) => {
    const u = ((x - a.x) * ez - (z - a.z) * ex) / det;
    const v = (dx * (z - a.z) - dz * (x - a.x)) / det;
    if (inside && Math.min(u, v, 1 - u - v) < -1e-5) return null;
    return a.y + u * (b.y - a.y) + v * (c.y - a.y);
  };
}

export function sectionHeight(a, b, c, d) {
  const first = surface(a, b, c), second = surface(a, c, d);
  const start = a.clone().lerp(b, .5), end = d.clone().lerp(c, .5);
  const dx = end.x - start.x, dz = end.z - start.z;
  const squared = Math.max(1e-8, dx * dx + dz * dz);
  return (x, z) => first?.(x, z, true) ?? second?.(x, z, true)
    ?? mix(start.y, end.y, clamp(((x - start.x) * dx + (z - start.z) * dz) / squared, 0, 1));
}

function surveyedFaces(survey) {
  if (!survey) return [];
  if (surveyCache.has(survey)) return surveyCache.get(survey);
  const faces = [];
  for (const [tier, { mesh: { positions, indices } }] of Object.entries(survey.tiers)) {
    for (let offset = 0; offset < indices.length; offset += 3) {
      const vertices = [0, 1, 2].map((i) => {
        const at = 3 * indices[offset + i];
        return point(positions[at], positions[at + 1], positions[at + 2]);
      });
      const height = surface(...vertices);
      if (!height) continue;
      const ring = vertices.map(plan);
      faces.push({ height, ring, bounds: extent(ring), tier });
    }
  }
  surveyCache.set(survey, faces);
  return faces;
}

function surfaceLookup(faces) {
  const cells = new Map();
  for (const face of faces) {
    const [x, z, endX, endZ] = face.bounds.map((value) => Math.floor(value / cellSize));
    for (let i = x; i <= endX; i += 1) {
      for (let j = z; j <= endZ; j += 1) {
        const key = i + ',' + j;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(face);
      }
    }
  }
  return (q, tolerance = nearby) => {
    let closest = tolerance;
    let result;
    const key = Math.floor(q.x / cellSize) + ',' + Math.floor(q.z / cellSize);
    for (const { bounds, height, tier } of cells.get(key) ?? []) {
      if (q.x < bounds[0] - .0001 || q.x > bounds[2] + .0001 || q.z < bounds[1] - .0001 || q.z > bounds[3] + .0001) continue;
      const y = height(q.x, q.z, true);
      const distance = Math.abs(q.y - y);
      if (y === null || distance > closest || !Number.isFinite(distance)) continue;
      closest = distance;
      result = { y, tier };
    }
    return result;
  };
}

export function districtSurface(survey) {
  return surfaceLookup(surveyedFaces(survey));
}

function trimAtGrade(ring, delta, threshold) {
  return ring.flatMap((q, i) => {
    const end = ring[(i + 1) % ring.length];
    const a = threshold - delta(q), b = threshold - delta(end);
    const crossing = (a < 0) === (b < 0) ? [] : [[rounded(mix(q[0], end[0], a / (a - b))),
      rounded(mix(q[1], end[1], a / (a - b)))]];
    return a >= 0 ? [q, ...crossing] : crossing;
  });
}

function deckDifference(outline, matching, platform) {
  const toGrid = (ring) => ring.map(([x, z]) => ({ X: Math.round(x * 1e5), Y: Math.round(z * 1e5) }));
  const clipper = new clipping.Clipper(clipping.Clipper.ioStrictlySimple | clipping.Clipper.ioPreserveCollinear);
  clipper.AddPath(toGrid(outline), clipping.PolyType.ptSubject, true);
  for (const ring of matching) {
    const path = toGrid(ring);
    if (!clipping.Clipper.Orientation(path)) path.reverse();
    clipper.AddPath(path, clipping.PolyType.ptClip, true);
  }
  if (platform) {
    for (const [ring, hole] of platform) {
      const path = toGrid(ring);
      if (clipping.Clipper.Orientation(path) === hole) path.reverse();
      clipper.AddPath(path, clipping.PolyType.ptClip, true);
    }
  }
  const result = new clipping.PolyTree();
  clipper.Execute(clipping.ClipType.ctDifference, result, clipping.PolyFillType.pftNonZero, clipping.PolyFillType.pftNonZero);
  return clipping.JS.PolyTreeToExPolygons(result).map(({ outer, holes }) =>
    [outer, ...holes].map((ring) => ring.map(({ X, Y }) => [X / 1e5, Y / 1e5])));
}

function sheetDepth(u, depth, shell) {
  return depth * .63 + shell.gauge * .38 + depth * .42 * shell.rise * shellArch(shell, 2 * u - 1);
}

function stitchCap(cap, vertices, levels, finishes) {
  const edges = new Map();
  const edgeKey = (a, b) => Math.min(a, b) + ',' + Math.max(a, b);
  for (let i = 0; i < cap.length; i += 3) {
    const [a, b, c] = cap.slice(i, i + 3);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = edgeKey(u, v);
      edges.set(key, edges.has(key) ? null : [u, v]);
    }
  }
  const offered = [...new Set([...edges.values()].filter(Boolean).flat())];
  const paired = new Map();
  for (const edge of edges.values()) {
    if (!edge) continue;
    const [a, b] = edge;
    const x = vertices[3 * a], z = vertices[3 * a + 2];
    const dx = vertices[3 * b] - x, dz = vertices[3 * b + 2] - z;
    const size = dx * dx + dz * dz;
    const onEdge = [];
    for (const index of offered) {
      if (index === a || index === b) continue;
      const u = vertices[3 * index] - x, v = vertices[3 * index + 2] - z;
      const t = (u * dx + v * dz) / size;
      const gap = Math.abs(u * dz - v * dx) / Math.sqrt(size);
      if (t <= .00001 || t >= .99999 || gap > .000045) continue;
      const y = mix(vertices[3 * a + 1], vertices[3 * b + 1], t);
      if (Math.abs(vertices[3 * index + 1] - y) > .005) continue;
      onEdge.push({ t, index, gap });
    }
    if (onEdge.length) paired.set(edgeKey(a, b), { from: a, nodes: onEdge.sort((a, b) => a.t - b.t) });
  }
  const result = [];
  const material = [];
  for (let i = 0; i < cap.length; i += 3) {
    const [a, b, c] = cap.slice(i, i + 3);
    const candidates = [[a, b], [b, c], [c, a]].map(([u, v]) => {
      const edge = paired.get(edgeKey(u, v));
      return !edge ? [] : u === edge.from ? edge.nodes : [...edge.nodes].reverse();
    });
    const best = new Map();
    for (const sample of candidates.flat()) {
      if (sample.index === a || sample.index === b || sample.index === c) continue;
      if (!best.has(sample.index) || sample.gap < best.get(sample.index).gap) best.set(sample.index, sample);
    }
    const rim = [a, b, c].flatMap((u, j) => [u, ...candidates[j]
      .filter((sample) => best.get(sample.index) === sample).map(({ index }) => index)]);
    if (rim.length === 3) { result.push(a, b, c); material.push(finishes[i / 3]); continue; }
    const mid = levels.length;
    for (const k of [0, 1, 2]) vertices.push((vertices[3 * a + k] + vertices[3 * b + k] + vertices[3 * c + k]) / 3);
    levels.push((levels[a] + levels[b] + levels[c]) / 3);
    for (let j = 0; j < rim.length; j += 1) {
      result.push(rim[j], rim[(j + 1) % rim.length], mid);
      material.push(finishes[i / 3]);
    }
  }
  return { faces: result, material };
}

function separatePointContacts(cap, vertices, levels) {
  const joins = Array.from({ length: levels.length }, () => []);
  for (let i = 0; i < cap.length; i += 1) joins[cap[i]].push(i);
  for (const [vertex, fans] of joins.entries()) {
    const pending = new Set(fans);
    let useOriginal = true;
    while (pending.size) {
      const first = pending.values().next().value;
      const patch = [first];
      pending.delete(first);
      for (const at of patch) {
        const a = Math.floor(at / 3) * 3;
        const edges = cap.slice(a, a + 3).filter((index) => index !== vertex);
        for (const next of pending) {
          const b = Math.floor(next / 3) * 3;
          if (!cap.slice(b, b + 3).some((index) => edges.includes(index))) continue;
          patch.push(next);
          pending.delete(next);
        }
      }
      if (useOriginal) { useOriginal = false; continue; }
      // Solids touching at a single pavement vertex need separate side edges.
      const x = vertices[3 * vertex], z = vertices[3 * vertex + 2];
      const centroid = point(0, 0, 0);
      for (const index of patch) {
        const tri = Math.floor(index / 3) * 3;
        for (const corner of cap.slice(tri, tri + 3)) {
          centroid.x += vertices[3 * corner] - x;
          centroid.z += vertices[3 * corner + 2] - z;
        }
      }
      const nudge = centroid.normalize().multiplyScalar(.0005);
      const copy = levels.length;
      vertices.push(x + nudge.x, vertices[3 * vertex + 1], z + nudge.z);
      levels.push(levels[vertex]);
      for (const index of patch) cap[index] = copy;
    }
  }
}

function surfaceAtEdge(face, x, z) {
  const exact = face.height(x, z, true);
  if (exact !== null) return exact;
  for (const [i, [a, b]] of face.ring.entries()) {
    const [c, d] = face.ring[(i + 1) % 3];
    const dx = c - a, dz = d - b;
    const length = dx * dx + dz * dz;
    const t = clamp(((x - a) * dx + (z - b) * dz) / length, 0, 1);
    if (Math.hypot(x - a - t * dx, z - b - t * dz) < .00005) return face.height(x, z);
  }
  return null;
}

export function renderSurveySurface(survey, tier, paving) {
  const { positions, indices } = survey.tiers[tier].mesh;
  if (!paving?.length) return buffer(positions, indices);
  const vertices = [], triangles = [];
  const snap = surfaceLookup(paving);
  const merge = .92;
  for (const face of surveyedFaces(survey)) {
    if (face.tier !== tier) continue;
    const cuts = paving.flatMap((walk) => {
      if (!intersects(walk.bounds, face.bounds)) return [];
      const difference = ([x, z]) => face.height(x, z) - walk.height(x, z);
      const shared = trimAtGrade(trimAtGrade(walk.ring, difference, merge), (q) => -difference(q), merge);
      return shared.length > 2 ? [shared] : [];
    });
    const polygons = cuts.length ? deckDifference(face.ring, cuts) : [[face.ring]];
    for (const rings of polygons) {
      const paths = rings.map((ring) => ring.map(([x, z]) => new Vector2(x, z)));
      const offset = vertices.length / 3;
      const faces = ShapeUtils.triangulateShape(paths[0], paths.slice(1));
      for (const [x, z] of rings.flat()) {
        const q = point(x, face.height(x, z), z);
        vertices.push(x, cuts.length ? (snap(q, merge + .0001)?.y ?? q.y) : q.y, z);
      }
      for (const [a, b, c] of faces) triangles.push(offset + a, offset + c, offset + b);
    }
  }
  return buffer(vertices, triangles);
}

export function buildJunctionDeck(parent, route, widthAt, depth, finish, ctx, branches = []) {
  const faces = surveyedFaces(ctx.survey);
  const vertices = [];
  const levels = [];
  const cap = [];
  const capFinishes = [];
  const byPosition = new Map();
  const builtPaving = [];
  const sides = [];
  const finishes = [...new Set([finish, ...[route, ...branches.map(({ route }) => route)]
    .flatMap(({ landingShape }) => landingShape ? [landingShape.finish] : [])])];
  function vertex([x, z], y, thickness) {
    const key = Math.round(x * 1e5) + ',' + Math.round(z * 1e5);
    const candidates = byPosition.get(key) ?? [];
    const match = candidates.find((i) => Math.abs(vertices[3 * i + 1] - y) < .005);
    if (match !== undefined) return match;
    const i = levels.length;
    vertices.push(x, y, z);
    levels.push(thickness);
    candidates.push(i);
    byPosition.set(key, candidates);
    return i;
  }

  function lay(route, widthAt, nearBranch) {
    const capStart = cap.length;
    const entry = route.through ? undefined : route.entry;
    let points = route.points;
    let platform;
    const terrace = entry?.deck ?? entry?.podium;
    if (terrace) {
      const deck = terrace;
      const intrusion = entry.deck ? Math.min(1.4, route.width * .24 + .37) : .27;
      points = [...route.points, entry.point.clone().addScaledVector(entry.normal, -intrusion)];
      if (deck.cut?.length) {
        const first = deck.cut.at(-1) + 1;
        const indices = Array.from({ length: deck.outer.length + 1 - deck.cut.length }, (_, i) => (first + i) % deck.outer.length);
        platform = [[indices.map((i) => plan(deck.outer[i])).concat([...indices].reverse().map((i) => plan(deck.inner[i]))), false]];
      } else platform = [[deck.outer.map(plan), false], [deck.inner.map(plan), true]];
    } else if (entry?.portal) {
      points = [...route.points, entry.point.clone().addScaledVector(entry.normal, -.27)];
    }
    const last = points.length - 1;
    const apron = route.landingShape;
    const apronFinish = apron ? finishes.indexOf(apron.finish) : 0;
    const blends = points.map((q) => apron ? smooth(clamp(1 - horizontalDistance(q, entry.point) / apron.length, 0, 1)) : 0);
    const ports = nearBranch ? [] : [route.start, route.outlet].filter(Boolean);
    const onSurvey = ctx.districtSurface;
    const sections = points.map((q, i) => {
      const normal = i === last && entry ? entry.tangent.clone().multiplyScalar(Math.sign(entry.tangent.dot(lateral(points, i))) || 1)
        : lateral(points, i);
      const w = widthAt(Math.min(1, i / Math.max(1, route.points.length - 1)));
      const distance = Math.min(...ports.map((port) => horizontalDistance(q, port)));
      const rollIn = route.source.registered && distance < 4.8 && onSurvey(q)
        ? mix(.23, 1, smooth(distance / 4.8)) : 1;
      const flare = route.source.registered ? .52 * Math.max(0, 1 - distance / 5.75) * rollIn : 0;
      return [-1, 1].map((sign) => q.clone().addScaledVector(normal, sign * (w / 2 * rollIn + flare)));
    });
    const fragments = [];
    const nearbyPaving = [];
    const seams = ports.map(() => []);
    for (let i = 0; i < last; i += 1) {
      const [a, b] = sections[i], [d, c] = sections[i + 1];
      const axis = points[i + 1].clone().sub(points[i]).setY(0);
      const squared = axis.lengthSq();
      if (squared < 1e-8) continue;
      const height = sectionHeight(a, b, c, d);
      const bounds = [a, b, c, d].map(plan);
      const range = extent(bounds);
      if (branches.length) sides.push([a, d], [b, c]);
      const surveyed = [];
      for (const face of faces) {
        if (!intersects(face.bounds, range) || (branches.length && face.tier === route.tier)) continue;
        const delta = ([x, z]) => face.height(x, z) - height(x, z);
        if (face.ring.every((q) => delta(q) > nearby) || face.ring.every((q) => delta(q) < -nearby)) continue;
        const atGrade = trimAtGrade(trimAtGrade(face.ring, delta, nearby), (q) => -delta(q), nearby);
        if (atGrade.length >= 3) surveyed.push(atGrade);
      }
      const tolerance = nearBranch ? .48 : .055;
      const neighbours = builtPaving.filter((face) => intersects(face.bounds, range, .0001)
        && Math.max(a.y, c.y) >= face.low - tolerance && Math.min(a.y, c.y) <= face.high + tolerance);
      const previous = nearbyPaving.filter((face) => intersects(face.bounds, range) &&
        Math.max(a.y, b.y, c.y, d.y) >= face.low - .10 && Math.min(a.y, b.y, c.y, d.y) <= face.high + .10);
      const shared = previous.flatMap((face) => {
        const delta = ([x, z]) => face.height(x, z) - height(x, z);
        const atGrade = trimAtGrade(trimAtGrade(face.ring, delta, .085), (q) => -delta(q), .085);
        return atGrade.length >= 3 ? [atGrade] : [];
      });
      const joinable = neighbours.filter((face) => face.ring.some(([x, z]) => Math.abs(face.height(x, z) - height(x, z)) < tolerance));
      const matching = [...surveyed, ...shared, ...joinable.map(({ ring }) => ring)];
      const landing = platform && Math.abs(a.y - entry.point.y) < .013 && Math.abs(c.y - entry.point.y) < .013 ? platform : undefined;
      const borderA = blends[i] * .19, borderB = blends[i + 1] * .19;
      const stripes = borderA || borderB ? [
        [[a, a.clone().lerp(b, borderA), d.clone().lerp(c, borderB), d], apronFinish],
        [[a.clone().lerp(b, borderA), b.clone().lerp(a, borderA), c.clone().lerp(d, borderB), d.clone().lerp(c, borderB)], 0],
        [[b.clone().lerp(a, borderA), b, c, c.clone().lerp(d, borderB)], apronFinish],
      ] : [[[a, b, c, d], 0]];
      for (const [stripe, finishIndex] of stripes) {
        const outline = stripe.map(plan);
        const rings = matching.length || landing ? deckDifference(outline, matching, landing) : [[outline]];
        for (const polygon of rings) {
          const paths = polygon.map((ring) => {
            const closed = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
            return closed ? ring.slice(0, -1) : ring;
          });
          if (paths[0].length < 3) continue;
          fragments.push(paths);
          const shape = paths.map((ring) => ring.map(([x, z]) => new Vector2(x, z)));
          const triangles = ShapeUtils.triangulateShape(shape[0], shape.slice(1));
          const indices = paths.flat().map(([x, z]) => {
            const p = point(x, height(x, z), z);
            const t = clamp(p.clone().sub(points[i]).setY(0).dot(axis) / squared, 0, 1);
            const left = a.clone().lerp(d, t);
            const right = b.clone().lerp(c, t).sub(left).setY(0);
            const u = clamp(p.clone().sub(left).setY(0).dot(right) / Math.max(1e-5, right.lengthSq()), 0, 1);
            const match = surveyed.length && onSurvey(p, nearby + .0001);
            // The new boundary shares the height of the actual walk at the seam.
            if (match) {
              p.y = match.y;
              for (const [at, port] of ports.entries()) {
                if (horizontalDistance(p, port) <= 20) seams[at].push(p);
              }
            }
            // Let the adjoining surface set the common edge level. The route
            // keeps its own profile everywhere beyond that interface.
            for (const face of joinable) {
              if (!intersects(face.bounds, [x, z, x, z], .00005)) continue;
              const y = surfaceAtEdge(face, x, z);
              if (y === null || Math.abs(y - p.y) > tolerance + .1) continue;
              p.y = y;
              break;
            }
            const standard = sheetDepth(u, depth, ctx.shell);
            const thickness = apron ? mix(standard, apron.thickness, mix(blends[i], blends[i + 1], t)) : standard;
            return vertex([x, z], p.y, thickness);
          });
          for (const [u, v, w] of triangles) {
            const a = indices[u], b = indices[v], c = indices[w];
            if (a === b || b === c || c === a) continue;
            const x = vertices[b * 3] - vertices[a * 3], z = vertices[b * 3 + 2] - vertices[a * 3 + 2];
            const dx = vertices[c * 3] - vertices[a * 3], dz = vertices[c * 3 + 2] - vertices[a * 3 + 2];
            if (Math.abs(z * dx - x * dz) <= 1e-8) continue;
            cap.push(a, ...(z * dx - x * dz > 0 ? [b, c] : [c, b]));
            capFinishes.push({ top: finishIndex, side: borderA || borderB ? apronFinish : 0 });
          }
        }
      }
      // Offset strips on a tight turn can overlap. Keep a single cap at their common level.
      nearbyPaving.push({ ring: bounds, bounds: range, height, low: Math.min(a.y, d.y), high: Math.max(a.y, d.y) });
    }
    if (branches.length && route.source.registered) {
      for (const [i, port] of ports.entries()) {
        if (onSurvey(port)) seams[i].push(...sections[i === 0 ? 0 : last]);
      }
    }
    if (platform) route.landingFace = entry.point.toArray();
    route.pavement = fragments;
    recordJunctions(route, points, ports, seams);
    if (!branches.length) return;
    for (let i = capStart; i < cap.length; i += 3) {
      const triangle = cap.slice(i, i + 3).map((index) => point(...vertices.slice(index * 3, index * 3 + 3)));
      const height = surface(...triangle);
      if (!height) continue;
      const ring = triangle.map(plan);
      builtPaving.push({ height, ring, bounds: extent(ring),
        low: Math.min(...triangle.map((q) => q.y)), high: Math.max(...triangle.map((q) => q.y)) });
    }
  }

  lay(route, widthAt, false);
  for (const branch of branches) lay(branch.route, branch.widthAt, true);
  const { faces: loft, material } = stitchCap(cap, vertices, levels, capFinishes);
  separatePointContacts(loft, vertices, levels);
  const count = levels.length;
  const facesByEdge = new Map();
  const batches = finishes.map(() => []);
  for (let i = 0; i < loft.length; i += 3) {
    const [a, b, c] = loft.slice(i, i + 3);
    const { top, side } = material[i / 3];
    batches[top].push(a, b, c);
    batches[side].push(a + count, c + count, b + count);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = Math.min(u, v) + ',' + Math.max(u, v);
      if (facesByEdge.has(key)) facesByEdge.delete(key);
      else facesByEdge.set(key, [u, v, side]);
    }
  }
  for (const [a, b, side] of facesByEdge.values()) batches[side].push(b, a, a + count, b, a + count, b + count);
  const bottom = vertices.map((n, i) => i % 3 === 1 ? n - levels[Math.floor(i / 3)] : n);
  const name = route.through ? 'Public passage merged with the district decks' : 'Paved approach with surveyed deck junction';
  if (loft.length) {
    const geometry = buffer([...vertices, ...bottom], batches.flat());
    let offset = 0;
    if (finishes.length > 1) {
      for (const [i, batch] of batches.entries()) {
        geometry.addGroup(offset, batch.length, i);
        offset += batch.length;
      }
    }
    mesh(parent, geometry, finishes.length > 1 ? finishes : finish, name);
  }
  const paving = [];
  for (let i = 0; i < loft.length; i += 3) {
    const tri = loft.slice(i, i + 3).map((index) => point(...vertices.slice(index * 3, index * 3 + 3)));
    const height = surface(...tri);
    const ring = tri.map(plan);
    if (height) paving.push({ height, ring, bounds: extent(ring), tier: route.tier });
  }
  const walkSurface = surfaceLookup(paving);
  for (const part of [route, ...branches.map(({ route }) => route)]) part.walkSurface = walkSurface;
  return { loops: pavingBoundary(facesByEdge, vertices), sides, paving };
}

function pavingBoundary(edges, vertices) {
  const outgoing = new Map([...edges.values()]);
  const loops = [];
  while (outgoing.size) {
    const start = outgoing.keys().next().value;
    const loop = [];
    let i = start;
    while (outgoing.has(i)) {
      loop.push(point(vertices[3 * i], vertices[3 * i + 1], vertices[3 * i + 2]));
      const next = outgoing.get(i);
      outgoing.delete(i);
      i = next;
    }
    if (i === start && loop.length > 2) loops.push(loop);
  }
  return loops;
}

function recordJunctions(route, points, ports, seams) {
  const last = points.length - 1;
  const junctions = seams.map((seam, i) => {
    if (!seam.length) return undefined;
    const side = lateral(points, i ? last : 0);
    const near = seam.sort((a, b) => horizontalDistance(a, ports[i]) - horizontalDistance(b, ports[i])).slice(0, 16);
    near.sort((a, b) => a.dot(side) - b.dot(side));
    return [near[0].toArray(), near.at(-1).toArray()];
  });
  [route.sourceJunction, route.outletJunction] = junctions;
}

export function matchedWalk(points, sample) {
  return points.map((q) => q.clone().setY((sample(q)?.y ?? q.y) + separation));
}
