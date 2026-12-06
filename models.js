import * as T from './vendor/three.js';
import { fitParcel, surveyFor, surveyedGrade } from './parcel-layout.js';
import { fitDeck, polygonCenter, solveTowerSpans } from './tower-layout.js';
import { clearMaterialStudy } from './materials.js';
import { detailedRoute, overheadClearance, routeMeasurements, supportStations } from './build-study.js';
import { climateAt, climateDefaults } from './climate.js';
import { researchDefaults } from './research.js';
import { canopyMeshes, courtyardPrograms, frameBetween, linkCenters, networkPort, routeCenters, routeDefaults, rowSides, sites, tiers, towerLinkDefaults, towerPrograms } from './connections.js';

export const presets = {
  arena: {
    name: 'Stadium / Arena', caption: 'Threshold / Carve', icon: 'arena', ground: 'cut',
    note: 'Carved entries open the concourse between the approach and the bowl.',
    defaults: { width: 132, depth: 106, height: 28, gesture: 54, aperture: 56, rows: 14, rowPitch: 82, fluidity: 77, ground: 30 },
  },
  casino: {
    name: 'Cultural Centre / Casino', caption: 'Encounter / Extend', icon: 'casino', ground: 'through',
    note: 'An upper promenade and a lower link join the two venues above a public walk.',
    defaults: { width: 124, depth: 68, height: 37, gesture: 72, civicPitch: 42, fluidity: 58, ground: 44 },
  },
  tower: {
    name: 'Mixed-Use High-Rise', caption: 'Adaptation / Flow', icon: 'tower', ground: 'landform',
    note: 'Twin towers rise from a layered podium. Elevated paths reach its public terraces.',
    defaults: { width: 82, depth: 60, height: 122, gesture: 62, fluidity: 88, ground: 58, towerPitch: 38, podiumLevels: 3 },
  },
};

