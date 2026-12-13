import { BufferGeometry, Float32BufferAttribute, Group, Mesh, ShapeUtils, Vector2 } from '../vendor/three.js';

const triangleLimit = 1000000;

function triangulate(face, vertices) {
  if (face.length === 3) return [[0, 1, 2]];
  const normal = [0, 0, 0];
  for (const [i, a] of face.entries()) {
    const b = face[(i + 1) % face.length];
    for (let axis = 0; axis < 3; axis += 1) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      normal[axis] += vertices[a * 3 + u] * vertices[b * 3 + v] - vertices[a * 3 + v] * vertices[b * 3 + u];
    }
  }
  const drop = normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
  const u = (drop + 1) % 3, v = (drop + 2) % 3;
  const outline = face.map((i) => new Vector2(vertices[i * 3 + u], vertices[i * 3 + v]));
  return ShapeUtils.triangulateShape(outline, []).map(([a, b, c]) => normal[drop] < 0 ? [a, c, b] : [a, b, c]);
}

export function parseObj(input) {
  const root = new Group();
  const header = input.slice(0, 4096).split(/\r?\n/).filter((line) => line.trimStart().startsWith('#')).join('\n');
  root.userData.up = /\bz[ -]*up\b/i.test(header) ? 'z' : 'y';
  const vertices = [], normals = [], batches = new Map();
  let object = '', groups = [], material = '', batch, count = 0;
  const source = input.replace(/\\[ \t]*(?:\r\n|\n|\r)/g, ' ');
  for (const match of source.matchAll(/[^\r\n]+/g)) {
    const line = match[0].split('#', 1)[0].trim();
    if (!line) continue;
    const space = line.search(/\s/);
    const key = space < 0 ? line : line.slice(0, space);
    const value = space < 0 ? '' : line.slice(space).trim();
    if (key === 'v') {
      const xyz = value.split(/\s+/, 3).map(Number);
      if (xyz.length !== 3 || !xyz.every(Number.isFinite)) throw new Error('The OBJ contains an invalid vertex.');
      vertices.push(...xyz);
    } else if (key === 'vn') {
      const normal = value.split(/\s+/, 3).map(Number);
      normals.push(normal.length === 3 && normal.every(Number.isFinite) ? normal : undefined);
    } else if (key === 'o' || key === 'g') {
      if (key === 'o') object = value;
      else groups = value.split(/\s+/).filter(Boolean);
      batch = undefined;
    } else if (key === 'usemtl') {
      material = value;
    } else if (key === 'f') {
      const face = value.split(/\s+/).map((token) => {
        const [vertex, , normal] = token.split('/', 3);
        const raw = Number(vertex);
        const index = raw < 0 ? vertices.length / 3 + raw : raw - 1;
        if (!Number.isInteger(raw) || index < 0 || index >= vertices.length / 3) {
          throw new Error('The OBJ contains a face that refers to a missing vertex.');
        }
        const vn = Number(normal);
        return { index, normal: vn < 0 ? normals.length + vn : vn - 1 };
      }).filter(({ index }, i, list) => i === 0 || index !== list[i - 1].index);
      if (face.length > 1 && face.at(-1).index === face[0].index) face.pop();
      if (face.length < 3) continue;
      if (!batch) {
        const label = JSON.stringify([object, groups]);
        if (!batches.has(label)) batches.set(label, { object, groups, materials: new Set(), local: new Map(), positions: [], normals: [], completeNormals: true, indices: [] });
        batch = batches.get(label);
      }
      if (material) batch.materials.add(material);
      for (const triangle of triangulate(face.map(({ index }) => index), vertices)) {
        if (++count > triangleLimit) throw new Error('Use an OBJ with 1,000,000 triangles or fewer.');
        for (const corner of triangle) {
          const { index, normal } = face[corner];
          const direction = normals[normal];
          const key = direction ? index + '/' + normal : index;
          if (!batch.local.has(key)) {
            batch.local.set(key, batch.positions.length / 3);
            // Translate away from a georeferenced origin before rounding to GPU floats.
            for (let axis = 0; axis < 3; axis += 1) batch.positions.push(vertices[index * 3 + axis] - vertices[axis]);
            if (direction) batch.normals.push(...direction);
            else batch.completeNormals = false;
          }
          batch.indices.push(batch.local.get(key));
        }
      }
    }
  }
  for (const batch of batches.values()) {
    if (!batch.indices.length) continue;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(batch.positions, 3));
    if (batch.completeNormals) geometry.setAttribute('normal', new Float32BufferAttribute(batch.normals, 3));
    geometry.setIndex(batch.indices);
    const mesh = new Mesh(geometry, null);
    mesh.name = batch.object || batch.groups.join(' ');
    mesh.userData.sourceLabels = [batch.object, ...batch.groups].filter(Boolean);
    mesh.userData.sourceMaterials = [...batch.materials];
    root.add(mesh);
  }
  return root;
}
