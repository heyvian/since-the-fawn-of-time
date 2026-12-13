import clipping from '../vendor/clipper.js';
import { Box3, Vector3 } from '../vendor/three.js';

const precision = 1000;
export const gridPoint = (x, z) => ({ X: Math.round(x * precision), Y: Math.round(z * precision) });
export const metres = ({ X, Y }) => [X / precision, Y / precision];
export const ringArea = (path) => Math.abs(clipping.Clipper.Area(path)) / precision ** 2;
export const contains = (path, q) => clipping.Clipper.PointInPolygon(q, path) !== 0;
const simplify = (path) => clipping.Clipper.CleanPolygon(path, 4);
const positive = (path, want = true) => clipping.Clipper.Orientation(path) === want ? path : [...path].reverse();

export function platePolygons(paths, cuts = []) {
  const clip = new clipping.Clipper(clipping.Clipper.ioStrictlySimple);
  clip.AddPaths(paths, clipping.PolyType.ptSubject, true);
  if (cuts.length) clip.AddPaths(cuts.map((path) => positive(path)), clipping.PolyType.ptClip, true);
  const tree = new clipping.PolyTree();
  clip.Execute(cuts.length ? clipping.ClipType.ctDifference : clipping.ClipType.ctUnion,
    tree, clipping.PolyFillType.pftNonZero, clipping.PolyFillType.pftNonZero);
  return clipping.JS.PolyTreeToExPolygons(tree).map(({ outer, holes }) =>
    ({ outer: simplify(outer), holes: holes.map(simplify).filter((path) => path.length >= 3) }))
    .filter(({ outer }) => outer.length >= 3 && ringArea(outer) >= 3);
}

export function insetPlate({ outer, holes }, distance) {
  if (distance < .003) return [outer, ...holes];
  const offset = new clipping.ClipperOffset(2, 15);
  offset.AddPaths([outer, ...holes], clipping.JoinType.jtRound, clipping.EndType.etClosedPolygon);
  const paths = [];
  offset.Execute(paths, -distance * precision);
  return paths;
}

function nested(paths) {
  const ordered = paths.map((path) => ({ path, area: ringArea(path) })).filter(({ area }) => area >= .2)
    .sort((a, b) => b.area - a.area);
  return ordered.map(({ path }, i) => positive(path,
    ordered.slice(0, i).filter(({ path: enclosing }) => path.every((q) => contains(enclosing, q))).length % 2 === 0));
}

export function layerRole(labels) {
  const words = labels.join(' ').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/[^a-z\d]+/gi, ' ').toLowerCase();
  if (/\b(bridge|skybridge|skywalk|catwalk|transfer gallery)s?\b/.test(words)) return 'bridge';
  if (/\b(floor|slab|deck|floorplate|storey|story|level)s?\b/.test(words)) return 'floor';
  if (/\b(tower|facade|envelope|massing|shell|podium|wing)s?\b/.test(words)) return 'massing';
  if (/\b(terrain|ground plane|survey|context|landscape|furniture|people|railing|guard|supports?|site|paving|roof canopy)\b/.test(words)) return 'context';
  return 'unclassified';
}

function meshData(form) {
  form.updateWorldMatrix(true, true);
  const parts = [], source = [];
  let imported = false;
  form.traverse((part) => {
    if (!part.isMesh) return;
    const attr = part.geometry.getAttribute('position');
    if (!attr) return;
    const labels = part.userData.sourceLabels ?? [];
    if (part.userData.sourceLabels) imported = true;
    const role = layerRole(labels);
    source.push({ labels, role });
    const data = { part, attr, role };
    parts.push(data);
  });
  // A studio OBJ also includes site and approach geometry as separate objects.
  const building = parts.filter(({ part }) => /(?:^|__)Form__/.test(part.name));
  const chosen = (building.length ? building : parts).filter(({ role }) => role !== 'context');
  const bounds = new Box3();
  const q = new Vector3();
  const meshes = (chosen.length ? chosen : parts).map(({ part, attr, role }) => {
    const vertices = new Float32Array(attr.count * 3);
    for (let i = 0; i < attr.count; i += 1) {
      q.fromBufferAttribute(attr, i).applyMatrix4(part.matrixWorld).toArray(vertices, i * 3);
      bounds.expandByPoint(q);
    }
    return { vertices, index: part.geometry.index?.array, role };
  });
  return { bounds, meshes, source, imported };
}