export const customForm = {
  name: 'Custom massing', caption: 'Other', icon: 'cube', ground: 'landform',
  defaults: { width: 68, depth: 50, height: 32, gesture: 40, fluidity: 75, ground: 28 },
};
export const formDetails = (type) => type === 'custom' ? customForm : presets[type];
export const importedDefaults = { width: 100, depth: 100, height: 100, gesture: 0, ground: 24 };
export const parameterSpecs = {
  arena: [
    ['width', 'Overall width', 70, 210, 'm'], ['depth', 'Bowl depth', 55, 160, 'm'],
    ['height', 'Canopy height', 14, 64, 'm'], ['gesture', 'Roof sweep', 0, 100, '%'],
    ['aperture', 'Entry porosity', 0, 100, '%'],
    ['rows', 'Requested seating rows', 6, 27, ''],
    ['rowPitch', 'Seating row depth', 68, 110, 'cm'],
  ],
  casino: [
    ['width', 'Overall width', 55, 180, 'm'], ['depth', 'Podium depth', 40, 125, 'm'],
    ['height', 'Overall height', 16, 78, 'm'], ['gesture', 'Bridge extension', 0, 100, '%'],
    ['civicPitch', 'Venue floor-to-floor', 36, 55, 'dm'],
  ],
  tower: [
    ['width', 'Overall width', 36, 132, 'm'], ['depth', 'Podium depth', 24, 88, 'm'],
    ['height', 'Overall height', 55, 240, 'm'], ['gesture', 'Podium-to-tower flow', 0, 100, '%'],
    ['towerPitch', 'Floor-to-floor', 31, 48, 'dm'], ['podiumLevels', 'Public podium levels', 2, 4, ''],
  ],
  custom: [
    ['width', 'Overall width', 18, 160, 'm'], ['depth', 'Overall depth', 14, 105, 'm'],
    ['height', 'Overall height', 8, 155, 'm'], ['gesture', 'Taper and twist', 0, 100, '%'],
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
  custom: { landform: 'Landscape apron', cut: 'Recessed court', lift: 'Raised platform', through: 'Through passage' },
  imported: { landform: 'Landscape apron', cut: 'Recessed court', lift: 'Raised platform', through: 'Through passage' },
};

const palette = {
  clay: '#e8dacc', edge: '#f9ebdc', shade: '#bca793', glass: '#78665c',
  ground: '#c0b099', earth: '#92826d', path: '#d9c8af', green: '#9eaa8d', dark: '#574d46',
  sail: '#e0b4a3', membrane: '#d7a0a0', water: '#519fa8', ice: '#b6d9de', patina: '#986951', contextGround: '#dfdace', contextPath: '#c9c2b5', contextBlock: '#d4d0c6', contextPark: '#c2c8b6', river: '#a7bcc0', contextHigh: '#a7b3bf', contextModerate: '#a5bdba', contextLow: '#b8c7b5',
  ...Object.fromEntries(Object.entries(tiers).map(([tier, data]) => [tier, data.color])),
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
  result.userData.finish = finish;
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
  const registration = surveyFor(typology);
  const cell = registration?.polygon.map(([x, z]) => new T.Vector3(x, 0, z).applyAxisAngle(new T.Vector3(0, 1, 0), registration.angle));
  const outer = (scale, y) => cell
    ? cell.map((q) => q.clone().multiplyScalar(Math.min(.974, scale * .94)).setY(y))
    : outline(56, rx * scale, rz * scale, y, { wave: .13, fluidity: .8, twist: -.14 });
  const siteWidth = w * (tower ? 2.12 : 1.35);
  const siteDepth = d * (tower ? 2.18 : 1.40);
  if (registration) {
    const axis = new T.Vector3(0, 1, 0);
    const points = registration.polygon.map(([x, z]) => new T.Vector3(x * .979, 0, z * .979).applyAxisAngle(axis, registration.angle));
    const levels = [[-2.7, -.74, 'ground', 'Site datum'], [-3.1, -2.7, 'earth', 'Site section']];
    for (const [bottom, top, finish, name] of levels) {
      const slab = loft(terrain, [points.map((q) => q.clone().setY(bottom)), points.map((q) => q.clone().setY(top))], finish, name, true);
      slab.userData.parcelSlab = { points: points.map(({ x, z }) => [x, z]), bottom, top };
      slab.castShadow = false;
    }
  } else {
    box(terrain, 0, -1.75, 0, siteWidth, 2, siteDepth, 'ground', 'Site datum').castShadow = false;
    box(terrain, 0, -2.85, 0, siteWidth * .99, .75, siteDepth * .99, 'earth', 'Site section').castShadow = false;
  }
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
    const smooth = cell ? outer(upper, platform * next) : outline(56, rx * upper, rz * upper, platform * next, {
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
  const portals = group(envelope, 'Entrance thresholds');
  const openness = (p.aperture ?? presets.arena.defaults.aperture) / 100;
  const airport = surveyFor('arena');
  const directions = Object.values(airport.tiers).map(({ port }) => Math.atan2(port[2] / p.depth, port[0] / p.width));
  const distance = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const gap = .10 + openness * .37;
  const isOpening = (index) => directions.some((angle) => distance((index + .5) * tau / count, angle) < gap);
  const pitch = (p.rowPitch ?? 82) / 100;
  const aisle = 1.6;
  const seatWidth = .53;
  const radius = Math.min(p.width, p.depth) / 2;
  const startScale = .46 + aisle / radius;
  const available = Math.max(1, Math.floor((radius * (.87 - startScale) - aisle) / pitch));
  const rowRise = .35 + sweep * .13;
  const canopyLimit = Math.max(1, Math.floor((h * .58 - 2.8) / rowRise));
  const rows = Math.min(p.rows ?? 14, available, canopyLimit);
  loft(field, [ring(.36, .012), ring(.36, .025)], 'green', 'Infield', true);
  loft(field, [ring(.46, .023), ring(.46, .038), ring(.37, .038), ring(.37, .023), ring(.46, .023)], 'shade', 'Competition track');
  let seatPlaces = 0;
  for (let i = 0; i < rows; i += 1) {
    const inner = startScale + i * pitch / radius;
    const outer = inner + pitch / radius;
    const y = .054 + i * rowRise / h;
    const front = ring(inner, y);
    const rear = ring(outer, y + rowRise / h * .7);
    const walk = ring(outer, y + rowRise / h);
    const benches = group(seating, `Seating row ${i + 1}`);
    for (let segment = 0; segment < count; segment += 1) {
      if (isOpening(segment)) continue;
      const next = (segment + 1) % count;
      seatPlaces += Math.hypot(front[next].x - front[segment].x, front[next].z - front[segment].z);
      loft(benches, [[front[segment], rear[segment], walk[segment]], [front[next], rear[next], walk[next]]],
        i % 2 ? 'clay' : 'shade', 'Seating bank');
    }
  }
  root.userData.arenaFit = { rows, requested: p.rows ?? 14, seatWidth, seats: Math.floor(seatPlaces / seatWidth), pitch };
  const innerFacade = ring(.81, .02);
  const midFacade = ring(.89, .17);
  const outerFacade = ring(.96, .57);
  for (let index = 0; index < count; index += 1) {
    if (isOpening(index)) continue;
    const next = (index + 1) % count;
    const profile = (indices) => indices.flatMap((i) => [innerFacade[i], midFacade[i], outerFacade[i]]);
    const profilePoints = profile([index, next]);
    const facade = new T.BufferGeometry();
    facade.setAttribute('position', new T.Float32BufferAttribute(profilePoints.flatMap((point) => point.toArray()), 3));
    facade.setIndex([0, 1, 3, 3, 1, 4, 1, 2, 4, 4, 2, 5]);
    facade.computeVertexNormals();
    mesh(glazing, facade, 'glass', 'Concourse bay');
  }
  const concourse = group(bowl, 'Continuous public concourse');
  loft(concourse, [ring(.94, .002), ring(.94, .013), ring(.821, .013), ring(.821, .002), ring(.94, .002)], 'path', 'Concourse floor');
  const landings = [];
  for (const angle of directions) {
    const axis = new T.Vector3(Math.cos(angle) * p.width * .45, 0, Math.sin(angle) * p.depth * .45);
    const inside = axis.clone().multiplyScalar(.96);
    const outside = axis.clone().multiplyScalar(1.28);
    inside.y = base + h * .013;
    outside.y = -.52;
    landings.push(outside.clone().setY(-.22));
    const center = inside.clone().lerp(outside, .5);
    const ramp = box(portals, center.x, center.y, center.z, Math.min(p.width, p.depth) * (.08 + openness * .08),
      .65, inside.distanceTo(outside), 'path', 'Carved entry approach');
    ramp.lookAt(outside);
    const aisleEnd = axis.clone().multiplyScalar(.76).setY(base + h * .06);
    ribbonLink(concourse, inside, aisleEnd, 2.2 + openness * 2.4, 0, 'Bowl access');
    const side = new T.Vector3(axis.z, 0, -axis.x).normalize();
    const span = Math.min(p.width, p.depth) * (.045 + openness * .062);
    const high = axis.clone().multiplyScalar(1.03).setY(base + h * .5);
    const arch = [outside.clone().addScaledVector(side, -span), high,
      outside.clone().addScaledVector(side, span)];
    beam(portals, arch[0], arch[1], p.width * .009, 'clay', 'Splayed entrance frame');
    beam(portals, arch[1], arch[2], p.width * .009, 'clay', 'Splayed entrance frame');
  }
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
    if (!isOpening(i)) beam(ribs, facadeBase[(i + step) % count], lowerEdge[i], width * 1.65, 'edge', 'Facade rib');
  }
  return { high: landings[0], moderate: landings[1], low: landings[2] };
}

function casino(root, p, base) {
  const envelope = group(root, 'Cultural centre and casino');
  const links = group(root, 'Encounter bridges');
  const fluidity = p.fluidity / 100;
  const reach = p.gesture / 100;
  const count = fluidity < .34 ? 16 : fluidity < .62 ? 28 : 48;
  const pitch = (p.civicPitch ?? 42) / 10;
  const floorCount = Math.max(3, Math.floor((p.height - base) / pitch));
  const lowerCount = Math.min(floorCount - 1, Math.max(2, Math.round(floorCount * (.43 + .19 * reach))));
  const level = (floor) => base + floor * pitch + .36;

  function define(side, floors) {
    const x = side * p.width * (.246 + reach * .062);
    const z = -side * p.depth * .12;
    const ring = (floor, factor = 1) => {
      const t = floor / floors;
      const bulge = Math.sin(t * 2.5 * Math.PI) * (.09 + reach * .05);
      const decrease = 1 - t * .23 + bulge;
      return outline(count, p.width * (side < 0 ? .232 : .203) * decrease * factor,
        p.depth * (side < 0 ? .407 : .358) * decrease * factor, level(floor), {
          ox: x + side * t * p.width * reach * .07, oz: z - t * p.depth * .066,
          fluidity, wave: .12 + reach * .08, twist: t * reach * side * -.23,
        });
    };
    return { x, z, ring, floors };
  }
  const centres = [define(-1, floorCount), define(1, lowerCount)];
  const fits = [
    { level: 1, width: p.depth * (.065 + .05 * reach), kind: 'Lower interior link' },
    { level: lowerCount, width: p.depth * (.105 + .07 * reach), kind: 'Upper public promenade' },
  ].flatMap(({ level: index, width, kind }) => {
    const fit = fitDeck(centres[0].ring(index), centres[1].ring(index), level(index), width);
    return fit ? [{ ...fit, index, kind }] : [];
  });
  for (const fit of fits) {
    const approach = group(links, fit.kind);
    ribbonLink(approach, fit.start, fit.end, fit.width, fit.index === 1 ? -.8 : reach * 3.8,
      fit.index === 1 ? 'Interior link' : 'Roof-to-terrace connection', fluidity);
    for (const [i, bearing] of fit.bearings.entries()) {
      const transfer = group(approach, i ? 'Casino landing' : 'Cultural centre landing');
      ribbonLink(transfer, bearing, fit.centers[i], fit.width, 0, 'Floor landing');
      box(transfer, bearing.x, fit.level - .33, bearing.z, fit.seat * 1.8, .62, fit.width * .90, 'shade', 'Transfer seat');
    }
  }
  for (const [i, venue] of centres.entries()) {
    const body = group(envelope, i ? 'Casino' : 'Cultural centre');
    const floors = group(body, 'Occupied floor plates');
    const skin = group(body, 'Folded envelope');
    const structure = group(body, 'Facade fins');
    for (let floor = 0; floor <= venue.floors; floor += 1) {
      const plate = venue.ring(floor);
      loft(floors, [plate.map((point) => point.clone().setY(point.y - .42)), plate], 'edge',
        floor === venue.floors ? 'Public roof terrace' : 'Floor slab', true);
      if (floor === venue.floors) break;
      const lower = venue.ring(floor, .92);
      const upper = venue.ring(floor + 1, .79);
      const belt = venue.ring(floor + 1, 1);
      const portal = fits.find(({ index }) => index === floor);
      for (let j = 0; j < count; j += 1) {
        const next = (j + 1) % count;
        const middle = lower[j].clone().lerp(lower[next], .5);
        if (portal && middle.distanceTo(portal.bearings[i]) < portal.width * .64) continue;
        const high = upper[j].clone().setY(upper[j].y - .42);
        const highNext = upper[next].clone().setY(upper[next].y - .42);
        loft(skin, [[lower[j], high, belt[j]], [lower[next], highNext, belt[next]]], 'glass', 'Glazing bay');
        if (j % (count > 28 ? 3 : 2) === 0) beam(structure, lower[j], belt[next], Math.max(.13, p.width * .0031), 'shade', 'Splayed fin');
      }
    }
  }
  root.userData.casinoFit = { pitch, levels: [floorCount, lowerCount], spans: fits.map(({ index, width, openSpan, kind }) => ({ index, width, openSpan, kind })) };
  function entrance(venue, floor, direction) {
    const ring = venue.ring(floor, .92);
    return ring.reduce((best, point) => point.dot(direction) > best.dot(direction) ? point : best).clone();
  }
  return {
    high: entrance(centres[0], 1, new T.Vector3(-1, 0, -.55)),
    moderate: entrance(centres[1], 1, new T.Vector3(1, 0, .55)),
    low: new T.Vector3(0, base - .12, -p.depth * .30),
  };
}

function ribbonLink(parent, start, end, width, bend, name, fluidity = 1) {
  const side = new T.Vector3(start.z - end.z, 0, end.x - start.x).normalize();
  const profiles = [];
  const count = fluidity < .4 ? 5 : 15;
  for (let n = 0; n <= count; n += 1) {
    const t = n / count;
    const center = start.clone().lerp(end, t).addScaledVector(side, bend * Math.sin(Math.PI * t));
    const half = width * (.48 + .19 * Math.sin(Math.PI * t));
    const left = center.clone().addScaledVector(side, half);
    const right = center.clone().addScaledVector(side, -half);
    const underside = Math.max(.65, width * .125);
    profiles.push([left, right, right.clone().setY(right.y - underside), left.clone().setY(left.y - underside)]);
  }
  return loft(parent, profiles, 'path', name, true);
}

function tower(root, p, base, iteration) {
  const podium = group(root, 'Public podium');
  const terraces = group(podium, 'Courtyard terraces');
  const circulation = group(podium, 'Program landings');
  const shafts = group(root, 'Twin towers');
  const fluidity = p.fluidity / 100;
  const flow = p.gesture / 100;
  const pitch = (p.towerPitch ?? 38) / 10;
  const groundFloor = base + .32;
  const total = Math.max(5, Math.floor((p.height - groundFloor) / pitch));
  const podiumLevels = Math.min(p.podiumLevels ?? 3, total - 3);
  const count = fluidity < .34 ? 16 : fluidity < .62 ? 32 : 48;
  const scale = Math.min(p.width, p.depth);
  const level = (floor) => groundFloor + floor * pitch;
  const profile = (size, y) => outline(count, p.width * .49 * size, p.depth * .48 * size, y,
    { fluidity, wave: .12, twist: .11 });
  const courts = group(podium, 'Courtyard');
  loft(courts, [profile(.65, base), profile(.65, level(0))], 'path', 'Public court', true);
  for (let floor = 1; floor <= podiumLevels; floor += 1) {
    const fraction = floor / podiumLevels;
    const shrink = 1 - fraction * (.12 + flow * .08);
    const y = level(floor);
    const outer = profile(shrink, y);
    const inner = profile(.49 + fraction * .11, y);
    const wall = profile(shrink * .95, y - Math.min(1.2, pitch * .36));
    const soffit = profile(.51 + fraction * .11, y - .45);
    for (let i = 0; i < count; i += 1) {
      const next = (i + 1) % count;
      const rings = [wall, outer, inner, soffit];
      loft(terraces, [rings.map((ring) => ring[i]), rings.map((ring) => ring[next])], floor % 2 ? 'clay' : 'edge', 'Layered public terrace', true);
    }
  }
  // Program targets use actual podium levels and floor slabs rather than
  // percentages of the mass height.
  const programLevels = { commercial: podiumLevels - 1, amenities: podiumLevels, residential: 0 };
  const landings = {
    commercial: new T.Vector3(p.width * .35, level(programLevels.commercial), -p.depth * .18),
    amenities: new T.Vector3(-p.width * .31, level(programLevels.amenities), p.depth * .20),
    residential: new T.Vector3(-p.width * .18, level(programLevels.residential), -p.depth * .14),
  };
  for (const [purpose, point] of Object.entries(landings)) {
    const landing = group(circulation, towerPrograms[purpose]);
    const width = scale * .20;
    box(landing, point.x, point.y - .19, point.z, width, .38, scale * .17, 'path', 'Arrival platform');
    for (const sign of [-1, 1]) {
      const foot = point.clone().add(new T.Vector3(sign * width * .42, 0, 0));
      beam(landing, foot, foot.clone().setY(foot.y + 2.55), .24, 'shade', 'Threshold jamb');
    }
  }
  const common = group(podium, 'Public vertical circulation');
  const liftCenter = new T.Vector3(-p.width * .12, level(0), p.depth * .16);
  const liftSize = Math.min(3.1, Math.max(2.2, scale * .071));
  const liftHeight = (podiumLevels + .45) * pitch;
  box(common, liftCenter.x, liftCenter.y + liftHeight / 2, liftCenter.z, liftSize, liftHeight, liftSize, 'glass', 'Lift tower');
  for (const [purpose, point] of Object.entries(landings)) {
    const destination = liftCenter.clone().setY(point.y);
    const transfer = group(common, `${towerPrograms[purpose]} to common lift`);
    ribbonLink(transfer, point, destination, Math.min(4, scale * .085), pitch * .18, 'Public gallery', fluidity);
    box(transfer, destination.x, destination.y - .18, destination.z, liftSize * 1.45, .36, liftSize * 1.45, 'path', 'Lift lobby');
  }
  root.userData.courtyard = buildCourtyard(courts, p, base - .43, iteration.courtyard);

  const faces = [-1, 1].map((side) => {
    const floors = side > 0 ? total : Math.max(podiumLevels + 3, Math.round(total * (.65 + flow * .15)));
    const floorRing = (floor, factor = 1) => {
      const t = floor / floors;
      const sail = (1 - .31 * t) + (1 - t) ** 3 * (.12 + .43 * flow);
      const lean = side * p.width * (.22 + flow * (.14 * Math.sin(t * Math.PI * .5) - .058 * (1 - t) ** 3));
      return outline(count, p.width * .153 * sail * factor, p.depth * .31 * sail * factor, level(floor), {
        fluidity, wave: .10, ox: lean, oz: side * p.depth * (.078 + .13 * t), twist: side * (.09 + .28 * flow * t),
      });
    };
    return { floors, floorRing, level, side };
  });
  const sky = { ...towerLinkDefaults.sky, ...iteration.connections?.sky };
  const roof = { ...towerLinkDefaults.roof, ...iteration.connections?.roof };
  const layout = solveTowerSpans(faces, pitch, podiumLevels, sky, roof);
  const links = group(root, 'Inter-tower connections');
  const skybridges = group(links, 'Skybridges');
  let number = 0;
  for (const bridge of layout.bridges) {
    const host = bridge.type === 'roof' ? links : skybridges;
    const span = group(host, bridge.type === 'roof' ? 'Roof-to-roof connection' : `Skybridge ${++number}`);
    const fit = { ...bridge.settings, width: bridge.width, depth: iteration.detailing?.depth };
    const centerline = linkCenters(bridge.start, bridge.end, fit);
    buildLink(span, centerline, fit);
    for (let i = 0; i < 2; i += 1) {
      const bearings = group(span, i ? 'East bearing' : 'West bearing');
      const end = i ? bridge.end : bridge.start;
      ribbonLink(bearings, end, bridge.centers[i], bridge.width, 0, 'Landing to lift lobby');
      const seat = bridge.bearings[i];
      box(bearings, seat.x, bridge.level - .41, seat.z, bridge.seat * 1.7, .72, bridge.width * .82, 'shade', 'Transfer seat');
    }
    if (bridge.type === 'roof') {
      const tall = faces[bridge.highIndex];
      const lift = group(span, 'Upper roof access');
      const top = level(tall.floors);
      const center = bridge.centers[bridge.highIndex];
      const roofCenter = polygonCenter(tall.floorRing(tall.floors));
      const start = roofCenter.clone().setY(bridge.level);
      const head = roofCenter.clone().setY(top + .2);
      ribbonLink(lift, center, start, bridge.width * .75, 0, 'Level transfer to plumb roof lift');
      beam(lift, start, head, Math.max(1.8, Math.min(3.1, bridge.width * .53)), 'clay', 'Lift and stair enclosure');
      for (let floor = bridge.floor; floor <= tall.floors; floor += 1) {
        const point = start.clone().lerp(head, (floor - bridge.floor) / Math.max(1, tall.floors - bridge.floor));
        box(lift, point.x, level(floor) - .16, point.z, 2.7, .32, 2.8, 'path', 'Lift landing');
      }
    }
  }

  for (const [index, face] of faces.entries()) {
    const shaft = group(shafts, index ? 'East tower' : 'West tower');
    const slabs = group(shaft, 'Level floor plates');
    const skin = group(shaft, 'Glazed envelope');
    const framing = group(shaft, 'Frame and cores');
    const holes = new Map(layout.bridges.map((bridge) => [bridge.floor, bridge]));
    const glazing = Array.from({ length: face.floors + 1 }, (_, i) => face.floorRing(i, .94));
    const façadePositions = [];
    const façadeFaces = [];
    for (let floor = 0; floor <= face.floors; floor += 1) {
      const ring = face.floorRing(floor, floor === face.floors ? .96 : 1);
      loft(slabs, [ring.map((point) => point.clone().setY(point.y - .34)), ring], 'edge',
        floor === face.floors ? 'Public roof terrace' : 'Floor slab', true);
      if (floor === face.floors) break;
      const next = glazing[floor + 1];
      const current = glazing[floor];
      const portal = holes.get(floor);
      for (let j = 0; j < count; j += 1) {
        const k = (j + 1) % count;
        const midpoint = current[j].clone().lerp(current[k], .5);
        if (portal && midpoint.distanceTo(portal.bearings[index]) < portal.width * .66) continue;
        // A bay uses the same floor and jamb grid as its adjoining slab.
        const offset = façadePositions.length / 3;
        façadePositions.push(...[current[j], next[j], next[k], current[k]].flatMap((q) => q.toArray()));
        façadeFaces.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
        if (j % (iteration.detailing ? 6 : 8) === 0) {
          const size = iteration.detailing && iteration.detailing.system !== 'off' ? iteration.detailing.column / 100 : Math.max(.1, p.width * .003);
          beam(framing, current[j], next[j], size, 'shade', iteration.detailing?.system !== 'off' ? 'Continuous mullion and column line' : 'Mullion');
        }
      }
    }
    const glazingGeometry = new T.BufferGeometry();
    glazingGeometry.setAttribute('position', new T.Float32BufferAttribute(façadePositions, 3));
    glazingGeometry.setIndex(façadeFaces);
    glazingGeometry.computeVertexNormals();
    mesh(skin, glazingGeometry, 'glass', 'Glazing with reserved bridge portals');
    if (iteration.detailing?.system === 'core') {
      const vertical = group(framing, 'Gravity and stability core');
      for (let floor = 0; floor < face.floors; floor += 1) {
        const a = polygonCenter(face.floorRing(floor));
        const b = polygonCenter(face.floorRing(floor + 1));
        beam(vertical, a, b, Math.max(2.4, Math.min(p.width, p.depth) * .09), 'clay', 'Core wall block');
      }
    }
  }
  root.userData.towerFit = {
    pitch, podiumLevels, floors: faces.map((face) => face.floors), available: layout.available,
    requested: layout.requested, roofRequested: roof.mode !== 'off',
    spans: layout.bridges.map(({ type, floor, level: elevation, width, openSpan, settings }) =>
      ({ type, floor, elevation, width, openSpan, requestedWidth: settings.width })),
  };
  return landings;
}

function buildCourtyard(parent, p, base, settings) {
  const use = settings?.use ?? 'terrace';
  const model = group(parent, courtyardPrograms[use]);
  const area = (settings?.area ?? 68) / 100;
  const x = p.width * .155;
  const z = p.depth * .09;
  const width = p.width * (.15 + area * .12);
  const depth = p.depth * (.13 + area * .09);
  const y = base + .88;
  const ring = (scale, height) => outline(32, width * .5 * scale, depth * .5 * scale, height, { ox: x, oz: z, fluidity: .62 });
  const finish = { terrace: 'path', pool: 'water', rink: 'ice', garden: 'green' }[use];
  loft(model, [ring(.98, y - .28), ring(.98, y + .06)], finish, 'Activity surface', true);
  if (use === 'pool' || use === 'rink') {
    const above = use === 'rink' ? .68 : .37;
    loft(model, [ring(1.10, y - .22), ring(1.10, y + above), ring(.97, y + above), ring(.97, y - .20), ring(1.10, y - .22)],
      'edge', use === 'rink' ? 'Rink boards' : 'Pool coping');
  }
  return { use, x, z, width, depth };
}

function buildDeck(parent, centers, width, finish, thickness = .65, shape = null) {
  const profiles = centers.map((point, row) => {
    const side = rowSides(centers, row);
    const t = row / (centers.length - 1);
    const arrival = shape ? Math.max(0, 1 - Math.abs(t - shape.location) * 5.5) : 0;
    const neck = shape ? Math.max(0, 1 - Math.abs(t - shape.location + .17) * 8) : 0;
    const blend = shape ? Math.max(0, 1 - t * 8, shape.exit ? 1 - (1 - t) * 8 : 0) : 0;
    const span = width + ((shape?.boundaryWidth ?? width) - width) * blend;
    const half = span / 2 * (1 + arrival * (shape?.encounter ?? 0) * .63 - neck * (shape?.threshold ?? 0) * .32);
    const left = point.clone().addScaledVector(side, -half);
    const right = point.clone().addScaledVector(side, half);
    return [left, right, right.clone().setY(right.y - thickness), left.clone().setY(left.y - thickness)];
  });
  return loft(parent, profiles, finish, 'Deck', true);
}

function buildLink(parent, centers, settings) {
  const { width, mode } = settings;
  const savedDepth = settings.depth === undefined ? 0 : settings.depth / 100;
  buildDeck(parent, centers, width, 'path', Math.max(.6, width * .12, savedDepth));
  if (mode === 'rigid') {
    const trusses = group(parent, 'Trusses');
    const bars = Math.min(9, Math.max(3, Math.ceil(frameBetween(centers[0], centers.at(-1)).span / 6)));
    const thick = Math.max(.17, width * .038);
    for (const side of [-1, 1]) {
      const frame = (i, top) => {
        const row = Math.round(i / bars * (centers.length - 1));
        return centers[row].clone().addScaledVector(rowSides(centers, row), side * width * .48)
          .add(new T.Vector3(0, top ? Math.max(2.4, width * .30) : 0, 0));
      };
      for (let i = 0; i < bars; i += 1) {
        beam(trusses, frame(i, true), frame(i + 1, true), thick, 'shade', 'Top chord');
        beam(trusses, frame(i, i % 2 === 0), frame(i + 1, i % 2 !== 0), thick, 'shade', 'Diagonal');
      }
      beam(trusses, frame(0, true), frame(0, false), thick, 'shade', 'End post');
      beam(trusses, frame(bars, true), frame(bars, false), thick, 'shade', 'End post');
    }
  } else {
    addCanopy(parent, centers.slice(2, -2), settings);
  }
}

function addCanopy(parent, centers, settings) {
  const canopy = group(parent, 'Canopy');
  const anchors = group(canopy, 'Anchor frames');
  const { panels, cables } = canopyMeshes(centers, settings);
  const finish = settings.mode === 'shell' ? 'edge' : settings.mode === 'bubble' ? 'membrane' : 'sail';
  for (const { geometry, name } of panels) mesh(canopy, geometry, finish, name);
  const thickness = Math.max(.11, settings.width * .03);
  for (const edge of cables) {
    for (let row = 0; row < edge.length - 1; row += 1) {
      beam(anchors, edge[row], edge[row + 1], thickness * .65, 'shade', 'Edge cable');
    }
    for (const row of [0, edge.length - 1]) {
      beam(anchors, edge[row], edge[row].clone().setY(centers[row].y), thickness, 'shade', 'Anchor post');
    }
  }
}

function customMassing(root, p, base) {
  const stories = group(root, 'Custom floors');
  const facade = group(root, 'Envelope');
  const fluidity = p.fluidity / 100;
  const gesture = p.gesture / 100;
  const count = fluidity < .35 ? 8 : fluidity < .65 ? 22 : 38;
  const floors = Math.max(2, Math.round(p.height / 4));
  const rings = [];
  for (let i = 0; i <= floors; i += 1) {
    const t = i / floors;
    const inset = 1 - t * gesture * .46;
    const profile = (scale, y) => outline(count, p.width * .5 * inset * scale, p.depth * .5 * inset * scale, y, {
      fluidity, wave: gesture * .17, twist: t * gesture * .65, ox: p.width * t * gesture * .13,
    });
    const y = base + t * p.height;
    rings.push(profile(.92, y));
    loft(stories, [profile(1, y - .3), profile(1, y)], 'edge', i === floors ? 'Roof' : 'Floor plate', true);
  }
  loft(facade, rings, 'glass', 'Continuous envelope');
}

function siteContext(root, routes, width, depth, siteId) {
  const mapped = surveyFor(siteId);
  if (mapped) {
    registeredContext(root, mapped, routes);
    return;
  }
  const context = group(root, 'Surrounding site');
  context.userData.previewContext = true;
  box(context, 0, -3.45, 0, width * 3.4, .36, depth * 3.4, 'contextGround', 'District ground');
  const district = [
    [-.82, -.46, .24, .27], [-.55, -.82, .33, .25], [-.91, .50, .28, .30],
    [.74, -.61, .29, .23], [.93, .48, .26, .24], [.46, .85, .23, .27],
  ];
  for (const [i, [x, z, w, d]] of district.entries()) {
    const park = (siteId === 'arena' ? [0, 4] : siteId === 'tower' ? [2, 3] : [1, 4]).includes(i);
    const profile = (factor, y) => outline(9, width * w * factor, depth * d * factor, y, {
      ox: width * x, oz: depth * z, twist: .16 * (i % 3 - 1), wave: .14,
    });
    loft(context, [profile(1, -3.2), profile(.93, park ? -2.84 : -2.98)], park ? 'contextPark' : 'contextPath', 'Adjacent parcel', true);
    if (!park) {
      const height = 2.8 + i % 3 * 2.1;
      loft(context, [profile(.66, -2.96), profile(.61, height)], 'contextBlock', 'Adjacent massing', true);
    }
  }
  const river = group(context, 'River edge');
  const water = Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    return new T.Vector3(width * (t * 3.4 - 1.7), -3.19, depth * (1.16 + .095 * Math.sin(t * Math.PI * 1.5)));
  });
  buildDeck(river, water, depth * .24, 'river', .05);
  for (const { trace, centers, settings, tier, exit } of routes) {
    const boundary = group(context, `${tiers[tier].label} district path`);
    const segments = [[centers[0], centers[1]]];
    if (exit) segments.push([centers.at(-1), centers.at(-2)]);
    for (const [port, inside] of segments) {
      const tangent = port.clone().sub(inside).setY(0).normalize();
      const side = new T.Vector3(tangent.z, 0, -tangent.x);
      const reach = Math.hypot(width, depth) * .56;
      const curve = new T.CatmullRomCurve3([port, port.clone().addScaledVector(tangent, reach * .34),
        port.clone().addScaledVector(tangent, reach * .66).addScaledVector(side, reach * .13),
        port.clone().addScaledVector(tangent, reach).addScaledVector(side, reach * .28)]);
      buildDeck(boundary, curve.getPoints(17), trace.width, 'contextPath', .26);
    }
  }
  context.traverse((part) => {
    part.userData.previewContext = true;
    part.castShadow = false;
    part.receiveShadow = false;
  });
}

