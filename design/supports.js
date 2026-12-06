import { clamp, group, horizontalDistance, lateral, point, shellBearing, tangent } from './geometry.js';
import { inside } from './routes.js';

function withinPath(q, path, tolerance, radius) {
  const { points, width } = path;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1], b = points[i];
    if (Math.abs(a.y - q.y) > tolerance + 1 && Math.abs(b.y - q.y) > tolerance + 1) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / Math.max(.0001, dx * dx + dz * dz), 0, 1);
    const run = a.clone().lerp(b, t);
    if (Math.abs(run.y - q.y) <= tolerance && horizontalDistance(q, run) <= width * .53 + radius) return true;
  }
  return false;
}

export function supportClears(foot, head, radius, ctx, own, extra = []) {
  const mid = foot.clone().lerp(head, .5);
  const clearance = Math.abs(head.y - foot.y) / 2 + .21;
  // A footprint may meet surveyed ground, while every surveyed walking deck is protected.
  if (ctx.districtSurface && [foot, foot.clone().lerp(head, .25), mid, foot.clone().lerp(head, .75), head].some((q) => {
    const axis = head.clone().sub(foot).setY(0);
    const probes = [point(0, 0, 0), ...[0, 1, 2, 3].map((i) => point(Math.cos(i * Math.PI / 2), 0, Math.sin(i * Math.PI / 2))
      .multiplyScalar(radius + .28))];
    return probes.some((offset) => ctx.districtSurface(q.clone().add(offset).setY(mid.y), clearance + axis.length() * .11));
  })) return false;
  const routes = [...ctx.routes.flatMap((route) => [route, route.branch, route.secondLobby].filter(Boolean)), ...(ctx.socialLinks ?? []), ...extra];
  const intervals = Math.ceil(foot.distanceTo(head) / .46);
  for (let i = 0; i <= intervals; i += 1) {
    const q = foot.clone().lerp(head, i / Math.max(1, intervals));
    if (ctx.obstacles.some(({ polygon, from, to }) => q.y >= from - .05 && q.y <= to + .05 && inside(q, polygon, -radius))) return false;
    if (routes.some((path) => path !== own && withinPath(q, path, .54, radius + .20))) return false;
    if (ctx.supportFeet?.some((v) => Math.abs(v.y - q.y) < 1.1 && horizontalDistance(v, q) < radius + .7)) return false;
  }
  return true;
}

export function fitRouteBearings(parent, route, ctx, depth) {
  const { points, width } = route;
  const span = ctx.detail?.span ?? 8.5;
  const size = (ctx.detail?.column ?? 69) / 100;
  const method = ctx.params.claddingField === 'branching' || ctx.shell.profile === 'rib' ? 'fork'
    : ctx.params.language === 'folded' || ctx.shell.profile === 'fold' ? 'folded' : 'swept';
  const host = group(parent, 'Route bearing study');
  const runs = [0];
  for (let i = 1; i < points.length; i += 1) runs.push(runs.at(-1) + horizontalDistance(points[i], points[i - 1]));
  const stations = [];
  const placed = ctx.supportFeet ??= [];
  let skipped = 0;
  for (let s = span; s < runs.at(-1) - 2.2; s += span) {
    const options = points.map((q, i) => ({ q, i, distance: Math.abs(runs[i] - s) }))
      .filter(({ distance, i }) => distance < span * .42 && i > 2 && i < points.length - 2)
      .sort((a, b) => a.distance - b.distance);
    let fitted;
    for (const { q, i } of options) {
      if (stations.some(({ index }) => Math.abs(runs[index] - runs[i]) < span * .48)) continue;
      const raised = q.y - ctx.groundAt(q.x, q.z) > 1.45;
      if (!raised || ctx.districtSurface(q, .64)
        || Math.min(...[route.start, route.outlet].filter(Boolean).map((p) => horizontalDistance(p, q))) < 4.2
        || (route.entry && horizontalDistance(route.entry.point, q) < 3.1)) continue;
      const along = tangent(points, i), side = lateral(points, i);
      const head = q.clone().setY(q.y - depth * .48);
      const lift = q.y - ctx.groundAt(q.x, q.z);
      const branch = Math.min(width * .34 + .45, lift * .26, 2.2);
      const choices = method === 'fork' ? [[branch, -branch], [0], [branch * 1.25], [-branch * 1.25]]
        : method === 'folded' ? [[branch * .63], [-branch * .63], [0], [branch * 1.30], [-branch * 1.30]]
          : [[branch * .42], [-branch * .42], [0], [branch], [-branch]];
      for (const legs of choices) {
        const lines = legs.map((offset) => {
          const foot = q.clone().addScaledVector(side, offset);
          foot.y = ctx.groundAt(foot.x, foot.z) + .05;
          return [foot, head.clone().addScaledVector(side, clamp(offset, -width * .32, width * .32) * .51)];
        });
        if (!lines.every(([foot, h]) => h.y - foot.y > 1.10
          && supportClears(foot, h, size * (.52 + ctx.shell.rise * .32), ctx, route))) continue;
        fitted = { lines, along, index: i, type: lines.length > 1 ? 'Split shell pier' :
          method === 'folded' ? 'Folded shell pier' : 'Swept shell pier' };
        break;
      }
      if (fitted) break;
    }
    if (!fitted) {
      const near = options[0]?.q;
      if (near && near.y - ctx.groundAt(near.x, near.z) > 1.7 && !ctx.districtSurface(near, .65)) skipped += 1;
      continue;
    }
    stations.push(fitted);
    for (const [foot, head] of fitted.lines) {
      placed.push(foot);
      shellBearing(host, foot, head, fitted.along, size * (fitted.lines.length === 1 ? 1 : .71), ctx.shell, fitted.type);
    }
  }
  host.userData.bearings = stations.map(({ lines, type }) => ({ type, legs: lines.map(([foot, head]) => [foot.toArray(), head.toArray()]) }));
  route.bearingStudy = { count: stations.length, skipped, form: method };
}
