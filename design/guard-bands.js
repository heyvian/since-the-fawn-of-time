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
  const top = samples.map((q) => q.clone().setY(q.y + 1.08 + faceWave(p, (q.x * .71 + q.z) / 28, q.y / 30, finish) * .16));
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

export function landingRailJoins(entry, width, side) {
  const ring = entry.deck.outer, count = ring.length;
  const at = (index) => ring[(index % count + count) % count];
  const across = Math.sign(side.dot(entry.tangent)) || 1;
  const result = [-1, 1].map((sign) => {
    const direction = sign * across;
    let reach = Math.max(.55, width / 2 - .14);
    let index = entry.index;
    for (let j = 0; j < count; j += 1) {
      const distance = horizontalDistance(at(index), at(index + direction));
      if (reach <= distance) {
        const t = reach / distance;
        const sector = (Math.min(index, index + direction) % count + count) % count;
        return { sign, index: index + direction * t, sector, point: at(index).clone().lerp(at(index + direction), t) };
      }
      reach -= distance;
      index += direction;
    }
    return null;
  });
  if (result.some((end) => !end || entry.deck.cut.includes(end.sector))) return null;
  const lo = Math.min(...result.map(({ index }) => index));
  const hi = Math.max(...result.map(({ index }) => index));
  if (entry.deck.cut.some((sector) => {
    const local = sector + Math.round((entry.index - sector) / count) * count;
    return local < hi && local + 1 > lo;
  })) return null;
  return result;
}

export function terraceRailStations(outer, cuts, entries) {
  const count = outer.length;
  const openings = entries.map(({ index, railJoins }) => ({ center: index, ends: railJoins,
    start: Math.min(...railJoins.map((q) => q.index)), end: Math.max(...railJoins.map((q) => q.index)) }));
  const nodes = [
    ...outer.map((point, index) => ({ point, index, join: false })),
    ...openings.flatMap(({ ends }) => ends.map(({ point, index }) => ({ point, index: (index % count + count) % count, join: true }))),
  ].sort((a, b) => a.index - b.index || Number(b.join) - Number(a.join))
    .filter((node, i, sorted) => i === 0 || node.index - sorted[i - 1].index > 1e-7);
  // Insert a break inside even an opening whose two rail joins fall in the same terrace segment.
  const gaps = openings.map(({ start, end }) => ({ point: outer[0], index: ((start + end) * .5 + count) % count, join: false }));
  return [...nodes, ...gaps].sort((a, b) => a.index - b.index).map((node) => {
    const { index, join } = node;
    const open = openings.some(({ center, start, end }) => {
      const along = index + Math.round((center - index) / count) * count;
      return along > start + 1e-6 && along < end - 1e-6;
    });
    return { ...node, available: !open && (join || (!cuts.includes(Math.floor(index)) && !cuts.includes((Math.floor(index) + count - 1) % count))) };
  });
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
