import * as T from './vendor/three.js';

export const linkForms = {
  off: 'None',
  rigid: 'Rigid truss',
  shell: 'Developable shell',
  fabric: 'Tensioned fabric',
  bubble: 'Inflated membrane',
};
export const routeForms = {
  ramp: 'Continuous ramp',
  terrace: 'Terraced approach',
  bridge: 'Elevated deck',
  fabric: 'Fabric-covered walk',
};
export const routePatterns = {
  direct: 'Direct approach', wrap: 'Follow the building edge', through: 'Pull through the site', spiral: 'Spiral approach',
};
export const towerPrograms = {
  commercial: 'Commercial podium', amenities: 'Shared amenities', residential: 'Residential lobby',
};
export const courtyardPrograms = {
  terrace: 'Flexible public terrace', pool: 'Summer swimming pool', rink: 'Winter ice rink', garden: 'Shared garden',
};
export const linkLabels = { sky: 'Skybridges', roof: 'Roof connection' };
export const tiers = {
  high: { label: 'High', color: '#5479ab' },
  moderate: { label: 'Moderate', color: '#459b9f' },
  low: { label: 'Low', color: '#91aca0' },
};

export const towerLinkDefaults = {
  sky: { mode: 'rigid', count: 1, level: 49, spacing: 13, width: 5, sweep: 0, crown: 4, tension: 58, pressure: 40, sag: 25 },
  roof: { mode: 'off', width: 6, sweep: 12, crown: 5, tension: 66, pressure: 65, sag: 20 },
};

// Schematic paths traced from the highlighted plan insets (pp. 5–7, 12–14).
// X points right in the source plan and Z points down. Each trace terminates
// near an architectural landing that the building model supplies.
export const sites = {
  arena: {
    name: 'Arena parcel · main concourse', source: 'Studio III · Arena plan',
    traces: {
      high: { label: 'Event concourse', points: [[1.24, -.36], [1.03, .02], [.80, .42]], mode: 'ramp', width: 10, elevation: 3, sweep: 4 },
      moderate: { label: 'North arrival', points: [[-.39, -1.18], [-.77, -.94], [-.80, -.49]], mode: 'terrace', width: 6, elevation: 1, sweep: -8 },
      low: { label: 'Local bowl entry', points: [[-.90, .84], [-.66, .68], [-.39, .50]], mode: 'ramp', width: 3, elevation: 0, sweep: 5 },
    },
  },
  casino: {
    name: 'Cultural centre parcel · crossing', source: 'Studio III · Cultural centre plan',
    traces: {
      high: { label: 'Main promenade', points: [[-.98, -.92], [-.78, -.67], [-.48, -.56]], mode: 'bridge', width: 8, elevation: 6, sweep: -6 },
      moderate: { label: 'Casino approach', points: [[.88, 1.06], [.70, .74], [.49, .51]], mode: 'terrace', width: 5, elevation: 2, sweep: 5 },
      low: { label: 'Public passage', points: [[.17, -1.20], [.10, -.93], [-.04, -.71]], mode: 'ramp', pattern: 'through', width: 3, elevation: 0, sweep: -2 },
    },
  },
  tower: {
    name: 'High-rise parcel · podium junction', source: 'Studio III · High-rise plan',
    traces: {
      high: { label: 'Upper podium arrival', points: [[1.24, .10], [.99, -.10], [.76, -.23]], mode: 'bridge', pattern: 'spiral', program: 'commercial', width: 7, elevation: 8, sweep: 6 },
      moderate: { label: 'Lower terrace arrival', points: [[-1.18, .71], [-.97, .48], [-.72, .23]], mode: 'ramp', pattern: 'wrap', program: 'amenities', width: 5, elevation: 4, sweep: -5 },
      low: { label: 'Neighborhood court', points: [[.26, -.98], [.07, -.76], [-.11, -.47]], mode: 'terrace', pattern: 'through', program: 'residential', width: 3, elevation: 0, sweep: 7 },
    },
  },
  junction: {
    name: 'Study site · three-way junction',
    traces: {
      high: { label: 'Main street', points: [[1.14, .13], [.84, .18], [.59, .04]], mode: 'ramp', width: 7, elevation: 2, sweep: 3 },
      moderate: { label: 'Cross street', points: [[-.79, 1.07], [-.67, .86], [-.38, .61]], mode: 'terrace', width: 4, elevation: 1, sweep: -3 },
      low: { label: 'Side lane', points: [[-.24, -.99], [-.11, -.77], [-.16, -.54]], mode: 'ramp', width: 2, elevation: 0, sweep: 5 },
    },
  },
  garden: {
    name: 'Study site · garden edge',
    traces: {
      high: { label: 'Park promenade', points: [[-.77, 1.14], [-.54, .88], [-.24, .57]], mode: 'ramp', width: 6, elevation: 2, sweep: 3 },
      moderate: { label: 'Garden terrace', points: [[1.08, -.61], [.80, -.46], [.65, -.17]], mode: 'terrace', width: 4, elevation: 1, sweep: -5 },
      low: { label: 'Garden walk', points: [[-.81, -.84], [-.56, -.59], [-.38, -.36]], mode: 'ramp', width: 2, elevation: 0, sweep: 2 },
    },
  },
};

