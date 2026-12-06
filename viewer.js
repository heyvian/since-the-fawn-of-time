import * as T from './vendor/three.js';

export const initialView = (preset) => ({
  azimuth: preset === 'tower' ? -.34 : preset === 'casino' ? 1.16 : .60,
  elevation: preset === 'tower' ? .48 : .63,
  zoom: 1, panX: 0, panY: 0,
});

function cutEdges(model, cut) {
  const positions = [];
  const points = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const meeting = new T.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((part) => {
    if (!part.isMesh || part.userData.previewContext) return;
    const attr = part.geometry.getAttribute('position');
    const index = part.geometry.index;
    for (let i = 0; i + 2 < (index?.count ?? attr.count); i += 3) {
      for (let j = 0; j < 3; j += 1) points[j].fromBufferAttribute(attr, index ? index.getX(i + j) : i + j).applyMatrix4(part.matrixWorld);
      const crossing = [];
      for (let j = 0; j < 3; j += 1) {
        const a = points[j];
        const b = points[(j + 1) % 3];
        if ((a.z < cut) === (b.z < cut)) continue;
        meeting.copy(a).lerp(b, (cut - a.z) / (b.z - a.z));
        crossing.push(meeting.x, meeting.y, cut - .002);
      }
      if (crossing.length === 6) positions.push(...crossing);
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  return geometry;
}

export function createViewer() {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.setClearColor(0, 0);

  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  const eyeCamera = new T.PerspectiveCamera(63, 1, .18, 1200);
  const hemisphere = new T.HemisphereLight('#fff9e8', '#aa9b86', 2.05);
  scene.add(hemisphere);
  const key = new T.DirectionalLight('#fff2dc', 2.45);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = .07;
  key.shadow.bias = -.00025;
  scene.add(key, key.target);

  const cutLine = new T.LineBasicMaterial({ color: '#552a3b' });
  const clear = (canvas) => canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  const framing = new WeakMap();

  function draw(canvas, model, view, thumbnail = false, options = {}) {
    const { clientWidth, clientHeight } = canvas;
    if ((!clientWidth || !clientHeight) && !options.width || !model) return;
    const ratio = Math.min(devicePixelRatio || 1, 1.6);
    const width = options.width ?? Math.round(clientWidth * ratio);
    const height = options.height ?? Math.round(clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (renderer.domElement.width !== width || renderer.domElement.height !== height) {
      renderer.setSize(width, height, false);
    }
    scene.add(model);
    if (!framing.has(model)) {
      const whole = new T.Box3().makeEmpty();
      for (const part of model.children) {
        if (!part.userData.previewContext) whole.union(new T.Box3().setFromObject(part));
      }
      const focus = model.getObjectByName('Form');
      const card = whole.clone();
      if (focus?.children.length) {
        const body = new T.Box3().setFromObject(focus);
        const near = body.getSize(new T.Vector3()).multiplyScalar(.23);
        near.y *= .28;
        card.intersect(body.expandByVector(near));
      }
      framing.set(model, { whole, card });
    }
    const { whole, card } = framing.get(model);
    const bounds = options.width ? whole : card;
    const center = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    const radius = Math.max(1, size.length() * .5);
    const distance = radius * 3.35;
    const direction = new T.Vector3(
      Math.sin(view.azimuth) * Math.cos(view.elevation), Math.sin(view.elevation),
      Math.cos(view.azimuth) * Math.cos(view.elevation),
    );
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    let horizontal = 0;
    let vertical = 0;
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          const point = new T.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
          horizontal = Math.max(horizontal, Math.abs(point.x));
          vertical = Math.max(vertical, Math.abs(point.y));
        }
      }
    }
    const aspect = width / height;
    const padding = thumbnail ? 1.02 : 1.08;
    const { x: side = 0, y: end = 0 } = options.inset ?? {};
    const half = Math.max(vertical / (1 - 2 * end), horizontal / (aspect * (1 - 2 * side))) * padding / view.zoom;
    // Pan is stored in camera-plane units relative to the fitted view height.
    const fittedHeight = 2 * half * view.zoom;
    const shiftX = (view.panX ?? 0) * fittedHeight;
    const shiftY = (view.panY ?? 0) * fittedHeight;
    camera.left = -half * aspect + shiftX;
    camera.right = half * aspect + shiftX;
    camera.top = half + shiftY;
    camera.bottom = -half + shiftY;
    camera.near = Math.max(.001, radius * .001);
    camera.far = distance + radius * 4;
    camera.updateProjectionMatrix();

    const sun = model.userData.solarLight;
    key.intensity = sun && sun[1] <= 0 ? 0 : 2.45;
    key.position.copy(center).addScaledVector(new T.Vector3(...(sun ?? [-.65, 1.15, .55])), radius * 2);
    key.target.position.copy(center);
    Object.assign(key.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: .01, far: radius * 6 });
    key.shadow.camera.updateProjectionMatrix();

    let lines;
    const people = model.getObjectByName('People for scale');
    if (people) people.visible = Boolean(options.people) && options.cut === undefined;
    const contextGroup = model.getObjectByName('Surrounding site');
    const contextVisible = contextGroup?.visible;
    if (options.cut !== undefined) {
      if (contextGroup) contextGroup.visible = false;
      renderer.clippingPlanes = [new T.Plane(new T.Vector3(0, 0, -1), options.cut)];
      lines = new T.LineSegments(cutEdges(model, options.cut), cutLine);
      scene.add(lines);
    }
    const currentCamera = options.eye ? eyeCamera : camera;
    if (options.eye) {
      const { from, to } = options.eye;
      eyeCamera.position.copy(from);
      eyeCamera.lookAt(to);
      eyeCamera.aspect = width / height;
      eyeCamera.updateProjectionMatrix();
      eyeCamera.updateMatrixWorld(true);
    }
    renderer.render(scene, currentCamera);
    renderer.clippingPlanes = [];
    if (contextGroup) contextGroup.visible = contextVisible;
    if (lines) {
      scene.remove(lines);
      lines.geometry.dispose();
    }
    const context = canvas.getContext('2d');
    clear(canvas);
    context.drawImage(renderer.domElement, 0, 0);
    scene.remove(model);
    const projection = new T.Matrix4().multiplyMatrices(currentCamera.projectionMatrix, currentCamera.matrixWorldInverse);
    const project = (x, y, z) => {
      const point = new T.Vector3(x, y, z).applyMatrix4(projection);
      return [(point.x + 1) * width / 2, (1 - point.y) * height / 2];
    };
    project.unitsPerPixel = half * 2 / height;
    return project;
  }

  return { clear, draw };
}