function registeredContext(root, survey, routes) {
  const context = group(root, 'Surrounding site');
  const grade = survey.terrain;
  const positions = [];
  const indices = [];
  const gates = routes.filter(({ crossing }) => crossing === 'tunnel').flatMap(({ centers, covered, settings }) =>
    centers.filter((point, i) => (i < covered[0] || i > covered.at(-1)) &&
      point.y < surveyedGrade(survey, point.x, point.z) - .23 &&
      point.y > surveyedGrade(survey, point.x, point.z) - 4)
      .map((point) => ({ point, width: settings.width })));
  const count = gates.length ? grade.n * 2 - 1 : grade.n;
  const interval = grade.extent * 2 / (count - 1);
  for (let x = 0; x < count; x += 1) {
    for (let z = 0; z < count; z += 1) {
      const i = x * count + z;
      const X = x * interval - grade.extent;
      const Z = z * interval - grade.extent;
      positions.push(X, surveyedGrade(survey, X, Z) - .14, Z);
      if (x && z && !gates.some(({ point, width }) =>
        Math.hypot(X - interval / 2 - point.x, Z - interval / 2 - point.z) < width * .55 + interval * .49)) {
        indices.push(i, i - count, i - 1, i - 1, i - count, i - count - 1);
      }
    }
  }
  function contextMesh({ positions, indices }, material, name) {
    if (!indices.length) return;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    mesh(context, geo, material, name);
  }
  contextMesh({ positions, indices }, 'contextGround', 'West Village terrain');
  contextMesh(survey.water, 'river', 'Bow River');
  for (const [key, { mesh: path }] of Object.entries(survey.tiers)) {
    contextMesh(path, `context${tiers[key].label}`, `${tiers[key].label} network · Studio III trace`);
  }
  context.traverse((part) => {
    part.userData.previewContext = true;
    part.castShadow = false;
    part.receiveShadow = false;
  });
}