function faceLevels(meshes, extent) {
  const planes = new Map();
  for (const { vertices, index, role } of meshes) {
    const count = index?.length ?? vertices.length / 3;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = (index ? index[i] : i) * 3, b = (index ? index[i + 1] : i + 1) * 3, c = (index ? index[i + 2] : i + 2) * 3;
      const low = Math.min(vertices[a + 1], vertices[b + 1], vertices[c + 1]);
      const high = Math.max(vertices[a + 1], vertices[b + 1], vertices[c + 1]);
      if (high - low > .035) continue;
      const area = Math.abs((vertices[b] - vertices[a]) * (vertices[c + 2] - vertices[a + 2])
        - (vertices[c] - vertices[a]) * (vertices[b + 2] - vertices[a + 2])) / 2;
      if (area < .015) continue;
      const y = Math.round((low + high) * 10) / 20;
      const plane = planes.get(y) ?? { y, area: 0, paths: [], bridgePaths: [] };
      plane.area += role === 'floor' ? area * 1.25 : area;
      const path = [a, b, c].map((j) => gridPoint(vertices[j], vertices[j + 2]));
      if (role === 'bridge') plane.bridgePaths.push(path);
      plane.paths.push(path);
      planes.set(y, plane);
    }
  }
  const levels = [];
  for (const plane of [...planes.values()].sort((a, b) => a.y - b.y)) {
    if (plane.area < Math.max(3, extent.x * extent.z * (plane.bridgePaths.length ? .005 : .028))) continue;
    const prior = levels.at(-1);
    if (prior && plane.y - prior.y < .48) {
      if (plane.area >= prior.area * .55) levels[levels.length - 1] = plane;
    } else levels.push(plane);
  }
  return levels;
}

function cadence(planes) {
  const gaps = planes.slice(1).map((plane, i) => plane.y - planes[i].y).filter((gap) => gap >= 2.25 && gap <= 8);
  const groups = gaps.map((gap) => gaps.filter((other) => Math.abs(other - gap) < .22));
  const best = groups.sort((a, b) => b.length - a.length)[0];
  return best?.length >= 2 ? Math.round(best.reduce((a, b) => a + b) / best.length * 100) / 100 : undefined;
}