export function routeDefaults(site) {
  return Object.fromEntries(Object.entries(sites[site].traces).map(([tier, trace]) => [tier, {
    mode: trace.mode, pattern: trace.pattern ?? 'direct', program: trace.program, turn: 45,
    width: trace.width, elevation: trace.elevation, gradeBias: 0, sweep: trace.sweep, bearing: 0,
    crown: 3, tension: 60, pressure: 28, sag: 25,
  }]));
}

export const skySettings = [
  ['count', 'Bridge count', 1, 3, ''],
  ['level', 'Level on shorter tower', 24, 83, '%'],
  ['spacing', 'Vertical spacing', 8, 32, '%'],
];
export const shapeSettings = [
  ['width', 'Deck width', 2, 14, 'm'],
  ['sweep', 'Span sweep', -35, 35, '%'],
  ['crown', 'Canopy crown', 1, 12, 'm'],
  ['tension', 'Fabric tension', 0, 100, '%'],
  ['pressure', 'Inflation', 0, 100, '%'],
  ['sag', 'Cable sag', 0, 100, '%'],
];
export const approachSettings = [
  ['width', 'Path width', 2, 16, 'm'],
  ['gradeBias', 'Interior grade bias', -8, 8, 'm'],
  ['bearing', 'Approach rotation', -35, 35, '°'],
  ['sweep', 'Approach sweep', -35, 35, '%'],
  ['turn', 'Orbit around building', -100, 100, '%'],
];

export function showShapeSetting(mode, key) {
  if (key === 'sweep') return !['rigid', 'shell'].includes(mode);
  if (key === 'crown') return mode !== 'rigid';
  if (key === 'tension' || key === 'pressure' || key === 'sag') return ['fabric', 'bubble'].includes(mode);
  return true;
}

export function frameBetween(start, end) {
  const side = new T.Vector3(start.z - end.z, 0, end.x - start.x).normalize();
  return { side, span: start.distanceTo(end) };
}

export function networkPort(trace, width, depth, opposite = false, datum = -.75) {
  if (trace.registered) return new T.Vector3(...(opposite ? trace.registered.exit : trace.registered.port));
  const [x, z] = opposite ? (trace.exit ?? trace.points[0].map((value) => -value)) : trace.points[0];
  return new T.Vector3(x * width * .5, datum + trace.elevation, z * depth * .5);
}

export function routeCenters(trace, settings, width, depth, landing, datum = -.75) {
  const angle = settings.bearing * Math.PI / 180;
  const port = networkPort(trace, width, depth, false, datum);
  const level = port.y;
  const stations = trace.points.map(([x, z], index) => {
    if (!index) return port.clone();
    const inward = index === 1 ? .84 : .65;
    const px = trace.registered ? port.x * inward : x * width * .5;
    const pz = trace.registered ? port.z * inward : z * depth * .5;
    const turn = angle * (index - 1) * .65;
    return new T.Vector3(px * Math.cos(turn) - pz * Math.sin(turn), level,
      px * Math.sin(turn) + pz * Math.cos(turn));
  });
  const bend = frameBetween(stations[0], landing).side.multiplyScalar(settings.sweep * Math.min(width, depth) / 160);
  const approach = stations[2];
  if (settings.pattern === 'wrap' || settings.pattern === 'spiral') {
    const angle = Math.atan2(approach.z / depth, approach.x / width);
    const orbit = settings.turn / 100 * Math.PI * (settings.pattern === 'spiral' ? 1.7 : .80);
    const radius = Math.hypot(approach.x / width, approach.z / depth);
    for (let index = 1; index <= 7; index += 1) {
      const fraction = index / 7;
      const at = angle + orbit * fraction;
      const r = radius * (1 - fraction * (settings.pattern === 'spiral' ? .24 : .08));
      stations.push(new T.Vector3(Math.cos(at) * width * r, level, Math.sin(at) * depth * r));
    }
  }
  function approachTo(target) {
    const curve = new T.CatmullRomCurve3([...stations, target.clone()]);
    return Array.from({ length: 33 }, (_, i) => {
      const t = i / 32;
      const point = curve.getPoint(t).addScaledVector(bend, Math.sin(Math.PI * t));
      const grade = t * t * (3 - 2 * t);
      const step = Math.floor(t * 8) / 8 + Math.max(0, (t * 8 % 1) - .55) / .45 / 8;
      point.y = level + (target.y - level) * (settings.mode === 'terrace' ? step : grade)
        + Math.sin(Math.PI * t) ** 2 * settings.gradeBias * .65;
      return point;
    });
  }
  const entry = approachTo(landing);
  if (settings.pattern !== 'through') return entry;
  const exit = networkPort(trace, width, depth, true, datum);
  const passage = new T.CatmullRomCurve3([landing.clone(), new T.Vector3(0, landing.y, 0), exit]);
  for (let i = 1; i <= 22; i += 1) {
    const t = i / 22;
    const point = passage.getPoint(t);
    point.y = landing.y + (exit.y - landing.y) * t * t * (3 - 2 * t);
    entry.push(point);
  }
  return entry;
}