function buildTunnel(parent, centers, settings, detailing, covered) {
  const tunnel = group(parent, 'Recessed passage');
  const height = detailing.headroom / 10;
  const width = settings.width;
  const liner = .32 + detailing.depth / 350;
  const from = Math.max(1, covered[0] - 1);
  const to = Math.min(centers.length - 2, covered.at(-1) + 1);
  const profiles = [];
  for (let row = from; row <= to; row += 1) {
    const axis = rowSides(centers, row);
    const root = centers[row];
    const shell = (outer) => {
      const radius = width / 2 + (outer ? liner : 0);
      const rise = Math.min(width * .34, height * .55);
      const spring = height;
      const crown = Array.from({ length: 13 }, (_, index) => {
        const angle = index / 12 * Math.PI;
        return root.clone().addScaledVector(axis, -Math.cos(angle) * radius).setY(root.y + spring + Math.sin(angle) * (rise + (outer ? liner : 0)));
      });
      return [
        root.clone().addScaledVector(axis, -radius).setY(root.y - .25),
        ...crown, root.clone().addScaledVector(axis, radius).setY(root.y - .25),
      ];
    };
    profiles.push([...shell(true), ...shell(false).reverse()]);
  }
  loft(tunnel, profiles, 'shade', 'Arched tunnel lining');
  for (const row of [from, to]) {
    const frame = group(tunnel, 'Portal');
    const side = rowSides(centers, row);
    for (const sign of [-1, 1]) {
      const foot = centers[row].clone().addScaledVector(side, sign * (width * .5 + liner));
      beam(frame, foot, foot.clone().setY(foot.y + height), liner * 2, 'clay', 'Portal jamb');
    }
  }
}