function contours(segments) {
  const points = new Map(), edges = new Map();
  const key = (q) => q.X + ',' + q.Y;
  for (const [a, b] of segments) {
    const u = key(a), v = key(b);
    if (u === v) continue;
    points.set(u, a);
    points.set(v, b);
    if (!edges.has(u)) edges.set(u, new Set());
    if (!edges.has(v)) edges.set(v, new Set());
    edges.get(u).add(v);
    edges.get(v).add(u);
  }
  const endpoints = [...edges].filter(([, neighbours]) => neighbours.size === 1).map(([at]) => at);
  const used = new Set(), buckets = new Map(), gap = 24;
  for (const key of endpoints) {
    const { X, Y } = points.get(key);
    const bucket = Math.floor(X / gap) + ',' + Math.floor(Y / gap);
    if (!buckets.has(bucket)) buckets.set(bucket, []);
    buckets.get(bucket).push(key);
  }
  for (const a of endpoints) {
    if (used.has(a)) continue;
    const p = points.get(a);
    const u = Math.floor(p.X / gap), v = Math.floor(p.Y / gap);
    let b, distance = gap;
    for (let i = u - 1; i <= u + 1; i += 1) {
      for (let j = v - 1; j <= v + 1; j += 1) {
        for (const candidate of buckets.get(i + ',' + j) ?? []) {
          if (candidate === a || used.has(candidate) || edges.get(a).has(candidate)) continue;
          const q = points.get(candidate), delta = Math.hypot(p.X - q.X, p.Y - q.Y);
          if (delta < distance) { b = candidate; distance = delta; }
        }
      }
    }
    if (!b) continue;
    edges.get(a).add(b);
    edges.get(b).add(a);
    used.add(a);
    used.add(b);
  }
  const paths = [];
  let open = 0;
  for (const [start, neighbours] of [...edges].sort((a, b) => a[1].size - b[1].size)) {
    while (neighbours.size) {
      const path = [points.get(start)];
      let at = start, prior;
      while (edges.get(at).size) {
        const options = [...edges.get(at)];
        const p = points.get(at);
        const before = points.get(prior);
        const alignment = (key) => {
          const q = points.get(key), dx = q.X - p.X, dz = q.Y - p.Y;
          return ((p.X - before.X) * dx + (p.Y - before.Y) * dz) / Math.hypot(dx, dz);
        };
        const next = options.length > 1 && before ? options.sort((a, b) => alignment(b) - alignment(a))[0] : options[0];
        edges.get(at).delete(next);
        edges.get(next).delete(at);
        prior = at;
        at = next;
        if (at === start) break;
        path.push(points.get(at));
      }
      if (at === start && path.length >= 3) paths.push(simplify(path));
      else open += 1;
    }
  }
  return { paths: nested(paths), open };
}

function sectionMeshes(meshes, levels) {
  const segments = Array.from({ length: levels.length }, () => []);
  for (const { vertices, index, role } of meshes) {
    const count = index?.length ?? vertices.length / 3;
    for (let i = 0; i + 2 < count; i += 3) {
      const offsets = [0, 1, 2].map((j) => (index ? index[i + j] : i + j) * 3);
      const heights = offsets.map((j) => vertices[j + 1]);
      const low = Math.min(...heights), high = Math.max(...heights);
      if (high - low < .005) continue;
      let first = 0, last = levels.length;
      while (first < last) {
        const mid = (first + last) >> 1;
        if (levels[mid] < low) first = mid + 1;
        else last = mid;
      }
      for (let level = first; level < levels.length && levels[level] < high; level += 1) {
        const y = levels[level], hits = [];
        for (let k = 0; k < 3; k += 1) {
          const j = (k + 1) % 3;
          if ((heights[k] > y) === (heights[j] > y)) continue;
          const a = offsets[k], b = offsets[j], t = (y - heights[k]) / (heights[j] - heights[k]);
          hits.push(gridPoint(vertices[a] + (vertices[b] - vertices[a]) * t, vertices[a + 2] + (vertices[b + 2] - vertices[a + 2]) * t));
        }
        if (hits.length === 2) segments[level].push({ hits, role });
      }
    }
  }
  return segments.map((section) => {
    const { paths, open } = contours(section.map(({ hits }) => hits));
    return { paths, open, namedBridge: section.some(({ role }) => role === 'bridge') };
  });
}

const asPath = (ring, outer = true) => positive(ring.map((q) => gridPoint(q.x, q.z)), outer);

