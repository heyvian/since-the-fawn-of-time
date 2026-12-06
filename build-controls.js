import { crossingTypes, structuralSystems } from './build-study.js';
import { tiers } from './connections.js';
import { climateControls } from './climate.js';
import { researchPrinciples } from './research.js';
import { shellDescriptions, shellProfiles, shellSliders } from './shell-study.js';

export function renderBuildControls(host, iteration, slider, changed) {
  host.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = 'STRUCTURE AND CROSSINGS';
  const note = document.createElement('p');
  note.className = 'inspector-help';
  note.textContent = 'Trace the shell through its skin, ribs and bearings. The site tie-ins stay fixed.';
  host.append(heading, note);
  if (iteration.preset !== 'imported') {
    const field = document.createElement('label');
    field.className = 'form-field';
    field.textContent = 'Shell section';
    const select = document.createElement('select');
    select.id = 'build-shell-profile';
    for (const [key, label] of Object.entries(shellProfiles)) select.add(new Option(label, key));
    select.value = iteration.params.shellProfile;
    select.onchange = () => { iteration.params.shellProfile = select.value; changed(); };
    field.append(select);
    host.append(field, ...shellSliders.map((spec) => slider('build-shell', spec, iteration.params, changed)));
  }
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
  const operations = document.createElement('details');
  operations.className = 'inspector-item';
  const summary = document.createElement('summary');
  summary.textContent = 'Research and climate effects';
  operations.append(summary);
  for (const [key, { label, effect }] of Object.entries(researchPrinciples)) {
    const field = slider('build-research', [key, label, 0, 100, '%'], iteration.research, changed);
    field.title = effect;
    operations.append(field);
  }
  for (const spec of climateControls.filter(([key]) => ['shade', 'wind', 'sunRoute', 'windRoute'].includes(key))) {
    operations.append(slider('build-climate', spec, iteration.climate, changed));
  }
  host.append(operations);
  const readout = document.createElement('div');
  readout.id = 'build-readout';
  readout.className = 'build-readout';
  host.append(readout);
}

export function summariseBuildRoute(result) {
  const grade = (result.steepest * 100).toFixed(1);
  const overhead = result.clearance === null ? ''
    : ` ${result.clearance.toFixed(1)} m sampled overhead clearance${result.clearance < result.clearanceTarget ? ' · below target' : ''}.`;
  const lining = result.headroom === null ? '' : ` · Lining headroom ${result.headroom.toFixed(1)} m`;
  const decision = result.requestedCrossing === 'tunnel' && result.crossing !== 'tunnel'
    ? ' Required tunnel cover did not fit, so the surface connection remains.' : '';
  const bearings = result.bearings?.count ? ` ${result.bearings.count} clear bearing stations.` : '';
  const span = result.bearings?.skipped ? ` ${result.bearings.skipped} proposed bearing locations need a longer span or a different support.` : '';
  return `${Math.round(result.length)} m run · Max sampled grade ${grade}%${lining}.${overhead}${decision}${bearings}${span}`;
}

export function renderBuildReadout(data) {
  const host = document.querySelector('#build-readout');
  if (!host) return;
  host.replaceChildren();
  if (data?.shellStudy) {
    const { preset, profile, gauge } = data.shellStudy;
    const detail = document.createElement('p');
    const title = document.createElement('strong');
    title.textContent = `${shellProfiles[profile]} · ${Math.round(gauge * 100)} cm base skin study`;
    detail.append(title, shellDescriptions[preset]);
    host.append(detail);
  }
  for (const result of data?.buildMeasurements ?? []) {
    const detail = document.createElement('p');
    const title = document.createElement('strong');
    title.textContent = `${tiers[result.tier].label} · ${crossingTypes[result.crossing]}`;
    detail.append(title, summariseBuildRoute(result));
    host.append(detail);
  }
}
