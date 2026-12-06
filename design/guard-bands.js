import { beam, buffer, group, horizontalDistance, mesh, point } from './geometry.js';
import { addCellField, faceWave, panelSpan } from './envelope.js';

export function guardBand(parent, samples, p, complete) {
  if (samples.length < 2) return;
  const host = group(parent, 'Façade-pattern guard');
  const fromCladding = p.claddingField && p.claddingField !== 'grid';
  const finish = fromCladding ? p.claddingField
    : p.glazingField && p.glazingField !== 'grid' ? p.glazingField : p.language === 'folded' ? 'warped' : 'voronoi';
  const glazingPanelSize = panelSpan({ fieldScale: 47, ...p }, fromCladding) * 100;
  const positions = [[], []], faces = [[], []];
  const top = samples.map((q, i) => q.clone().setY(q.y + 1.08 + faceWave(p, i / samples.length, q.y / 30, finish) * .16));
  const add = (shape, type) => {
    const offset = positions[type].length / 3;
    positions[type].push(...shape.flatMap((q) => q.toArray()));
    for (let i = 1; i < shape.length - 1; i += 1) faces[type].push(offset, offset + i, offset + i + 1);
  };
  for (let i = 0; i < samples.length - (complete ? 0 : 1); i += 1) {
    const j = (i + 1) % samples.length;
    const a = samples[i], b = samples[j];
    if (horizontalDistance(a, b) < .09) continue;
    const outward = point(b.z - a.z, 0, a.x - b.x).normalize();
    const sillA = a.clone().setY(a.y + .16), sillB = b.clone().setY(b.y + .16);
    const belowA = top[i].clone().setY(top[i].y - .058), belowB = top[j].clone().setY(top[j].y - .058);
    add([a, sillA, sillB, b], 0);
    addCellField([sillA, belowA, belowB, sillB], outward, finish,
      { glazingPanelSize, glazingStyle: 'full' }, i, false, add, () => true, .005);
    beam(host, top[i], top[j], .076, 'edge', 'Rolled guard cap', 6);
  }
  for (let i = 0; i < 2; i += 1) {
    if (faces[i].length) mesh(host, buffer(positions[i], faces[i]), i ? 'viewScreen' : 'edge',
      i ? 'Transparent guard infill' : 'Cellular railing screen');
  }
}

export function segmentedGuards(parent, ring, allowed, p, wrap = false) {
  const firstOpening = allowed.indexOf(false);
  if (wrap && firstOpening < 0) { guardBand(parent, ring, p, true); return; }
  const offset = wrap ? firstOpening + 1 : 0;
  let run = [];
  for (let i = 0; i < ring.length; i += 1) {
    const j = (offset + i) % ring.length;
    if (allowed[j]) run.push(ring[j]);
    else if (run.length) {
      guardBand(parent, run, p);
      run = [];
    }
  }
  guardBand(parent, run, p);
}
