import { ExtrudeGeometry, Mesh, MeshBasicMaterial, Path, Shape } from '../vendor/three.js';
import { floorDefaults } from '../floor-study.js';
import { box, clamp, group, point } from './geometry.js';
import { contains, gridPoint, insetPlate, makeFloorSource, metres, platePolygons, ringArea, sectionFloors } from './floor-sections.js';

const cache = new WeakMap();
const plateMaterial = new MeshBasicMaterial({ color: '#d6c4a7' });
const focusMaterial = new MeshBasicMaterial({ color: '#ebd8aa' });
const coreMaterial = new MeshBasicMaterial({ color: '#915e67' });
const sourceMaterial = new MeshBasicMaterial({ color: '#89877c', opacity: .14, transparent: true, depthWrite: false });
const random = (seed) => (Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;

function bounds(path) {
  return path.reduce(([left, top, right, bottom], { X, Y }) => [
    Math.min(left, X / 1000), Math.min(top, Y / 1000), Math.max(right, X / 1000), Math.max(bottom, Y / 1000),
  ], [Infinity, Infinity, -Infinity, -Infinity]);
}

const rectangle = (x, z, w, d) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2],
  [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]].map(([x, z]) => gridPoint(x, z));

function footprintFits(polygon, x, z, w, d) {
  const rect = rectangle(x, z, w, d);
  const probes = [...rect, gridPoint(x, z), ...rect.map((q, i) => {
    const end = rect[(i + 1) % rect.length];
    return { X: Math.round((q.X + end.X) / 2), Y: Math.round((q.Y + end.Y) / 2) };
  })];
  if (!probes.every((q) => contains(polygon.outer, q) && !polygon.holes.some((hole) => contains(hole, q)))) return false;
  const [a, b, c, e] = bounds(rect);
  return ![polygon.outer, ...polygon.holes].some((ring) => ring.some(({ X, Y }) =>
    X / 1000 > a && X / 1000 < c && Y / 1000 > b && Y / 1000 < e));
}

const overlap = (a, b, margin = 0) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + margin
  && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + margin;

function cutPlates(polygons, settings, level) {
  const { layout, variant, setback } = settings;
  const phase = (variant + level) % 4, bias = random(variant * 411) - .5;
  return polygons.flatMap((polygon) => {
    const inset = setback + (layout === 'terraces' ? .60 + phase * .27 : 0);
    const insetShapes = platePolygons(insetPlate(polygon, inset));
    if (layout !== 'atrium' && layout !== 'courts') return insetShapes;
    return insetShapes.flatMap((shape) => {
      const [a, b, c, d] = bounds(shape.outer);
      const w = c - a, h = d - b;
      if (Math.min(w, h) < 10) return [shape];
      const x = (a + c) / 2 + w * bias * .26, z = (b + d) / 2;
      const courtyard = layout === 'atrium'
        ? Array.from({ length: 20 }, (_, i) => {
          const angle = i * Math.PI / 10;
          return gridPoint(x + w * (.14 + bias * .055) * Math.cos(angle), z + h * .18 * Math.sin(angle));
        })
        : rectangle(x, phase % 2 ? b : d, w * (.32 + bias * .15), h * .60);
      if (layout === 'atrium' && !courtyard.every((q) => contains(shape.outer, q) && !shape.holes.some((hole) => contains(hole, q)))) return [shape];
      return platePolygons([shape.outer, ...shape.holes], [courtyard]);
    });
  });
}

