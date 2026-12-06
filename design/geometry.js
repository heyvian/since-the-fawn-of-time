import * as T from '../vendor/three.js';
import { networkPalettes, tiers } from '../connections.js';

const finishes = {
  clay: ['#ece7d9', .72], edge: ['#f3eee4', .57], shade: ['#b2b5ae', .71], glass: ['#51686f', .29],
  ground: ['#bfb7a2', .91], earth: ['#897764', .94], path: ['#d3c7b1', .88], green: ['#9da388', .98],
  dark: ['#494a42', .78], sail: ['#e8ddc6', .75], membrane: ['#d8cdb3', .71], water: ['#87abb3', .44],
  ice: ['#b6d9de', .55], patina: ['#987b62', .79],
  poolBlue: ['#1c91bb', .33], laneBlue: ['#244b85', .51], rinkRed: ['#983f50', .59],
  marketCanvas: ['#a69e90', .82], marketCanvasAlt: ['#bcb2a1', .80],
  printBead: ['#e4dac7', .82],
  contextGround: ['#e6e3d8', .91], contextPath: ['#c9c7bc', .93], contextBlock: ['#d4d0c6', .92],
  contextPark: ['#c9cec1', .97], river: ['#bdcdd0', .6],
  contextHigh: ['#c0c7ca', .86], contextModerate: ['#c7cfca', .9], contextLow: ['#d1d6c9', .94],
};
const materials = Object.fromEntries(Object.entries(finishes).map(([key, [color, roughness]]) => [
  key, new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide }),
]));
materials.viewScreen = new T.MeshStandardMaterial({ color: '#8fbac4', roughness: .23, transparent: true,
  opacity: .41, depthWrite: false, side: T.DoubleSide });
for (const [name, palette] of Object.entries(networkPalettes)) {
  for (const tier of Object.keys(tiers)) {
    materials[`${name}-${tier}`] = new T.MeshBasicMaterial({ color: palette[tier], side: T.DoubleSide, toneMapped: false });
  }
}
export const tau = Math.PI * 2;
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const point = (x, y, z) => new T.Vector3(x, y, z);
const up = point(0, 1, 0);

export function group(parent, name) {
  const object = new T.Group();
  object.name = name;
  parent.add(object);
  return object;
}

export function mesh(parent, geometry, finish, name) {
  const materialFor = (key) => materials[key] ?? materials.clay;
  const multiple = Array.isArray(finish);
  const object = new T.Mesh(geometry, multiple ? finish.map(materialFor) : materialFor(finish));
  object.name = name;
  object.userData.finish = multiple ? finish[0] : finish;
  if (multiple) object.userData.finishes = finish;
  if (object.material.isMeshBasicMaterial) object.userData.networkColour = true;
  if (finish === 'viewScreen') object.userData.keepMaterial = true;
  object.castShadow = finish !== 'viewScreen';
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

export function buffer(positions, indices) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function box(parent, center, width, height, depth, finish, name) {
  const body = mesh(parent, new T.BoxGeometry(width, height, depth), finish, name);
  body.position.copy(center);
  return body;
}

export function beam(parent, start, end, width, finish, name, sides = 6) {
  const delta = end.clone().sub(start);
  const length = delta.length();
  if (length < .001) return;
  const body = mesh(parent, new T.CylinderGeometry(width * .5, width * .5, length, sides, 1), finish, name);
  body.position.copy(start).lerp(end, .5);
  body.quaternion.setFromUnitVectors(up, delta.divideScalar(length));
  return body;
}

export function center(ring) {
  return ring.reduce((total, q) => total.add(q), point(0, 0, 0)).divideScalar(ring.length);
}

export function area(ring) {
  return Math.abs(ring.reduce((sum, q, i) => {
    const n = ring[(i + 1) % ring.length];
    return sum + q.x * n.z - q.z * n.x;
  }, 0) / 2);
}

export function skin(parent, rows, finish, name, { wrap = false, omit } = {}) {
  if (rows.length < 2) return;
  const count = rows[0].length;
  const indices = [];
  for (let r = 0; r < rows.length - 1; r += 1) {
    for (let c = 0; c < count - (wrap ? 0 : 1); c += 1) {
      if (omit?.(r, c)) continue;
      const a = r * count + c;
      const b = r * count + (c + 1) % count;
      indices.push(a, a + count, b, b, a + count, b + count);
    }
  }
  if (!indices.length) return;
  return mesh(parent, buffer(rows.flatMap((row) => row.flatMap((v) => v.toArray())), indices), finish, name);
}

export function closedShell(parent, top, bottom, finish, name, wrap = false) {
  const width = top[0].length;
  const length = top.length;
  const layer = width * length;
  const positions = [...top, ...bottom].flatMap((row) => row.flatMap((q) => q.toArray()));
  const indices = [];
  const quad = (a, b, c, d) => indices.push(a, b, c, a, c, d);
  for (let r = 0; r < (wrap ? length : length - 1); r += 1) {
    const a = r * width, b = (r + 1) % length * width;
    for (let c = 0; c < width - 1; c += 1) {
      const u = a + c, v = b + c;
      quad(u, u + 1, v + 1, v);
      quad(u + layer, v + layer, v + 1 + layer, u + 1 + layer);
    }
    quad(a, b, b + layer, a + layer);
    const end = width - 1;
    quad(b + end, a + end, a + end + layer, b + end + layer);
  }
  if (!wrap) {
    const end = (length - 1) * width;
    for (let c = 0; c < width - 1; c += 1) {
      quad(c + 1, c, c + layer, c + 1 + layer);
      quad(end + c, end + c + 1, end + c + 1 + layer, end + c + layer);
    }
  }
  return mesh(parent, buffer(positions, indices), finish, name);
}

export function shellBearing(parent, foot, head, along, width, shell, name) {
  const across = point(along.z, 0, -along.x);
  const rows = [0, .25, .60, 1].map((t) => {
    const q = foot.clone().lerp(head, t).addScaledVector(across, Math.sin(Math.PI * t) * width * .11 * shell.rise);
    const spread = width * (.37 + t * t * shell.rise * .51 + (1 - t) ** 4 * .24);
    const thickness = Math.min(width * .60, Math.max(shell.gauge, width * .20));
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => q.clone()
      .addScaledVector(along, u * spread).addScaledVector(across, v * thickness));
  });
  return solid(parent, rows, 'shade', name);
}

