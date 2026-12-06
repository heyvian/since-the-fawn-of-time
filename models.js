import * as T from './vendor/three.js';

export const presets = {
  arena: {
    name: 'Stadium / Arena', caption: 'Threshold / Carve', icon: 'arena', ground: 'cut',
    note: 'Carved entries open the concourse between the approach and the bowl.',
    defaults: { width: 132, depth: 106, height: 28, gesture: 54, aperture: 56, fluidity: 77, ground: 30 },
  },
  casino: {
    name: 'Cultural Centre / Casino', caption: 'Encounter / Extend', icon: 'casino', ground: 'through',
    note: 'An upper promenade and a lower link join the two venues above a public walk.',
    defaults: { width: 124, depth: 68, height: 37, gesture: 72, fluidity: 58, ground: 44 },
  },
  tower: {
    name: 'Mixed-Use High-Rise', caption: 'Adaptation / Flow', icon: 'tower', ground: 'landform',
    note: 'Twin towers rise from a layered podium. Elevated paths reach its public terraces.',
    defaults: { width: 82, depth: 46, height: 122, gesture: 62, fluidity: 88, ground: 58 },
  },
};

export const importedDefaults = { width: 100, depth: 100, height: 100, gesture: 0, ground: 24 };
export const parameterSpecs = {
  arena: [
    ['width', 'Overall width', 70, 210, 'm'], ['depth', 'Bowl depth', 55, 160, 'm'],
    ['height', 'Canopy height', 14, 64, 'm'], ['gesture', 'Roof sweep', 0, 100, '%'],
    ['aperture', 'Entry porosity', 0, 100, '%'],
  ],
  casino: [
    ['width', 'Overall width', 55, 180, 'm'], ['depth', 'Podium depth', 40, 125, 'm'],
    ['height', 'Overall height', 16, 78, 'm'], ['gesture', 'Bridge extension', 0, 100, '%'],
  ],
  tower: [
    ['width', 'Overall width', 36, 132, 'm'], ['depth', 'Podium depth', 24, 88, 'm'],
    ['height', 'Overall height', 55, 240, 'm'], ['gesture', 'Podium-to-tower flow', 0, 100, '%'],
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
  const portals = group(envelope, 'Entrance thresholds');
  const openness = (p.aperture ?? presets.arena.defaults.aperture) / 100;
  const directions = [.35, 2.32, 4.38];
  const distance = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const gap = .10 + openness * .37;
  const isOpening = (index) => directions.some((angle) => distance((index + .5) * tau / count, angle) < gap);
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
  for (const angle of directions) {
    const axis = new T.Vector3(Math.cos(angle) * p.width * .45, 0, Math.sin(angle) * p.depth * .45);
    const inside = axis.clone().multiplyScalar(.76);
    const outside = axis.clone().multiplyScalar(1.28);
    inside.y = base + .20;
    outside.y = -.52;
    const center = inside.clone().lerp(outside, .5);
    const ramp = box(portals, center.x, center.y, center.z, Math.min(p.width, p.depth) * (.08 + openness * .08),
      .65, inside.distanceTo(outside), 'path', 'Carved entry approach');
    ramp.lookAt(outside);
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
}

function casino(root, p, base) {
  const envelope = group(root, 'Cultural centre and casino');
  const links = group(root, 'Encounter bridges');
  const fluidity = p.fluidity / 100;
  const reach = p.gesture / 100;
  const count = fluidity < .34 ? 12 : fluidity < .62 ? 28 : 52;
  const h = Math.max(6, p.height - base);

  function venue(name, side, height, tiers) {
    const body = group(envelope, name);
    const terraces = group(body, 'Folded envelopes');
    const windows = group(body, 'Glazing and fins');
    const crown = group(body, 'Roof');
    const cx = side * p.width * (.24 + reach * .05);
    const cz = -side * p.depth * .12;
    const radius = p.width * (side < 0 ? .235 : .204);
    const depth = p.depth * (side < 0 ? .39 : .33);
    const profile = (tier, scale, y, lift) => outline(count, radius * scale, depth * scale, base + height * y, {
      ox: cx + side * tier * p.width * reach * .019, oz: cz - tier * p.depth * .026,
      fluidity, wave: .16 + reach * .13, twist: tier * reach * side * -.17, lift: height * lift,
    });
    for (let i = 0; i < tiers; i += 1) {
      const scale = 1 - i * .11;
      const t = i / tiers;
      const step = 1 / tiers;
      const windowLow = profile(i, .91 * scale, t + .18 * step, .05);
      const windowHigh = profile(i, .76 * scale, t + .67 * step, .073);
      const band = profile(i, scale, t + .93 * step, .069);
      const soffit = profile(i, .83 * scale, t + .70 * step, .066);
      loft(terraces, [profile(i, .89 * scale, t, .034), profile(i, scale, t + .13 * step, .043), windowLow], 'clay', 'Sloped plinth');
      loft(windows, [windowLow, windowHigh], 'glass', 'Recessed windows');
      loft(terraces, [windowHigh, soffit, band], 'edge', 'Folded terrace ribbon');
      if (i === tiers - 1) {
        loft(crown, [band, profile(i, scale * .80, .996, .075), profile(i, scale * .44, .985, .043)], 'edge', 'Open roof rim');
        loft(crown, [profile(i, scale * .44, .985, .043), profile(i, scale * .42, .91, .036)], 'shade', 'Roof court wall');
        loft(crown, [profile(i, scale * .44, .90, .028), profile(i, scale * .44, .91, .028)], 'path', 'Roof court', true);
      }
      for (let j = 0; j < count; j += count > 28 ? 2 : 1) {
        beam(windows, windowLow[j], windowHigh[(j + 1) % count], p.width * .003, 'shade', 'Splayed fin');
      }
    }
    return { x: cx, z: cz, height, radius };
  }

  const hall = venue('Cultural centre', -1, h, 3);
  const casino = venue('Casino', 1, h * (.44 + .18 * reach), 2);
  const origin = (venue, offset, level) => new T.Vector3(venue.x + offset, base + venue.height * level, venue.z);
  const upper = group(links, 'Upper public promenade');
  const lower = group(links, 'Lower interior link');
  ribbonLink(upper, origin(hall, hall.radius * .54, .66), origin(casino, -casino.radius * .25, .96),
    p.depth * (.102 + .088 * reach), p.depth * .14 * reach, 'Roof-to-roof connection', fluidity);
  ribbonLink(lower, origin(hall, hall.radius * .77, .32), origin(casino, -casino.radius * .76, .38),
    p.depth * (.063 + .04 * reach), -p.depth * .034, 'Interior link', fluidity);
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

function tower(root, p, base) {
  const podium = group(root, 'Public podium');
  const terraces = group(podium, 'Courtyard terraces');
  const circulation = group(podium, 'Elevated pathways');
  const shafts = group(root, 'Twin towers');
  const fluidity = p.fluidity / 100;
  const flow = p.gesture / 100;
  const count = fluidity < .34 ? 12 : fluidity < .62 ? 24 : 40;
  const h = p.height - base;
  const scale = Math.min(p.width, p.depth);
  const plinth = scale * (.16 + flow * .14);
  const profile = (size, y) => outline(count, p.width * .54 * size, p.depth * .51 * size, base + y,
    { fluidity, wave: .16, twist: .14, lift: plinth * .15 });
  const courts = group(podium, 'Courtyard');
  loft(courts, [profile(.65, 0), profile(.65, .75)], 'green', 'Public court', true);
  for (let level = 0; level < 3; level += 1) {
    const shrink = 1 - level * .078;
    const height = plinth * (level + 1) / 3;
    const outer = profile(shrink, height);
    const inner = profile(.54 + level * .038, height);
    const wall = profile(shrink * .94, height - plinth * .25);
    const soffit = profile(.55 + level * .037, height - plinth * .19);
    loft(terraces, [wall, outer, inner, soffit, wall], level % 2 ? 'clay' : 'edge', 'Layered public terrace');
  }
  const reach = p.width * (.63 + flow * .12);
  ribbonLink(circulation, new T.Vector3(-reach, base + plinth * .55, p.depth * .22),
    new T.Vector3(-p.width * .27, base + plinth * .66, p.depth * .17), scale * .12, scale * flow * .17, 'Lower terrace arrival', fluidity);
  ribbonLink(circulation, new T.Vector3(reach, base + plinth * .95, -p.depth * .27),
    new T.Vector3(p.width * .22, base + plinth, -p.depth * .13), scale * .115, -scale * .12, 'Upper podium arrival', fluidity);

  for (const side of [-1, 1]) {
    const shaft = group(shafts, side < 0 ? 'West tower' : 'East tower');
    const slabs = group(shaft, 'Floor plates');
    const skin = group(shaft, 'Glazed envelope');
    const ribs = group(shaft, 'Continuous ribs');
    const top = group(shaft, 'Crown');
    const high = side > 0 ? h : h * (.65 + .12 * flow);
    const floors = Math.max(12, Math.round((high - plinth * .36) / 3.9));
    const pillar = (t, scale, offset = 0) => {
      const sail = (1 - .38 * t) + (1 - t) ** 3 * (.18 + .6 * flow);
      const lean = side * (p.width * .26 + flow * p.width * (.16 * Math.sin(t * Math.PI * .5) - .10 * (1 - t) ** 3));
      return outline(count, p.width * .143 * sail * scale, p.depth * .31 * sail * scale,
        base + plinth * .36 + (high - plinth * .36) * t + offset, {
          fluidity, wave: .12, ox: lean, oz: side * p.depth * (.10 + .14 * t),
          twist: side * (.12 + .29 * flow * t), lift: (1 - .54 * t) * flow * .94 + t ** 3 * high * .026,
        });
    };
    const facade = [];
    for (let f = 0; f <= floors; f += 1) {
      const t = f / floors;
      facade.push(pillar(t, .9));
      if (f < floors) loft(slabs, [pillar(t, 1), pillar(t, .99, .38)], 'edge', 'Balcony slab', true);
    }
    loft(skin, facade, 'glass', 'Continuous glazing');
    for (let j = 0; j < count; j += count > 24 ? 4 : 2) {
      for (let f = 0; f < floors; f += 4) {
        const end = Math.min(f + 4, floors);
        beam(ribs, facade[f][j], facade[end][j], p.width * .006, 'shade', 'Rising mullion');
      }
    }
    loft(top, [pillar(1 - 1 / floors, .88), pillar(1, 1.02), pillar(1, .76, .8)], 'clay', 'Sloping crown', true);
  }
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