function locateCores(polygons, settings, previous) {
  if (settings.cores === 'none') return [];
  return polygons.flatMap((polygon, i) => {
    const [a, b, c, d] = bounds(polygon.outer);
    const span = Math.min(c - a, d - b);
    if (span < 5.5 || ringArea(polygon.outer) < 30) return [];
    const w = clamp(span * .25, 2.7, 4.8), depth = clamp(span * .32, 3.6, 6.4);
    const count = settings.cores === 'paired' && ringArea(polygon.outer) > 130 ? 2 : 1;
    const dir = settings.variant % 4;
    const preferred = settings.cores === 'edge' ? [[.21,.5],[.79,.5],[.5,.21],[.5,.79]][dir]
      : settings.cores === 'central' ? [.5, .5] : [.36 + .24 * random(settings.variant * 911), .43];
    const cores = [];
    for (let k = 0; k < count; k += 1) {
      const target = count === 2 ? (c - a >= d - b ? [.25 + .5 * k, .5] : [.5, .25 + .5 * k]) : preferred;
      const old = previous.filter((core) => contains(polygon.outer, gridPoint(core.x, core.z)));
      const candidates = [...old, ...Array.from({ length: 81 }, (_, j) => ({
        x: a + (c - a) * (j % 9 + 1) / 10, z: b + (d - b) * (Math.floor(j / 9) + 1) / 10, w, d: depth,
      })).sort((p, q) => Math.hypot((p.x - a) / (c - a) - target[0], (p.z - b) / (d - b) - target[1])
        - Math.hypot((q.x - a) / (c - a) - target[0], (q.z - b) / (d - b) - target[1]))];
      const core = candidates.find((core) => !cores.some((other) => overlap(core, other, 2))
        && footprintFits(polygon, core.x, core.z, core.w + .65, core.d + .65));
      if (core) cores.push({ ...core, wing: i });
    }
    return cores;
  });
}

const programs = {
  lobby: ['Arrival and shared services', [['Reception desk', 2.8, 1.15, 'path'], ['Lounge seating', 2.4, 1.8, 'green'], ['Bike storage', 2.8, 1.5, 'shade']]],
  residential: ['Residential units', [['Dwelling suite', 5.6, 4.8, 'path'], ['Studio bay', 2.75, 3.5, 'path'], ['Shared lounge', 2.4, 2.1, 'green'], ['Laundry and storage', 2.4, 2.2, 'shade']]],
  gaming: ['Gaming floor', [['Gaming tables', 2.5, 1.9, 'green'], ['Slot bank', 3.2, 1.35, 'shade'], ['Cage and services', 3.5, 1.6, 'path']]],
  hospitality: ['Dining and hospitality', [['Dining tables', 3.3, 2.6, 'path'], ['Bar counter', 4.5, 1.4, 'shade'], ['Lounge seating', 3.3, 2.6, 'green']]],
  concourse: ['Arena concourse', [['Concession counter', 4.4, 2.1, 'path'], ['Queue bay', 3.2, 3.5, 'shade'], ['Merchandise kiosk', 2.8, 2.6, 'green']]],
  event: ['Event floor and spectator services', [['Event support', 4.5, 3.2, 'shade'], ['Ticket and entry booth', 3.2, 1.9, 'path'], ['Meeting point', 3.4, 2.7, 'green']]],
  gallery: ['Exhibition and civic rooms', [['Exhibition pod', 4.0, 3.4, 'green'], ['Workshop room', 4.8, 3.5, 'path'], ['Display bench', 3.2, 1.3, 'shade']]],
  amenity: ['Shared amenities', [['Community room', 4.8, 3.6, 'path'], ['Fitness room', 4.6, 3.7, 'shade'], ['Terrace lounge', 3.1, 2.7, 'green']]],
};

function programmeType(source, preset) {
  const labels = source.source.flatMap(({ labels }) => labels).join(' ').replace(/_/g, ' ');
  if (preset === 'casino' || /\b(casino|gaming|slots)\b/i.test(labels)) return 'casino';
  if (preset === 'arena' || /\b(arena|stadium|concourse|bowl)\b/i.test(labels)) return 'arena';
  if (/\b(residential|apartments?|housing)\b/i.test(labels)) return 'residential';
  if (/\b(culture|cultural|museum|library)\b/i.test(labels)) return 'culture';
  return 'mixed';
}

