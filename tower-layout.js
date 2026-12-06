import { Vector3 } from './vendor/three.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const cross = (a, b) => a.x * b.z - a.z * b.x;

export function polygonCenter(ring) {
  return ring.reduce((sum, point) => sum.add(point), new Vector3()).multiplyScalar(1 / ring.length);
}

function rayToRim(ring, origin, ray) {
  let nearest = Infinity;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const edge = ring[(i + 1) % ring.length].clone().sub(a);
    const offset = a.clone().sub(origin);
    const denominator = cross(ray, edge);
    if (Math.abs(denominator) < .00001) continue;
    const distance = cross(offset, edge) / denominator;
    const across = cross(offset, ray) / denominator;
    if (distance >= 0 && across >= 0 && across <= 1) nearest = Math.min(nearest, distance);
  }
  return nearest;
}

export function fitDeck(a, b, level, requestedWidth) {
  const centers = [polygonCenter(a), polygonCenter(b)];
  const ray = centers[1].clone().sub(centers[0]).setY(0);
  const centerDistance = ray.length();
  ray.normalize();
  const side = new Vector3(ray.z, 0, -ray.x);
  const distance = [rayToRim(a, centers[0], ray), rayToRim(b, centers[1], ray.clone().negate())];
  if (distance.some((value) => !Number.isFinite(value))) return null;
  const openSpan = centerDistance - distance[0] - distance[1];
  if (openSpan < 1.15) return null;
  const widthLimit = Math.min(...[a, b].map((ring, index) => {
    const extents = ring.map((point) => point.clone().sub(centers[index]).dot(side));
    return Math.min(Math.max(...extents), -Math.min(...extents)) * 1.24;
  }));
  const width = Math.min(requestedWidth, widthLimit);
  if (width < 1.8) return null;

  const bearings = [centers[0].clone().addScaledVector(ray, distance[0]), centers[1].clone().addScaledVector(ray, -distance[1])];
  for (const point of bearings) point.y = level;
  const seat = clamp(width * .24, .65, 1.75);
  return {
    width, openSpan, centers, bearings, level,
    start: bearings[0].clone().addScaledVector(ray, -seat),
    end: bearings[1].clone().addScaledVector(ray, seat),
    seat,
  };
}

export function solveTowerSpans(faces, pitch, transferFloor, sky, roof) {
  const bridges = [];
  const requested = sky.mode === 'off' ? 0 : sky.count;
  const short = Math.min(faces[0].floors, faces[1].floors);
  if (requested && short > transferFloor + 1) {
    const preferred = clamp(Math.round(short * sky.level / 100), transferFloor + 1, short - 1);
    const envelope = sky.mode === 'rigid' ? 3 : 3.5 + sky.crown * .60;
    const separation = Math.max(1, Math.ceil(envelope / pitch), Math.round(short * sky.spacing / 100));
    const fitted = [];
    for (let floor = transferFloor + 1; floor < short; floor += 1) {
      const attachment = fitDeck(faces[0].floorRing(floor), faces[1].floorRing(floor), faces[0].level(floor), sky.width);
      if (attachment) fitted.push({ floor, ...attachment });
    }
    fitted.sort((a, b) => Math.abs(a.floor - preferred) - Math.abs(b.floor - preferred));
    for (const candidate of fitted) {
      if (bridges.length === requested) break;
      if (bridges.some(({ floor }) => Math.abs(floor - candidate.floor) < separation)) continue;
      bridges.push({ ...candidate, type: 'sky', settings: sky });
    }
    bridges.sort((a, b) => a.floor - b.floor);
  }
  if (roof.mode !== 'off') {
    const shortIndex = faces[0].floors <= faces[1].floors ? 0 : 1;
    const highIndex = 1 - shortIndex;
    const a = faces[0].floorRing(short, shortIndex === 0 ? .87 : 1);
    const b = faces[1].floorRing(short, shortIndex === 1 ? .87 : 1);
    const result = fitDeck(a, b, faces[0].level(short), roof.width);
    if (result) bridges.push({ ...result, floor: short, type: 'roof', settings: roof, shortIndex, highIndex });
  }
  return { bridges, requested, available: Math.max(0, short - transferFloor - 1) };
}