function addSiteRoutes(root, type, iteration, dimensions, base, landings) {
  const siteId = sites[iteration.site] ? iteration.site : sites[type] ? type : 'junction';
  const site = sites[siteId];
  const survey = surveyFor(type);
  const defaults = routeDefaults(siteId);
  const research = { ...researchDefaults, ...iteration.research };
  const network = group(root, 'Site network');
  const paths = [];
  const fixed = formDetails(type)?.defaults ?? { width: dimensions.networkWidth, depth: dimensions.networkDepth };
  const planWidth = fixed.width * (type === 'tower' ? 1.44 : 1.34);
  const planDepth = fixed.depth * (type === 'tower' ? 1.58 : 1.38);
  const detailing = iteration.detailing;
  const routes = Object.entries(site.traces).map(([tier, baseTrace]) => {
    const trace = { ...baseTrace, registered: survey?.tiers[tier] };
    const settings = { ...defaults[tier], ...iteration.routes?.[tier] };
    if (settings.mode === 'off') settings.mode = defaults[tier].mode;
    const requestedCrossing = detailing?.crossings[tier] ?? 'original';
    let crossing = requestedCrossing;
    if (crossing === 'tunnel') settings.pattern = 'through';
    const last = trace.points.at(-1);
    const destination = type === 'tower' ? settings.program : tier;
    const landing = landings?.[destination] ?? new T.Vector3(last[0] * dimensions.width * .36, base + .1, last[1] * dimensions.depth * .36);
    const proposed = routeCenters(trace, settings, planWidth, planDepth, landing);
    if (survey && ['ramp', 'terrace', 'fabric'].includes(settings.mode) && crossing === 'original') {
      for (let i = 1; i < proposed.length - 1; i += 1) {
        if (i === 32) continue;
        const point = proposed[i];
        const grade = surveyedGrade(survey, point.x, point.z) + .12;
        const blend = Math.max(0, Math.min(1, i / 5, (proposed.length - 1 - i) / 5, Math.abs(i - 32) / 5));
        point.y += Math.max(0, grade - point.y) * blend;
      }
    }
    const values = { ...climateDefaults, ...iteration.climate };
    if (values.sunRoute || values.windRoute) {
      const weather = climateAt(values);
      const bend = new T.Vector3(...weather.sun).multiplyScalar(values.sunRoute / 100);
      bend.addScaledVector(new T.Vector3(...weather.wind), -values.windRoute / 100);
      bend.y = 0;
      const anchorIndex = 32;
      const reach = Math.min(planWidth, planDepth) * .16;
      for (let i = 1; i < proposed.length - 1; i += 1) {
        if (i === anchorIndex) continue;
        const t = i < anchorIndex ? i / anchorIndex : (i - anchorIndex) / (proposed.length - 1 - anchorIndex);
        proposed[i].addScaledVector(bend, Math.sin(Math.PI * t) ** 2 * reach);
      }
    }
    const exit = settings.pattern === 'through' ? networkPort(trace, planWidth, planDepth, true) : undefined;
    let centers = detailedRoute(proposed, crossing, detailing, !!exit, (point) => surveyedGrade(survey, point.x, point.z), settings.width);
    let covered = [];
    if (crossing === 'tunnel') {
      const crown = detailing.headroom / 10 + Math.min(settings.width * .34, detailing.headroom * .055) + .32 + detailing.depth / 350;
      let streak = [];
      for (let i = 1; i < centers.length - 1; i += 1) {
        const { x, y, z } = centers[i];
        if (y + crown + detailing.cover / 10 - .18 <= surveyedGrade(survey, x, z)) {
          streak.push(i);
          if (streak.length > covered.length) covered = [...streak];
        } else streak = [];
      }
      if (covered.length < 3) {
        crossing = 'original';
        centers = proposed;
      }
    }
    return { trace, tier, settings, landing, centers, crossing, requestedCrossing, covered, exit, program: towerPrograms[destination] };
  });
  if (type === 'tower') {
    const terraces = root.getObjectByName('Courtyard terraces');
    const corridors = routes.filter(({ settings }) => settings.mode !== 'off' && settings.pattern === 'through');
    for (const part of [...terraces.children]) {
      const bounds = new T.Box3().setFromObject(part);
      if (corridors.some(({ centers, settings }) => centers.some(({ x, y, z }) =>
        x + settings.width * .56 > bounds.min.x && x - settings.width * .56 < bounds.max.x &&
        z + settings.width * .56 > bounds.min.z && z - settings.width * .56 < bounds.max.z &&
        y + 2.05 + research.threshold * .016 > bounds.min.y && y - .26 < bounds.max.y))) {
        terraces.remove(part);
        part.geometry.dispose();
      }
    }
  }
  const measurements = [];
  for (const { trace, tier, settings, landing, centers, crossing, requestedCrossing, covered, exit, program } of routes) {
    paths.push({
      tier, points: centers.map(({ x, z }) => [x, z]), mode: settings.mode,
      landing: [landing.x, landing.z], height: landing.y, program,
      port: centers[0].toArray(), endPort: exit?.toArray(),
    });
    if (settings.mode === 'off') continue;
    const approach = group(network, `${tiers[tier].label} network - ${trace.label}`);
    const flow = program ? group(approach, program) : approach;
    const deckDepth = detailing ? detailing.depth / 100 : settings.mode === 'bridge' ? .72 : .32;
    buildDeck(flow, centers, settings.width, tier, deckDepth, {
      location: settings.pattern === 'through' ? 32 / (centers.length - 1) : 1,
      encounter: research.encounter / 100, threshold: research.threshold / 100, boundaryWidth: trace.width, exit: !!exit,
    });
    if (settings.mode === 'fabric' && crossing !== 'tunnel') addCanopy(flow, centers, settings);
    if (crossing === 'tunnel') {
      buildTunnel(flow, centers, settings, detailing, covered);
      const branch = group(flow, 'Programme connection');
      const start = centers[32];
      if (landing.distanceTo(start) > .5) {
        const near = centers[24].clone();
        const side = rowSides(centers, 32);
        near.addScaledVector(side, settings.width);
        near.y = (start.y + landing.y) / 2;
        const stations = new T.CatmullRomCurve3([start.clone(), near, landing.clone()]).getPoints(20);
        buildDeck(branch, stations, settings.width * .65, 'path', deckDepth);
      }
    }
    if (crossing !== 'tunnel' && (settings.mode === 'bridge' || crossing === 'elevated' || detailing)) {
      const supports = group(approach, 'Supports');
      const points = detailing
        ? supportStations(centers, detailing.span)
        : [3, 9, 15, 21].map((row) => centers[Math.round(row / 24 * (centers.length - 1))]);
      for (const point of points) {
        if (point.y <= .1) continue;
        beam(supports, point.clone().setY(surveyedGrade(survey, point.x, point.z)), point, Math.max(.55, settings.width * .105), 'shade', 'Pier');
      }
    }
    {
      const obstacles = [];
      const form = root.getObjectByName(type === 'imported' ? 'Imported form' : 'Form');
      form?.traverse((part) => { if (part.isMesh) obstacles.push(part); });
      const geometry = overheadClearance(centers.slice(4, -4), obstacles);
      measurements.push({
        tier, crossing, requestedCrossing, ...routeMeasurements(centers), ...geometry,
        headroom: crossing === 'tunnel' ? detailing.headroom / 10 : null,
        cut: settings.pattern === 'through',
        sourceElevation: centers[0].y,
        exitElevation: exit?.y,
      });
    }
    if (research.patina > 0) {
      const finish = group(flow, 'Patina');
      const position = settings.pattern === 'through' ? centers[32] : centers.at(-2);
      const profiles = (factor, y) => outline(24, settings.width * factor * (.24 + research.patina / 180),
        settings.width * factor * (.14 + research.patina / 320), y, { ox: position.x, oz: position.z, wave: .11 });
      loft(finish, [profiles(.9, position.y + .01), profiles(1, position.y + .06)], 'patina', 'Weathering band', true);
    }
  }
  root.userData.sitePlan = { paths, width: dimensions.width, depth: dimensions.depth, name: site.name, parcel: survey?.polygon };
  root.userData.buildMeasurements = measurements;
  siteContext(root, routes, planWidth, planDepth, siteId);
  if (detailing) cutPortalGround(root, routes);
}