function meshGrid(points, rows, columns, reverse = false) {
  const indices = [];
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < columns; j += 1) {
      const a = i * (columns + 1) + j;
      const b = a + columns + 1;
      indices.push(...(reverse ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1]));
    }
  }
  const result = new T.BufferGeometry();
  result.setAttribute('position', new T.Float32BufferAttribute(points.flatMap((point) => point.toArray()), 3));
  result.setIndex(indices);
  result.computeVertexNormals();
  return result;
}

export function linkCenters(start, end, settings) {
  const { side, span } = frameBetween(start, end);
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const bend = ['rigid', 'shell'].includes(settings.mode) ? 0 : settings.sweep * span / 340;
    return start.clone().lerp(end, t).addScaledVector(side, bend * Math.sin(Math.PI * t));
  });
}

export function rowSides(centers, row) {
  return frameBetween(centers[Math.max(0, row - 1)], centers[Math.min(centers.length - 1, row + 1)]).side;
}

export function canopyMeshes(centers, settings) {
  const { mode, width, crown, tension, pressure, sag } = settings;
  const rows = centers.length - 1;
  const columns = 12;
  const tautness = tension / 100;
  const press = pressure / 100;
  const fabric = mode === 'fabric' || mode === 'bubble';
  const baseHeight = 2.7 + crown * .12;
  const spacing = columns + 1;
  const heights = Array.from({ length: (rows + 1) * spacing }, (_, index) => {
    const u = Math.floor(index / spacing) / rows;
    const v = (index % spacing) / columns;
    const arch = fabric && mode === 'fabric' ? Math.sin(v * Math.PI) : 1 - (2 * v - 1) ** 2;
    const cable = fabric ? (sag / 100) * (1.35 - tautness * .9) * Math.sin(Math.PI * u) : 0;
    return baseHeight + crown * arch * (mode === 'bubble' ? .28 : .56) - cable;
  });
  const boundary = (index) => index < spacing || index >= rows * spacing || index % spacing === 0 || index % spacing === columns;
  // A deterministic height-field relaxation with pinned boundary cables. Tension
  // weights the membrane's resistance to pressure. This is a form study model.
  let surface = heights;
  if (fabric) {
    const load = crown * press * (.018 - .014 * tautness) * (mode === 'bubble' ? 1.35 : 1);
    for (let i = 0; i < 90; i += 1) {
      surface = surface.map((height, index) => boundary(index) ? height :
        (surface[index - 1] + surface[index + 1] + surface[index - spacing] + surface[index + spacing]) * .25 + load);
    }
  }
  function points(lower) {
    return surface.map((height, index) => {
      const row = Math.floor(index / spacing);
      const side = mode === 'shell' ? rowSides(centers, 0) : rowSides(centers, row);
      const v = (index % spacing) / columns;
      const point = centers[row].clone().addScaledVector(side, width * (v - .5));
      const belly = Math.sin(Math.PI * row / rows) * Math.sin(Math.PI * v);
      point.y += lower && !boundary(index) ? Math.max(2.25, heights[index] - belly * press * .8) : height;
      return point;
    });
  }
  const upper = points(false);
  const result = [{ geometry: meshGrid(upper, rows, columns), name: mode === 'shell' ? 'Developable shell' : 'Upper membrane' }];
  if (mode === 'bubble') result.push({ geometry: meshGrid(points(true), rows, columns, true), name: 'Lower membrane' });
  return {
    panels: result,
    cables: [[...Array(rows + 1)].map((_, i) => upper[i * spacing]), [...Array(rows + 1)].map((_, i) => upper[i * spacing + columns])],
  };
}
