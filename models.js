import * as T from './vendor/three.js';
import { clearMaterialStudy } from './materials.js';
import { group, mesh } from './design/geometry.js';
import { generate } from './design/generator.js';
import { parseObj } from './design/obj-import.js';

export { presets, customForm, formDetails, importedDefaults, parameterSpecs, grounding } from './design/catalog.js';
export const buildModel = generate;

export function measure(object) {
  return new T.Box3().setFromObject(object).getSize(new T.Vector3());
}

export function disposeModel(model) {
  if (!model) return;
  clearMaterialStudy(model);
  model.traverse((object) => {
    if (object.isMesh && !object.userData.sharedGeometry) object.geometry.dispose();
  });
}

export async function parseModel(file, extension) {
  let object;
  if (extension === 'glb') {
    const manager = new T.LoadingManager();
    manager.setURLModifier((url) => {
      if (!url.startsWith('blob:') && !url.startsWith('data:')) throw new Error('GLB must embed all resources.');
      return url;
    });
    const loader = new T.GLTFLoader(manager);
    object = (await loader.parseAsync(await file.arrayBuffer(), '')).scene;
  } else if (extension === 'obj') {
    object = parseObj(await file.text());
  } else {
    object = new T.Mesh(new T.STLLoader().parse(await file.arrayBuffer()));
  }
  const model = new T.Group();
  model.name = 'Source geometry';
  object.updateMatrixWorld(true);
  let triangles = 0;
  let component = 0;
  object.traverse((part) => {
    if (!part.isMesh) return;
    const position = part.geometry.getAttribute('position');
    if (!position || position.count < 3) return;
    triangles += Math.floor((part.geometry.index?.count ?? position.count) / 3);
    if (extension !== 'obj' && triangles > 250000) throw new Error('Use a model with 250,000 triangles or fewer.');
    const geometry = (extension === 'obj' ? part.geometry : part.geometry.clone()).applyMatrix4(part.matrixWorld);
    if (extension === 'stl') geometry.rotateX(-Math.PI / 2);
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    if (geometry.getAttribute('position').array.some((value) => !Number.isFinite(value))) throw new Error('The model contains invalid coordinates.');
    const shape = mesh(model, geometry, 'clay', part.name || `Mesh ${++component}`);
    shape.userData.sharedGeometry = true;
    shape.userData.sourceLabels = part.userData.sourceLabels ?? [part.name].filter(Boolean);
    shape.userData.sourceMaterials = part.userData.sourceMaterials ?? [];
  });
  if (triangles === 0) throw new Error('The file has no mesh surfaces.');
  const bounds = new T.Box3().setFromObject(model);
  const center = bounds.getCenter(new T.Vector3());
  model.position.set(-center.x, -bounds.min.y, -center.z);
  // Wrap the centered source so the iteration can apply a separate scale around its origin.
  const centered = new T.Group();
  centered.name = 'Mesh components';
  centered.userData.sourceUp = object.userData.up ?? 'y';
  centered.add(model);
  return centered;
}