function clipParcelCell(ring, x0, x1, z0, z1) {
  let points = ring;
  for (const [axis, edge, sign] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
    const clipped = [];
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const insideA = (a[axis] - edge) * sign >= 0;
      const insideB = (b[axis] - edge) * sign >= 0;
      if (insideA) clipped.push(a);
      if (insideA !== insideB) {
        const t = (edge - a[axis]) / (b[axis] - a[axis]);
        clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    points = clipped;
  }
  return points;
}

function cutPortalGround(root, routes) {
  const tunnels = routes.filter(({ crossing }) => crossing === 'tunnel');
  if (!tunnels.length) return;
  const terrain = root.getObjectByName('Terrain');
  for (const name of ['Site datum', 'Site section']) {
    const slab = terrain.getObjectByName(name);
    if (!slab) continue;
    const parcel = slab.userData.parcelSlab;
    const extent = new T.Box3().setFromBufferAttribute(slab.geometry.getAttribute('position'));
    const size = extent.getSize(new T.Vector3());
    const { width, height, depth } = slab.geometry.parameters ?? { width: size.x, height: size.y, depth: size.z };
    const cells = 24;
    const dx = width / cells;
    const dz = depth / cells;
    const xMin = parcel ? extent.min.x : -width / 2;
    const zMin = parcel ? extent.min.z : -depth / 2;
    for (let row = 0; row < cells; row += 1) {
      let run = null;
      const z = zMin + (row + .5) * dz;
      function close(end) {
        if (run === null) return;
        const w = (end - run) * dx;
        const finish = name === 'Site datum' ? 'ground' : 'earth';
        if (parcel) {
          const points = clipParcelCell(parcel.points, xMin + run * dx, xMin + end * dx, z - dz / 2, z + dz / 2);
          if (points.length >= 3) loft(terrain, [parcel.bottom, parcel.top].map((y) => points.map(([x, z]) => new T.Vector3(x, y, z))),
            finish, 'Cut ground', true);
        } else box(terrain, xMin + run * dx + w / 2, slab.position.y, z, w, height, dz, finish, 'Cut ground');
        run = null;
      }
      for (let column = 0; column < cells; column += 1) {
        const x = xMin + (column + .5) * dx;
        const world = terrain.localToWorld(new T.Vector3(x, parcel?.top ?? slab.position.y + height / 2, z));
        const cut = tunnels.some(({ centers, settings }) => centers.some((point) =>
          point.y < world.y && point.y > -5.6 &&
          Math.hypot(world.x - point.x, world.z - point.z) < settings.width * .64 + Math.min(dx, dz) * .4));
        if (cut) close(column);
        else run ??= column;
      }
      close(cells);
    }
    terrain.remove(slab);
    slab.geometry.dispose();
  }
}

function addClimateResponses(root, iteration) {
  const settings = { ...climateDefaults, ...iteration.climate };
  const climate = climateAt(settings);
  root.userData.solarLight = settings.shadows ? climate.sun : null;
  if (![settings.shade, settings.glazing, settings.wind, settings.enclosure].some(Boolean)) return;
  const landings = root.userData.sitePlan.paths.filter((path) => path.mode !== 'off');
  if (!landings.length) return;
  const climateForms = group(root, 'Climate response');
  const closest = (bearing) => landings.reduce((best, path) => {
    const exposure = (item) => item.landing[0] * bearing[0] + item.landing[1] * bearing[2];
    return exposure(best) > exposure(path) ? best : path;
  });
  if (settings.shade) {
    const { landing: [x, z], height } = closest(climate.sun);
    const [east, , south] = climate.sun;
    const horizontal = Math.hypot(east, south);
    const direction = new T.Vector3(east / Math.max(.001, horizontal), 0, south / Math.max(.001, horizontal));
    const width = 5 + settings.shade * .065;
    const overhang = 1.3 + settings.shade * .16 * (1 - Math.min(1, Math.abs(climate.altitude) / 100));
    const start = new T.Vector3(x, height, z).addScaledVector(direction, -overhang * .18);
    const end = new T.Vector3(x, height, z).addScaledVector(direction, overhang);
    const canopy = group(climateForms, 'Solar canopy');
    const centers = linkCenters(start, end, { mode: 'fabric', sweep: settings.shade * .21 });
    addCanopy(canopy, centers, { mode: 'fabric', width, crown: .75 + settings.shade * .025, tension: 76, pressure: 30, sag: 20 });
  }
  if (settings.glazing && climate.altitude > 0) {
    const glazing = [];
    root.getObjectByName('Form')?.traverse((part) => {
      if (part.isMesh && part.userData.finish === 'glass') glazing.push(part);
    });
    const toward = new T.Vector3(...climate.sun).setY(0).normalize();
    const across = new T.Vector3(toward.z, 0, -toward.x);
    if (glazing.length) {
      root.updateMatrixWorld(true);
      const extent = new T.Box3().makeEmpty();
      for (const part of glazing) extent.union(new T.Box3().setFromObject(part));
      const center = extent.getCenter(new T.Vector3());
      const size = extent.getSize(new T.Vector3());
      const frontage = size.x * Math.abs(across.x) + size.z * Math.abs(across.z);
      const reach = size.length();
      const ray = new T.Raycaster();
      const facade = group(climateForms, 'Solar window louvers');
      const bands = Math.min(7, Math.max(3, Math.ceil(size.y / 16)));
      const projection = .24 + settings.glazing / 100 * (3.7 - Math.min(1, climate.altitude / 90));
      for (let row = 0; row < bands; row += 1) {
        for (let bay = -2; bay <= 2; bay += 1) {
          const origin = center.clone().setY(extent.min.y + size.y * ((row + .65) / bands))
            .addScaledVector(toward, reach).addScaledVector(across, bay * frontage * .16);
          ray.set(origin, toward.clone().negate());
          const hit = ray.intersectObjects(glazing, false)[0];
          if (!hit || !hit.face) continue;
          const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).setY(0).normalize();
          if (normal.dot(toward) < 0) normal.negate();
          if (normal.lengthSq() < .5) continue;
          const location = hit.point.clone().addScaledVector(normal, projection / 2);
          const panel = box(facade, location.x, location.y + .26, location.z,
            Math.max(.65, Math.min(9, frontage * .145)), .14, projection, 'edge', 'External glazing shade');
          panel.rotation.y = Math.atan2(normal.x, normal.z);
          panel.rotateX(-Math.min(.49, Math.max(.04, climate.altitude * Math.PI / 580)));
        }
      }
    }
  }
  if (settings.wind) {
    const { landing: [x, z], height } = closest(climate.wind);
    const upwind = new T.Vector3(...climate.wind);
    const side = new T.Vector3(upwind.z, 0, -upwind.x);
    const screen = group(climateForms, 'Windward screen');
    const extent = 3 + settings.wind * .07;
    const density = Math.max(3, Math.round((5 + settings.wind / 5) * (1 - settings.porosity / 110)));
    for (let i = 0; i < density; i += 1) {
      const fraction = i / (density - 1) - .5;
      const base = new T.Vector3(x, height, z).addScaledVector(upwind, 2.3 + 3.4 * fraction ** 2)
        .addScaledVector(side, extent * fraction);
      const head = base.clone().add(new T.Vector3(0, 1.75 + climate.windSpeed * settings.wind / 1200, 0));
      head.addScaledVector(upwind, -.36 * fraction);
      beam(screen, base, head, .16 + settings.wind * (1 - settings.porosity / 110) * .006, 'shade', 'Porous wind baffle');
    }
  }
  if (settings.enclosure) {
    const { landing: [x, z], height } = landings.find((path) => path.tier === 'moderate') ?? landings[0];
    const cover = settings.enclosure / 100;
    const cold = Math.max(0, Math.min(1, (14 - climate.temperature) / 25));
    const vestibule = group(climateForms, 'Seasonal vestibule');
    const rim = (y, scale) => outline(28, (2 + cover * 4) * scale, (1.5 + cover * 2.7) * scale, height + y,
      { ox: x, oz: z, wave: .14, lift: cover * .55 });
    const level = .65 + cold * cover * 2.75;
    loft(vestibule, [rim(.08, 1), rim(level * .86, 1.04), rim(level + .35, .91)], 'clay', 'Folding thermal screen');
    loft(vestibule, [rim(level + .35, .91), rim(level + .70 + cold * cover * .5, .72)], 'edge', 'Shelter rim');
  }
}