function populate(level, type, total, settings) {
  const { index, plates, cores, transfer } = level;
  if (transfer) return { name: 'Shared transfer and circulation', objects: [] };
  const top = index >= total - 1 && index > 1;
  const use = type === 'arena' ? (index ? 'concourse' : 'event')
    : type === 'casino' ? (index && top ? 'hospitality' : 'gaming')
    : !index ? 'lobby' : type === 'culture' ? 'gallery' : top ? 'amenity'
      : type === 'mixed' && index === 1 ? 'hospitality' : 'residential';
  const [name, choices] = programs[use];
  const objects = [];
  for (const [wing, polygon] of plates.entries()) {
    const [a, b, c, d] = bounds(polygon.outer);
    const cols = Math.min(18, Math.floor((c - a) / 2.35));
    const rows = Math.min(18, Math.floor((d - b) / 2.35));
    const limit = Math.min(23, Math.ceil(ringArea(polygon.outer) / (29 + (100 - settings.density) * .61)));
    const slots = [];
    for (let i = 0; i < cols; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const x = a + (c - a) * (i + .5) / cols, z = b + (d - b) * (j + .5) / rows;
        const central = Math.abs((x - a) / (c - a) - .5) < .11 || Math.abs((z - b) / (d - b) - .5) < .11;
        const radial = Math.hypot((x - a) / (c - a) - .5, (z - b) / (d - b) - .5);
        if ((central && Math.min(c - a, d - b) > 16) || (use === 'event' && radial < .32)) continue;
        const seed = random((i * 179 + j * 421 + settings.variant * 819 + index * 37) * 97);
        const edge = Math.min(x - a, c - x, z - b, d - z);
        slots.push({ x, z, seed, order: use === 'residential' ? edge + seed * .85 : seed });
      }
    }
    const before = objects.length;
    for (const { x, z, seed } of slots.sort((a, b) => a.order - b.order)) {
      if (objects.length - before >= limit || settings.density === 0) break;
      const start = Math.floor(seed * choices.length);
      for (let i = 0; i < choices.length; i += 1) {
        const [label, w, depth, finish] = choices[(start + i) % choices.length];
        const unit = { name: label, x, z, w, d: depth, finish, wing };
        if (!footprintFits(polygon, x, z, w + .70, depth + .70)
          || cores.some((core) => overlap(core, unit, 1.25)) || objects.some((other) => overlap(other, unit, 1.1))) continue;
        objects.push(unit);
        break;
      }
    }
  }
  return { name, objects };
}

function plateMesh(host, polygon, y, focused) {
  const [start, ...ring] = polygon.outer.map(metres);
  const shape = new Shape();
  shape.moveTo(start[0], -start[1]);
  for (const [x, z] of ring) shape.lineTo(x, -z);
  shape.closePath();
  for (const outline of polygon.holes) {
    const [a, ...rest] = outline.map(metres);
    const path = new Path();
    path.moveTo(a[0], -a[1]);
    for (const [x, z] of rest) path.lineTo(x, -z);
    path.closePath();
    shape.holes.push(path);
  }
  const geometry = new ExtrudeGeometry(shape, { depth: .21, bevelEnabled: false });
  const plate = new Mesh(geometry, focused ? focusMaterial : plateMaterial);
  plate.name = 'Study floor plate';
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = y - .21;
  host.add(plate);
}

function programmeMass(host, object, y) {
  const { name, x, z, w, d, finish } = object;
  const full = /suite|studio bay|room|storage|services/i.test(name);
  const height = full ? 2.15 : /counter|desk|cage/.test(name) ? 1.12 : .78;
  box(host, point(x, y + height / 2, z), w, height, d, finish, name);
  if (name === 'Slot bank') {
    for (const station of [-.34, -.12, .12, .34]) {
      box(host, point(x + station * w, y + 1.05, z - d * .21), .46, .67, .38, 'dark', 'Slot cabinet');
    }
  }
  if (name === 'Gaming tables' || name === 'Dining tables') {
    for (const direction of [-1, 1]) {
      box(host, point(x + direction * w * .34, y + .48, z - d * .25), .42, .96, .42, 'edge', name + ' seating');
    }
  }
}

