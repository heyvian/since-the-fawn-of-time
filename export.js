import { Vector3 } from './vendor/three.js';

const safeName = (name) => name.replaceAll(/[^\p{L}\p{N}_-]/gu, '_').replaceAll(/_+/g, '_').slice(0, 100) || 'Building';

function* components(root, parents = []) {
  if (root.userData.previewContext) return;
  const path = root.name ? [...parents, root.name] : parents;
  if (root.isMesh && root.geometry?.getAttribute('position')) {
    yield { mesh: root, layers: parents, name: root.name || 'Mesh' };
  }
  for (const child of root.children) yield* components(child, path);
}

function geometryData(mesh) {
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const point = new Vector3();
  return {
    positions() {
      return Array.from({ length: positions.count }, (_, i) =>
        point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).toArray());
    },
    *faces() {
      const length = index?.count ?? positions.count;
      const flipped = mesh.matrixWorld.determinant() < 0;
      for (let i = 0; i + 2 < length; i += 3) {
        const a = index ? index.getX(i) : i;
        const b = index ? index.getX(i + 1) : i + 1;
        const c = index ? index.getX(i + 2) : i + 2;
        if (a !== b && b !== c && c !== a) yield flipped ? [a, c, b] : [a, b, c];
      }
    },
  };
}

export function toObj(root) {
  root.updateMatrixWorld(true);
  const output = ['# Fawn of Time | Wavefront OBJ | metres | Y up\n'];
  const counts = new Map();
  let offset = 1;
  for (const { mesh, layers, name } of components(root)) {
    const group = [...layers, name].map(safeName).join('__');
    const number = (counts.get(group) ?? 0) + 1;
    counts.set(group, number);
    const data = geometryData(mesh);
    const points = data.positions();
    output.push(`o ${group}_${number}\ng ${group}_${number}\ns 1\n`);
    for (const point of points) output.push(`v ${point.map((value) => value.toFixed(6)).join(' ')}\n`);
    for (const face of data.faces()) output.push(`f ${face.map((i) => i + offset).join(' ')}\n`);
    offset += points.length;
  }
  return new Blob(output, { type: 'text/plain' });
}

let rhinoRuntime;
async function rhinoLibrary() {
  if (!rhinoRuntime) {
    rhinoRuntime = import('./vendor/rhino3dm.js').then(({ default: initialize }) => initialize({
      locateFile: (file) => new URL(`./vendor/${file}`, import.meta.url).href,
    })).catch((error) => {
      rhinoRuntime = undefined;
      throw error;
    });
  }
  return rhinoRuntime;
}

export async function to3dm(root) {
  const rhino = await rhinoLibrary();
  const doc = new rhino.File3dm();
  root.updateMatrixWorld(true);
  doc.applicationName = 'Fawn of Time';
  doc.settings().modelUnitSystem = rhino.UnitSystem.Meters;
  const layers = doc.layers();
  const objects = doc.objects();
  const indexes = new Map();

  function layer(paths, color) {
    let parentId;
    let index;
    for (const name of paths) {
      const key = JSON.stringify([parentId, name]);
      if (!indexes.has(key)) {
        const item = new rhino.Layer();
        item.name = name.replaceAll('::', ' ').trim().slice(0, 120) || 'Components';
        item.color = color;
        if (parentId) item.parentLayerId = parentId;
        const index = layers.add(item);
        item.delete();
        if (index < 0) throw new Error('Could not create a component layer.');
        const stored = layers.findIndex(index);
        indexes.set(key, { index, id: stored.id });
        stored.delete();
      }
      ({ index, id: parentId } = indexes.get(key));
    }
    return index;
  }

  try {
    for (const { mesh, layers: paths, name } of components(root)) {
      const data = geometryData(mesh);
      const native = new rhino.Mesh();
      const attributes = new rhino.ObjectAttributes();
      const vertices = native.vertices();
      const faces = native.faces();
      try {
        const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const color = material.color?.getHex() ?? 0xc1ada1;
        attributes.layerIndex = layer([...paths, name], { r: color >> 16, g: (color >> 8) & 255, b: color & 255, a: 255 });
        attributes.name = name;
        for (const [x, y, z] of data.positions()) vertices.add(x, -z, y);
        for (const [a, b, c] of data.faces()) faces.addTriFace(a, b, c);
        const normals = native.normals();
        normals.computeNormals();
        normals.delete();
        native.compact();
        objects.add(native, attributes);
      } finally {
        faces.delete();
        vertices.delete();
        attributes.delete();
        native.delete();
      }
    }
    return new Blob([doc.toByteArray()], { type: 'application/octet-stream' });
  } finally {
    doc.delete();
  }
}

export function download(blob, name, extension) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeName(name)}.${extension}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
