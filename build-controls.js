import { crossingTypes, structuralSystems } from './build-study.js';
import { tiers } from './connections.js';

export function renderBuildControls(host, iteration, slider, changed) {
  host.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = 'STRUCTURE AND CROSSINGS';
  const note = document.createElement('p');
  note.className = 'inspector-help';
  note.textContent = 'The site tie-ins stay fixed. Grades and clearances are schematic checks.';
  host.append(heading, note);
  const frame = document.createElement('label');
  frame.className = 'form-field';
  frame.textContent = 'Building load path';
  const system = document.createElement('select');
  system.id = 'build-system';
  for (const [key, label] of Object.entries(structuralSystems)) system.add(new Option(label, key));
  system.value = iteration.build.system;
  system.onchange = () => { iteration.build.system = system.value; changed(); };
  frame.append(system);
  host.append(frame);
  for (const spec of [
    ['span', 'Target support spacing', 4, 30, 'm'],
    ['column', 'Column size', 40, 220, 'cm'],
    ['depth', 'Deck thickness', 30, 220, 'cm'],
    ['headroom', 'Minimum headroom', 24, 70, 'dm'],
    ['cover', 'Target tunnel cover', 5, 35, 'dm'],
  ]) host.append(slider('build', spec, iteration.build, changed));
  for (const [key, { label }] of Object.entries(tiers)) {
    const field = document.createElement('label');
    field.className = 'form-field';
    field.textContent = `${label} route crossing`;
    const select = document.createElement('select');
    select.id = `crossing-${key}`;
    for (const [type, title] of Object.entries(crossingTypes)) select.add(new Option(title, type));
    select.value = iteration.build.crossings[key];
    select.onchange = () => {
      iteration.build.crossings[key] = select.value;
      changed();
    };
    field.append(select);
    host.append(field);
  }
  const readout = document.createElement('div');
  readout.id = 'build-readout';
  readout.className = 'build-readout';
  host.append(readout);
}

export function summariseBuildRoute(result) {
  const grade = Math.round(result.steepest * 100);
  const overhead = result.occupied ? 'Possible overlap with massing'
    : result.clearance === null ? 'Open above in the sampled massing'
      : `${result.clearance.toFixed(1)} m sampled overhead clearance`;
  const lining = result.headroom === null ? '' : ` · Lining headroom ${result.headroom.toFixed(1)} m`;
  const decision = result.requestedCrossing === 'tunnel' && result.crossing !== 'tunnel'
    ? ' Required tunnel cover did not fit, so the surface connection remains.' : '';
  return `${Math.round(result.length)} m run · Max sampled grade ${grade}%${lining}. ${overhead}.${decision}`;
}

export function renderBuildReadout(results) {
  const host = document.querySelector('#build-readout');
  if (!host) return;
  host.replaceChildren();
  for (const result of results ?? []) {
    const detail = document.createElement('p');
    const title = document.createElement('strong');
    title.textContent = `${tiers[result.tier].label} · ${crossingTypes[result.crossing]}`;
    detail.append(title, summariseBuildRoute(result));
    host.append(detail);
  }
}