function addBuildingFrame(root, type, build) {
  if (!build || build.system === 'off') return;
  const elements = {
    arena: ['Canopy'],
    casino: ['Cultural centre', 'Casino'],
    tower: ['West tower', 'East tower'],
    custom: ['Form'],
    imported: ['Imported form'],
  };
  const frame = group(root, 'Building load path');
  for (const item of elements[type]) {
    const volume = root.getObjectByName(item);
    if (!volume) continue;
    const bounds = new T.Box3().setFromObject(volume);
    const size = bounds.getSize(new T.Vector3());
    const center = bounds.getCenter(new T.Vector3());
    const structure = group(frame, item === 'Form' ? 'Massing' : item + ' supports');
    const footing = group(structure, 'Foundations');
    const height = Math.max(1, bounds.max.y - .6);
    const span = build.span;
    const thickness = build.column / 100;
    const count = Math.min(22, Math.max(4, Math.ceil((size.x + size.z) * 1.15 / span)));
    const roof = type === 'arena' ? Math.max(2, bounds.min.y + size.y * .42) : .5 + height * (type === 'tower' ? .28 : .55);
    for (let i = 0; i < count; i += 1) {
      const angle = i * tau / count;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const foot = new T.Vector3(center.x + dx * size.x * .35, -.78, center.z + dz * size.z * .35);
      const head = new T.Vector3(center.x + dx * size.x * (type === 'arena' ? .407 : .30),
        roof, center.z + dz * size.z * (type === 'arena' ? .407 : .30));
      beam(structure, foot, head, thickness, 'shade', 'Primary column');
      box(footing, foot.x, -.91, foot.z, thickness * 2.7, .41, thickness * 2.7, 'clay', 'Pad footing');
    }
    if (build.system === 'core' && type !== 'arena') {
      const coreHeight = height * (type === 'tower' ? .86 : .63);
      box(structure, center.x, coreHeight / 2 - .65, center.z, Math.max(.9, size.x * .18), coreHeight,
        Math.max(.9, size.z * .23), 'clay', 'Conceptual shear core');
    }
  }
}