export function showFloorStudy(model, iteration, mode, exportOnly = false) {
  const base = model.getObjectByName('Form');
  if (!base) return;
  const settings = { ...floorDefaults(), ...iteration.floorStudy };
  const prior = model.getObjectByName('Floor plate study');
  if (prior) {
    prior.traverse((part) => { if (part.isMesh) part.geometry.dispose(); });
    prior.removeFromParent();
  }
  const data = cache.get(model) ?? { source: makeFloorSource(base, model.userData.floorSource) };
  cache.set(model, data);
  const cadence = settings.height + '/' + settings.datum;
  if (data.cadence !== cadence) {
    data.sections = sectionFloors(data.source, settings);
    data.cadence = cadence;
  }
  const { height, levels, open, limited } = data.sections;
  const programme = settings.programme === 'auto' ? programmeType(data.source, iteration.preset) : settings.programme;
  let previous = [];
  const plans = levels.map((section) => {
    // Keep links intact through generated inset or courtyard options.
    const plates = section.transfer ? section.polygons : cutPlates(section.polygons, settings, section.index);
    const area = plates.reduce((sum, { outer, holes }) => sum + ringArea(outer) - holes.reduce((a, hole) => a + ringArea(hole), 0), 0);
    const cores = locateCores(plates, mode === 'programme' && programme === 'arena' && settings.cores === 'auto'
      ? { ...settings, cores: 'edge' } : settings, previous);
    if (cores.length) previous = cores;
    const plan = { ...section, plates, area, cores };
    if (mode === 'programme') plan.programme = populate(plan, programme, levels.length, settings);
    return plan;
  }).filter(({ plates }) => plates.length);
  const focus = plans.find(({ index }) => index >= settings.level) ?? plans.at(-1);
  const study = group(model, 'Floor plate study');
  for (const [i, plan] of plans.entries()) {
    const selected = plan === focus;
    if (!exportOnly && settings.display === 'level' && !selected) continue;
    const host = group(study, `Level ${plan.index + 1}${plan.transfer ? ' · possible transfer' : ''}`);
    for (const polygon of plan.plates) plateMesh(host, polygon, plan.y, selected);
    const next = plans[i + 1];
    for (const { x, z, w, d } of plan.cores) {
      const aligned = next?.cores.some((other) => Math.hypot(other.x - x, other.z - z) < .1);
      const rise = aligned && (exportOnly || settings.display === 'stack') ? Math.min(height - .23, next.y - plan.y) : .85;
      const core = box(host, point(x, plan.y + rise / 2, z), w, rise, d, 'patina', 'Possible stair and lift core');
      core.material = coreMaterial;
    }
    for (const object of plan.programme?.objects ?? []) programmeMass(host, object, plan.y);
  }
  if (exportOnly) {
    for (const child of model.children) if (child !== study) child.userData.previewContext = true;
  } else {
    for (const child of model.children) child.visible = child === study || child === base;
    base.visible = !plans.length || settings.shell !== 'hidden';
    base.traverse((part) => {
      if (!part.isMesh) return;
      part.castShadow = false;
      part.material = sourceMaterial;
    });
  }
  const largest = Math.max(0, ...plans.filter(({ transfer }) => !transfer).map(({ plates }) => plates.length));
  model.userData.floorReport = {
    plans, focus, height, open, limited, largest, programme,
    origin: data.source.bounds.isEmpty() ? 0 : data.source.bounds.min.y,
    method: settings.height ? 'Manual storey height' : data.source.pitch ? data.source.kind : 'Assumed storey height',
    source: data.source.source.filter(({ labels, role }) => labels.length && role !== 'unclassified'),
  };
}