export function solid(parent, rows, finish, name) {
  if (rows.length < 2) return;
  const count = rows[0].length;
  const positions = rows.flatMap((row) => row.flatMap((v) => v.toArray()));
  const indices = [];
  for (let r = 0; r < rows.length - 1; r += 1) {
    for (let c = 0; c < count; c += 1) {
      const a = r * count + c;
      const b = r * count + (c + 1) % count;
      indices.push(a, a + count, b, b, a + count, b + count);
    }
  }
  for (const [rowIndex, reverse] of [[0, true], [rows.length - 1, false]]) {
    const row = rows[rowIndex];
    const normal = point(0, 0, 0);
    for (let c = 0; c < count; c += 1) normal.add(row[c].clone().cross(row[(c + 1) % count]));
    // Drop the largest normal axis for the planar caps of floors and tunnel mouths.
    const abs = normal.toArray().map(Math.abs);
    const drop = abs.indexOf(Math.max(...abs));
    const projection = row.map((v) => {
      const q = v.toArray().filter((_, i) => i !== drop);
      return new T.Vector2(q[0], q[1]);
    });
    const offset = rowIndex * count;
    const outward = center(row).sub(center(rows[reverse ? 1 : rowIndex - 1]));
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(projection, [])) {
      const cross = row[b].clone().sub(row[a]).cross(row[c].clone().sub(row[a]));
      if (cross.lengthSq() < 1e-12) continue;
      const invert = cross.dot(outward) < 0;
      indices.push(offset + a, offset + (invert ? c : b), offset + (invert ? b : c));
    }
  }
  return mesh(parent, buffer(positions, indices), finish, name);
}

export const atHeight = (ring, y) => ring.map((v) => v.clone().setY(y));

export function tangent(points, i, horizontal = true) {
  const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
  const direction = b.clone().sub(a);
  if (horizontal) direction.y = 0;
  return direction.normalize();
}

export function lateral(points, i) {
  const t = tangent(points, i);
  return point(t.z, 0, -t.x);
}

export function deck(parent, points, widthAt, depth, finish, name) {
  const rows = points.map((start, i) => {
    const side = lateral(points, i);
    const w = widthAt(i / (points.length - 1)) * .5;
    const left = start.clone().addScaledVector(side, -w);
    const right = start.clone().addScaledVector(side, w);
    return [left, right, right.clone().setY(start.y - depth), left.clone().setY(start.y - depth)];
  });
  return solid(parent, rows, finish, name);
}

export function cubic(a, b, c, d, segments = 30) {
  return new T.CubicBezierCurve3(a, b, c, d).getPoints(segments);
}

export function horizontalDistance(a, b) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}