export function measure(object) {
  return new T.Box3().setFromObject(object).getSize(new T.Vector3());
}

export function buildModel(iteration, imported, detailing) {
  iteration = { ...iteration, detailing };
  const root = new T.Group();
  root.name = 'Building';
  const research = { ...researchDefaults, ...iteration.research };
  const p = { ...iteration.params };
  if (iteration.preset !== 'imported') {
    p.fluidity = Math.max(0, Math.min(100, p.fluidity + (research.flow - researchDefaults.flow) * .65));
    if (iteration.preset === 'arena') p.aperture = Math.max(0, Math.min(100, (p.aperture ?? 56) + (research.threshold - researchDefaults.threshold) * .62));
  }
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
    const source = measure(imported);
    addSiteRoutes(root, 'imported', iteration, {
      width: Math.max(2, size.x), depth: Math.max(2, size.z), networkWidth: Math.max(2, source.x), networkDepth: Math.max(2, source.z),
    }, base);
    addClimateResponses(root, iteration);
    addBuildingFrame(root, 'imported', detailing);
    return root;
  }
  const fit = fitParcel(iteration.preset, p.width, p.depth);
  root.userData.parcelFit = fit;
  p.width = fit.width;
  p.depth = fit.depth;
  const assembly = group(root, 'Parcel assembly');
  assembly.rotation.y = -fit.angle;
  const base = groundConnection(assembly, p, iteration.grounding, iteration.preset);
  const form = group(assembly, 'Form');
  const build = { arena: stadium, casino, tower, custom: customMassing }[iteration.preset];
  const landings = build(form, p, base, iteration);
  if (landings) for (const point of Object.values(landings)) point.applyAxisAngle(new T.Vector3(0, 1, 0), -fit.angle);
  addSiteRoutes(root, iteration.preset, iteration, p, base, landings);
  const court = form.userData.courtyard;
  if (court) {
    const center = new T.Vector3(court.x, 0, court.z).applyAxisAngle(new T.Vector3(0, 1, 0), -fit.angle);
    root.userData.sitePlan.courtyard = { ...court, x: center.x, z: center.z };
  }
  root.userData.towerFit = form.userData.towerFit;
  root.userData.arenaFit = form.userData.arenaFit;
  root.userData.casinoFit = form.userData.casinoFit;
  addClimateResponses(root, iteration);
  root.userData.size = measure(form);
  if (iteration.preset !== 'tower') addBuildingFrame(root, iteration.preset, detailing);
  return root;
}

export function disposeModel(model) {
  if (!model) return;
  clearMaterialStudy(model);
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
