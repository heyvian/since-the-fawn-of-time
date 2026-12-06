import * as T from './vendor/three.js';

export const presets = {
  arena: { name: 'Stadium / Arena', caption: 'Open bowl · sweeping canopy', study: 'Arena study', icon: 'arena', defaults: { width: 132, depth: 106, height: 28, gesture: 54, fluidity: 77, ground: 30 } },
  casino: { name: 'Casino', caption: 'Terraced volumes · folded base', study: 'Casino study', icon: 'casino', defaults: { width: 105, depth: 68, height: 37, gesture: 72, fluidity: 58, ground: 44 } },
  tower: { name: 'Residential Tower', caption: 'Sculpted shaft · lifted lobby', study: 'Residential study', icon: 'tower', defaults: { width: 38, depth: 34, height: 126, gesture: 47, fluidity: 88, ground: 58 } },
};

export const importedDefaults = { width: 100, depth: 100, height: 100, gesture: 0, ground: 24 };
export const parameterSpecs = {
  arena: [
    ['width', 'Overall width', 70, 210, 'm'], ['depth', 'Bowl depth', 55, 160, 'm'],
    ['height', 'Canopy height', 14, 64, 'm'], ['gesture', 'Roof sweep', 0, 100, '%'],
  ],
  casino: [
    ['width', 'Overall width', 55, 180, 'm'], ['depth', 'Podium depth', 40, 125, 'm'],
    ['height', 'Overall height', 16, 78, 'm'], ['gesture', 'Terrace offset', 0, 100, '%'],
  ],
  tower: [
    ['width', 'Overall width', 23, 80, 'm'], ['depth', 'Floor plate depth', 20, 68, 'm'],
    ['height', 'Overall height', 55, 240, 'm'], ['gesture', 'Tower twist', 0, 100, '°'],
  ],
  imported: [
    ['width', 'Width scale', 35, 200, '%'], ['depth', 'Depth scale', 35, 200, '%'],
    ['height', 'Height scale', 35, 240, '%'], ['gesture', 'Rotation', -180, 180, '°'],
  ],
};
export const grounding = {
  arena: { landform: 'Concourse ramp', cut: 'Sunken bowl', lift: 'Raised concourse', through: 'Through passage' },
  casino: { landform: 'Terraced arrival', cut: 'Carved forecourt', lift: 'Floating podium', through: 'Through passage' },
  tower: { landform: 'Landscape fold', cut: 'Recessed plaza', lift: 'Lifted lobby', through: 'Through passage' },
  imported: { landform: 'Landscape apron', cut: 'Recessed court', lift: 'Raised platform', through: 'Through passage' },
};

const palette = {
  clay: '#e8dacc', edge: '#f9ebdc', shade: '#bca793', glass: '#78665c',
  ground: '#c0b099', earth: '#92826d', path: '#d9c8af', green: '#9eaa8d', dark: '#574d46',
};
const material = Object.fromEntries(Object.entries(palette).map(([key, color]) => [
  key, new T.MeshStandardMaterial({ color, side: T.DoubleSide, roughness: .85 }),
]));
const tau = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;

function group(parent, name) {
  const result = new T.Group();
  result.name = name;
  parent.add(result);
  return result;
}

function mesh(parent, geometry, finish, name) {
  const result = new T.Mesh(geometry, material[finish]);
  result.name = name;
  result.castShadow = true;
  result.receiveShadow = true;
  parent.add(result);
  return result;
}

function box(parent, x, y, z, w, h, d, finish, name) {
  const result = mesh(parent, new T.BoxGeometry(w, h, d), finish, name);
  result.position.set(x, y, z);
  return result;
}

function beam(parent, origin, end, thickness, finish, name) {
  const delta = new T.Vector3().subVectors(end, origin);
  const result = mesh(parent, new T.BoxGeometry(thickness, delta.length(), thickness), finish, name);
  result.position.copy(origin).lerp(end, .5);
  result.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
  return result;
}

