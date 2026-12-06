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
  direct: 'Direct approach', wrap: 'Follow the clear perimeter', through: 'Check a public through-route', spiral: 'Sweep into the arrival',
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
  sky: { mode: 'rigid', count: 2, level: 36, spacing: 13, width: 4.8, sweep: 25, perimeter: 82, crown: 4, tension: 58, pressure: 40, sag: 25 },
  roof: { mode: 'off', width: 5.5, sweep: 33, perimeter: 86, crown: 5, tension: 66, pressure: 65, sag: 20 },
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
      moderate: { label: 'Upper casino entrance', points: [[.88, 1.06], [.70, .74], [.49, .51]], mode: 'terrace', width: 5, elevation: 2, sweep: 5 },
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
  ['perimeter', 'Perimeter continuity', 24, 98, '%'],
  ['sweep', 'Span sweep', -80, 80, '%'],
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
  if (key === 'sweep') return true;
  if (key === 'crown') return mode !== 'rigid';
  if (key === 'tension' || key === 'pressure' || key === 'sag') return ['fabric', 'bubble'].includes(mode);
  return true;
}

export function networkPort(trace, width, depth, opposite = false, datum = -.75) {
  if (trace.registered) return new T.Vector3(...(opposite ? trace.registered.exit : trace.registered.port));
  const [x, z] = opposite ? (trace.exit ?? trace.points[0].map((value) => -value)) : trace.points[0];
  return new T.Vector3(x * width * .5, datum + trace.elevation, z * depth * .5);
}