function sectionBodies(source, y) {
  const paths = [];
  for (const { rings, atrium, atriumFrom = -Infinity } of source.bodies) {
    if (y < rings[0][0].y - .01 || y >= rings.at(-1)[0].y - .03) continue;
    const index = Math.max(0, rings.findIndex((ring) => ring[0].y > y) - 1);
    const a = rings[index], b = rings[index + 1];
    const t = Math.max(0, (y - a[0].y) / (b[0].y - a[0].y));
    const ring = a.map((q, i) => q.clone().lerp(b[i], t));
    paths.push(asPath(ring));
    if (atrium && y >= atriumFrom) {
      const center = ring.reduce((sum, q) => sum.add(q), new Vector3()).divideScalar(ring.length);
      paths.push(asPath(ring.map((q) => center.clone().lerp(q, atrium)), false));
    }
  }
  for (const { outer, inner, cut } of source.podium ?? []) {
    if (Math.abs(y - outer[0].y) > .23) continue;
    if (cut?.length) {
      const start = cut.at(-1) + 1;
      const indices = Array.from({ length: outer.length + 1 - cut.length }, (_, i) => (start + i) % outer.length);
      paths.push(asPath([...indices.map((i) => outer[i]), ...indices.reverse().map((i) => inner[i])]));
    } else paths.push(asPath(outer), asPath(inner, false));
  }
  let namedBridge = false;
  for (const { points, width } of source.links ?? []) {
    if (Math.abs(y - points[0].y) > .32) continue;
    const side = (sign) => points.map((q, i) => {
      const a = points[Math.max(i - 1, 0)], b = points[Math.min(i + 1, points.length - 1)];
      const normal = new Vector3(b.z - a.z, 0, a.x - b.x).normalize();
      return q.clone().addScaledVector(normal, sign * width / 2);
    });
    paths.push(asPath([...side(1), ...side(-1).reverse()]));
    namedBridge = true;
  }
  return { paths, open: 0, namedBridge };
}

export function makeFloorSource(form, native) {
  if (native?.bodies.length) {
    const bounds = new Box3().setFromPoints(native.bodies.flatMap(({ rings }) => rings.flat()));
    return { ...native, bounds, planes: [], source: [], kind: 'model grid' };
  }
  const data = meshData(form);
  const planes = faceLevels(data.meshes, data.bounds.getSize(new Vector3()));
  return { ...data, planes, pitch: cadence(planes), kind: 'detected from horizontal surfaces' };
}

export function sectionFloors(source, settings) {
  const { bounds, planes } = source;
  const height = settings.height || source.pitch || 3.6;
  if (bounds.isEmpty()) return { height, levels: [], open: 0, limited: false };
  const startingPlane = !settings.height && source.pitch && planes.find(({ y }) => y < bounds.min.y + height * .6);
  const base = (startingPlane?.y ?? bounds.min.y) + settings.datum;
  const first = base + Math.max(0, Math.ceil((bounds.min.y - base) / height)) * height;
  const count = Math.max(0, Math.ceil((bounds.max.y - first - .10) / height));
  const heights = Array.from({ length: Math.min(120, count) }, (_, i) => {
    const expected = first + i * height;
    if (settings.height || settings.datum || !source.pitch) return expected;
    const nearest = planes.reduce((best, site) =>
      Math.abs(site.y - expected) < Math.abs(best - expected) ? site.y : best, Infinity);
    return Math.abs(nearest - expected) <= Math.min(.65, height * .17) ? nearest : expected;
  });
  const sections = source.bodies ? heights.map((y) => sectionBodies(source, y))
    : sectionMeshes(source.meshes, heights.map((y) => y + .047));
  const levels = sections.map(({ paths, namedBridge, open }, i) => {
    const y = heights[i];
    const plane = planes.find((plane) => Math.abs(plane.y - y) < .24);
    const bridge = planes.find((plane) => Math.abs(plane.y - y) < .32 && plane.bridgePaths.length);
    const exact = paths.length ? [...paths, ...(bridge?.bridgePaths.map((path) => positive(path)) ?? [])]
      : plane?.paths.map((path) => positive(path)) ?? [];
    return { index: i, y, polygons: platePolygons(exact), namedBridge: namedBridge || Boolean(bridge), open };
  });
  // A short joined interval between levels with distinct wings is a possible transfer.
  for (const [i, level] of levels.entries()) {
    const independentBelow = levels.slice(Math.max(0, i - 2), i).some(({ polygons }) => polygons.length > level.polygons.length);
    const independentAbove = levels.slice(i + 1, i + 3).some(({ polygons }) => polygons.length > level.polygons.length);
    level.transfer = level.namedBridge || Boolean(level.polygons.length && independentBelow && independentAbove);
  }
  return { height, levels, open: levels.reduce((sum, level) => sum + level.open, 0), limited: count > 120 };
}
