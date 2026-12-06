import { Box3, Vector3 } from './vendor/three.js';
import { tiers } from './connections.js';

export const crossingTypes = { original: 'As designed', elevated: 'Elevated deck', tunnel: 'Recessed tunnel' };
export const structuralSystems = {
  frame: 'Perimeter frame', core: 'Cores and perimeter frame', off: 'Hide conceptual building frame',
};
export const buildDefaults = () => ({
  span: 12, depth: 70, headroom: 32, cover: 13, system: 'frame', column: 90,
  crossings: Object.fromEntries(Object.keys(tiers).map((key) => [key, 'original'])),
});

export function detailedRoute(centers, kind, settings, through, grade, width) {
  if (kind === 'original') return centers;
  const clearance = (settings.headroom + settings.cover) / 10;
  const arch = Math.min(width * .34, settings.headroom * .055) + .32 + settings.depth / 350;
  return centers.map((center, i) => {
    if (!i || i === centers.length - 1) return center.clone();
    const t = i / (centers.length - 1);
    const profile = Math.sin(Math.PI * t) ** 2;
    const point = center.clone();
    if (kind === 'elevated') point.y += settings.headroom / 10 * profile;
    else {
      const lower = Math.min(grade(center) - clearance - arch - .60, center.y - settings.headroom / 10);
      point.y += (lower - center.y) * profile;
    }
    if (!through && kind !== 'elevated' && t > .93) point.y = center.y;
    return point;
  });
}

export function routeMeasurements(centers) {
  let length = 0;
  let steepest = 0;
  for (let i = 1; i < centers.length; i += 1) {
    const a = centers[i - 1];
    const b = centers[i];
    length += a.distanceTo(b);
    const run = Math.hypot(a.x - b.x, a.z - b.z);
    if (run > .1) steepest = Math.max(steepest, Math.abs(a.y - b.y) / run);
  }
  return { length, steepest };
}

export function overheadClearance(centers, meshes) {
  const boxes = meshes.map((mesh) => new Box3().setFromObject(mesh));
  let minimum = Infinity;
  let occupied = false;
  for (const point of centers) {
    for (const bounds of boxes) {
      if (point.x < bounds.min.x || point.x > bounds.max.x || point.z < bounds.min.z || point.z > bounds.max.z) continue;
      if (bounds.min.y > point.y + .02) minimum = Math.min(minimum, bounds.min.y - point.y);
      else if (bounds.max.y > point.y + .15 && bounds.min.y < point.y + .15) occupied = true;
    }
  }
  return { clearance: Number.isFinite(minimum) ? minimum : null, occupied };
}

export function supportStations(centers, spacing) {
  const output = [];
  let distance = 0;
  for (let i = 1; i < centers.length; i += 1) {
    distance += centers[i].distanceTo(centers[i - 1]);
    if (distance < spacing) continue;
    distance = 0;
    if (i < centers.length - 1) output.push(centers[i]);
  }
  return output;
}