function outline(segments, rx, rz, y, options = {}) {
  const { fluidity = 1, wave = 0, twist = 0, ox = 0, oz = 0, lift = 0, phase = 0 } = options;
  const power = mix(.64, 1, fluidity);
  const points = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = phase + index * tau / segments;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ripple = 1 + wave * (.66 * Math.cos(3 * angle + .6) + .34 * Math.sin(2 * angle - .4));
    const x = Math.sign(cos) * Math.abs(cos) ** power * rx * ripple;
    const z = Math.sign(sin) * Math.abs(sin) ** power * rz * ripple;
    points.push(new T.Vector3(
      x * Math.cos(twist) - z * Math.sin(twist) + ox,
      y + lift * (.63 * Math.sin(angle + .65) + .37 * Math.cos(2 * angle)),
      x * Math.sin(twist) + z * Math.cos(twist) + oz,
    ));
  }
  return points;
}

function loft(parent, profiles, finish, name, capped = false) {
  const count = profiles[0].length;
  const positions = profiles.flatMap((ring) => ring.flatMap((point) => point.toArray()));
  const indices = [];
  for (let level = 0; level < profiles.length - 1; level += 1) {
    for (let i = 0; i < count; i += 1) {
      const a = level * count + i;
      const b = level * count + (i + 1) % count;
      indices.push(a, a + count, b, b, a + count, b + count);
    }
  }
  if (capped) {
    for (const [profileIndex, bottom] of [[0, true], [profiles.length - 1, false]]) {
      const center = new T.Vector3();
      for (const point of profiles[profileIndex]) center.add(point);
      center.divideScalar(count);
      const centerIndex = positions.length / 3;
      positions.push(...center.toArray());
      const offset = profileIndex * count;
      for (let i = 0; i < count; i += 1) {
        const a = offset + i;
        const b = offset + (i + 1) % count;
        indices.push(centerIndex, bottom ? a : b, bottom ? b : a);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mesh(parent, geometry, finish, name);
}

function throughPassage(terrain, circulation, structure, p, siteWidth, siteDepth) {
  const bearing = (p.approach ?? 20) * Math.PI / 180;
  const direction = new T.Vector3(Math.sin(bearing), 0, Math.cos(bearing));
  const across = new T.Vector3(direction.z, 0, -direction.x);
  const axisLimit = (half, axis) => axis < .0001 ? Infinity : half / axis;
  const width = Math.min(p.width, p.depth) * (p.passageWidth ?? 21) / 100;
  const end = Math.min(axisLimit(siteWidth * .5 - Math.abs(across.x) * width * .57, Math.abs(direction.x)),
    axisLimit(siteDepth * .5 - Math.abs(across.z) * width * .57, Math.abs(direction.z)));
  const strength = p.ground / 100;
  const clearance = 3.2 + strength * 5;
  const trail = group(circulation, 'Public route');
  const bridge = group(structure, 'Transfer bridge');
  const bend = width * .19;
  function pathSection(t, height, halfWidth) {
    const point = direction.clone().multiplyScalar(t * end);
    point.addScaledVector(across, bend * Math.sin(t * Math.PI));
    point.y = height;
    return [point.clone().addScaledVector(across, -halfWidth), point.addScaledVector(across, halfWidth)];
  }
  const surface = [];
  for (let i = 0; i <= 20; i += 1) {
    const t = i / 10 - 1;
    surface.push(...pathSection(t, -.70, width * (.48 + .07 * t * t)));
  }
  const strip = new T.BufferGeometry();
  strip.setAttribute('position', new T.Float32BufferAttribute(surface.flatMap((point) => point.toArray()), 3));
  strip.setIndex(Array.from({ length: 20 }, (_, i) => [i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3]).flat());
  strip.computeVertexNormals();
  mesh(trail, strip, 'green', 'Public walk');

  const span = Math.min(siteWidth, siteDepth) * .21;
  const deckY = clearance - .36;
  const deck = box(bridge, 0, deckY, 0, span * 2.9, .65, span * 1.9, 'clay', 'Transfer slab');
  deck.rotation.y = bearing;
  for (const side of [-1, 1]) {
    for (const along of [-1, 1]) {
      const foot = across.clone().multiplyScalar(side * Math.max(width * .87, span * .76))
        .addScaledVector(direction, along * span * .63);
      foot.y = -.75;
      const head = foot.clone().addScaledVector(across, side * span * .09);
      head.y = deckY;
      beam(bridge, foot, head, Math.max(1, span * .084), 'shade', 'Raking pier');
    }
    const bank = direction.clone().multiplyScalar(-end * .08).addScaledVector(across, side * (width * .72 + span * .64));
    const profile = (ratio, height) => outline(20, span * ratio * .65, span * ratio * 1.32, height, {
      twist: -bearing + side * .10, ox: bank.x, oz: bank.z, wave: .18,
    });
    const verge = loft(terrain, [profile(1, -.75), profile(.75, Math.min(clearance * .32, 1.8))], 'ground', 'Approach landform', true);
    verge.castShadow = false;
  }
  return deckY + .325;
}

function groundConnection(root, p, style, typology) {
  const site = group(root, 'Ground connection');
  const terrain = group(site, 'Terrain');
  const circulation = group(site, 'Arrival and circulation');
  const structure = group(site, 'Support');
  const { width: w, depth: d, ground } = p;
  const strength = ground / 100;
  const tower = typology === 'tower';
  const apron = tower ? 1.65 : 1.18;
  const rx = w * apron * .52;
  const rz = d * apron * .55;
  const platform = Math.min(w, d) * (style === 'lift' ? .03 + strength * .15 : .012 + strength * .042);
  const outer = (scale, y) => outline(56, rx * scale, rz * scale, y, { wave: .13, fluidity: .8, twist: -.14 });
  const siteWidth = w * (tower ? 2.12 : 1.35);
  const siteDepth = d * (tower ? 2.18 : 1.40);
  box(terrain, 0, -1.75, 0, siteWidth, 2, siteDepth, 'ground', 'Site datum').castShadow = false;
  box(terrain, 0, -2.85, 0, siteWidth * .99, .75, siteDepth * .99, 'earth', 'Site section').castShadow = false;
  if (style === 'through') return throughPassage(terrain, circulation, structure, p, siteWidth, siteDepth);
  if (style === 'cut') {
    loft(terrain, [outer(1.04, -.7), outer(1, platform), outer(.91, platform), outer(.78, .15)], 'earth', 'Carved court retaining wall');
    loft(circulation, [outer(.76, -.68), outer(.76, .18)], 'path', 'Sunken plaza', true);
    return .2;
  }
  if (style === 'lift') {
    loft(circulation, [outer(1, -.72), outer(.94, .3)], 'path', 'Open plaza', true);
    const supports = tower ? 4 : 8;
    for (let i = 0; i < supports; i += 1) {
      const angle = tau * (i + .125) / supports;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      beam(structure, new T.Vector3(x * w * .40, 0, z * d * .35), new T.Vector3(x * w * .31, platform, z * d * .29),
        Math.max(1.3, w * .024), 'shade', 'Raking support');
    }
    loft(circulation, [outer(.70, platform - .5), outer(.74, platform)], 'clay', 'Lifted transfer deck', true);
    return platform;
  }
  const steps = typology === 'casino' ? 4 : 1;
  for (let index = 0; index < steps; index += 1) {
    const fraction = index / steps;
    const next = (index + 1) / steps;
    const scale = 1 - fraction * .23;
    const upper = steps === 1 ? .73 : scale - .038;
    const smooth = outline(56, rx * upper, rz * upper, platform * next, {
      wave: .16, ox: -w * .038 * next, oz: d * .024 * next, fluidity: .78, lift: steps === 1 ? platform * .4 : 0,
    });
    loft(circulation, [outer(scale, platform * fraction - .45), smooth], index % 2 ? 'clay' : 'path', 'Approach terrace', true);
  }
  return platform * .85;
}

function stadium(root, p, base) {
  const bowl = group(root, 'Arena bowl');
  const seating = group(bowl, 'Seating terraces');
  const field = group(bowl, 'Event floor');
  const envelope = group(root, 'Envelope');
  const roof = group(envelope, 'Canopy');
  const ribs = group(envelope, 'Structural ribs');
  const glazing = group(envelope, 'Concourse glazing');
  const fluidity = p.fluidity / 100;
  const sweep = p.gesture / 100;
  const count = fluidity < .33 ? 16 : fluidity < .62 ? 32 : 64;
  const h = Math.max(9, p.height - base);
  const ring = (scale, y, extra = {}) => outline(count, p.width * .5 * scale, p.depth * .5 * scale, base + h * y, {
    fluidity, wave: sweep * .10, ...extra,
  });
  loft(field, [ring(.34, .012), ring(.34, .025)], 'green', 'Infield', true);
  loft(field, [ring(.46, .023), ring(.46, .045), ring(.35, .045), ring(.35, .023), ring(.46, .023)], 'shade', 'Track');
  for (let i = 0; i < 9; i += 1) {
    const scale = .47 + i * .037;
    const y = .05 + i * .049;
    loft(seating, [ring(scale, y), ring(scale + .035, y), ring(scale + .035, y + .039)], i % 2 ? 'clay' : 'shade', 'Seating tier');
  }
  loft(glazing, [ring(.81, .02), ring(.89, .17), ring(.96, .57)], 'glass', 'Concourse facade');
  loft(glazing, [ring(.80, .075), ring(.89, .15), ring(.90, .21)], 'clay', 'Podium belt');
  const wave = sweep * h * .19;
  const opening = .43 + sweep * .18;
  const lowerEdge = ring(.982, .59, { lift: wave * .62 });
  const topEdge = ring(1, .72, { lift: wave * .8 });
  const crest = ring(.82, .94 - sweep * .08, { lift: wave });
  const innerEdge = ring(opening, .86 - sweep * .14, { lift: wave * 1.15, ox: p.width * sweep * .045, oz: -p.depth * sweep * .035 });
  const soffit = innerEdge.map((point) => point.clone().add(new T.Vector3(0, -h * .053, 0)));
  loft(roof, [lowerEdge, topEdge, crest, innerEdge, soffit, lowerEdge], 'edge', 'Swept canopy shell');
  const step = count > 40 ? 2 : 1;
  const facadeBase = ring(.83, .11);
  for (let i = 0; i < count; i += step) {
    const width = p.width * .0055;
    beam(ribs, crest[i], topEdge[i], width, 'shade', 'Roof seam');
    beam(ribs, crest[i], innerEdge[i], width * .84, 'shade', 'Roof seam');
    beam(ribs, facadeBase[(i + step) % count], lowerEdge[i], width * 1.65, 'edge', 'Facade rib');
  }
}

function casino(root, p, base) {
  const podium = group(root, 'Casino');
  const terraces = group(podium, 'Terrace ribbons');
  const facade = group(podium, 'Glazed envelope');
  const roof = group(root, 'Roof');
  const fins = group(facade, 'Facade fins');
  const fluidity = p.fluidity / 100;
  const offset = p.gesture / 100;
  const count = fluidity < .34 ? 12 : fluidity < .62 ? 32 : 56;
  const h = Math.max(6, p.height - base);
  const profile = (tier, scale, y, lift) => outline(count, p.width * .5 * scale, p.depth * .5 * scale,
    base + h * y, {
      ox: p.width * tier * offset * .075, oz: -p.depth * tier * offset * .072,
      fluidity, wave: .18 + offset * .13, twist: tier * offset * -.22, lift: h * lift,
    });
  for (let tier = 0; tier < 4; tier += 1) {
    const scale = 1 - tier * .145;
    const y = tier * .235;
    const lower = profile(tier, scale * .89, y + .035, .04);
    const upper = profile(tier, scale * .91, y + .185, .045);
    const edge = profile(tier, scale, y + .225, .073 * offset);
    loft(facade, [lower, upper], 'glass', 'Glazing ribbon');
    loft(terraces, [profile(tier, scale, y, .04), lower], 'clay', 'Terrace parapet');
    loft(terraces, [upper, edge], tier % 2 ? 'clay' : 'edge', 'Folded terrace fascia', true);
    const step = count > 30 ? 2 : 1;
    for (let i = 0; i < count; i += step) {
      beam(fins, lower[i], upper[(i + 1) % count], p.width * .005, 'shade', 'Splayed fin');
    }
  }
  const rim = profile(3, .56, .935, .064 * offset);
  loft(roof, [rim, profile(3, .41, .95, .068 * offset), profile(3, .24, .97, .04)], 'edge', 'Crown');
  loft(roof, [profile(3, .35, .943, .04), profile(3, .30, .98, .037)], 'shade', 'Roof lantern', true);
}

function tower(root, p, base) {
  const shaft = group(root, 'Tower');
  const slabs = group(shaft, 'Floor plates');
  const skin = group(shaft, 'Glazed envelope');
  const fins = group(shaft, 'Rising fins');
  const crown = group(root, 'Crown');
  const fluidity = p.fluidity / 100;
  const twist = p.gesture * Math.PI / 180;
  const count = fluidity < .33 ? 12 : fluidity < .6 ? 24 : 40;
  const floorCount = Math.max(13, Math.round((p.height - base) / 3.7));
  const h = p.height - base;
  const profile = (t, scale, height = 0) => {
    const ra = (1 - .24 * t) * (1 - .17 * Math.sin(Math.PI * t) + .10 * Math.sin(2 * Math.PI * t + .4));
    return outline(count, p.width * .5 * ra * scale, p.depth * .5 * (ra + .06 * Math.sin(t * tau)) * scale,
      base + t * h + height, {
        twist: t * twist, fluidity, wave: .14,
        ox: p.width * Math.sin(t * Math.PI * 1.25) * .21,
        oz: p.depth * (t * .28 - .12 * Math.sin(t * Math.PI)),
        lift: 1.1 * fluidity * Math.sin(t * Math.PI),
      });
  };
  const glazing = [];
  for (let f = 0; f <= floorCount; f += 1) {
    const t = f / floorCount;
    glazing.push(profile(t, .89));
    if (f < floorCount) loft(slabs, [profile(t, 1), profile(t, .99, .48)], 'edge', 'Balcony slab', true);
  }
  loft(skin, glazing, 'glass', 'Continuous glazing');
  for (let j = 0; j < count; j += 2) {
    for (let f = 0; f < floorCount; f += 3) {
      const end = Math.min(f + 3, floorCount);
      beam(fins, glazing[f][j], glazing[end][j], p.width * .017, 'shade', 'Helical mullion');
    }
  }
  const final = 1 - Math.min(2, floorCount) / floorCount;
  loft(crown, [profile(final, .83), profile(1, .99), profile(1, .74, Math.min(h * .025, 2.6))], 'clay', 'Folded roof', true);
}

export function measure(object) {
  return new T.Box3().setFromObject(object).getSize(new T.Vector3());
}

export function buildModel(iteration, imported) {
  const root = new T.Group();
  root.name = 'Building';
  const p = iteration.params;
  if (iteration.preset === 'imported') {
    if (!imported) return null;
    const mass = group(root, 'Imported form');
    const geometry = imported.clone(true);
    geometry.scale.set(p.width / 100, p.height / 100, p.depth / 100);
    mass.add(geometry);
    mass.rotation.y = p.gesture * Math.PI / 180;
    const size = measure(mass);
    const base = groundConnection(root, { width: Math.max(2, size.x), depth: Math.max(2, size.z), ground: p.ground, approach: p.approach, passageWidth: p.passageWidth }, iteration.grounding, 'imported');
    const min = new T.Box3().setFromObject(mass).min.y;
    mass.position.y = base - min;
    root.userData.size = size;
    return root;
  }
  const base = groundConnection(root, p, iteration.grounding, iteration.preset);
  const form = group(root, 'Form');
  const build = { arena: stadium, casino, tower }[iteration.preset];
  build(form, p, base);
  root.userData.size = measure(form);
  return root;
}

export function disposeModel(model) {
  if (!model) return;
  model.traverse((object) => {
    if (object.isMesh && !object.userData.sharedGeometry) object.geometry.dispose();
  });
}

export async function parseModel(file, extension) {
  const importedMaterial = material.clay;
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
    object = new T.OBJLoader().parse(await file.text());
  } else {
    object = new T.Mesh(new T.STLLoader().parse(await file.arrayBuffer()), importedMaterial);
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
    if (triangles > 250000) throw new Error('Use a model with 250,000 triangles or fewer.');
    const geometry = part.geometry.clone().applyMatrix4(part.matrixWorld);
    if (extension === 'stl') geometry.rotateX(-Math.PI / 2);
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    if (geometry.getAttribute('position').array.some((value) => !Number.isFinite(value))) throw new Error('The model contains invalid coordinates.');
    const shape = mesh(model, geometry, 'clay', part.name || `Mesh ${++component}`);
    shape.userData.sharedGeometry = true;
  });
  if (triangles === 0) throw new Error('The file has no mesh surfaces.');
  const bounds = new T.Box3().setFromObject(model);
  const center = bounds.getCenter(new T.Vector3());
  model.position.set(-center.x, -bounds.min.y, -center.z);
  // Wrap the centered source so the iteration can apply a separate scale around its origin.
  const centered = new T.Group();
  centered.name = 'Mesh components';
  centered.add(model);
  return centered;
}
