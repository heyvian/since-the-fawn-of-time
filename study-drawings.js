import { courtyardPrograms, linkForms, routeForms, routePatterns, sites, tiers, towerPrograms } from './connections.js';
import { climateAt, months } from './climate.js';
import { researchPrinciples } from './research.js';
import { drawSitePlan } from './connection-controls.js';

function annotationList(iteration, baseline) {
  const notes = [];
  const type = iteration.preset;
  const p = iteration.params;
  if (type === 'arena') notes.push(['Canopy and thresholds', `Roof sweep is ${p.gesture}% and entry porosity is ${p.aperture}%. Sweeping the canopy changes its crest. More porosity opens more concourse bays.`]);
  if (type === 'casino') notes.push(['Encounter bridges', `Bridge extension is ${p.gesture}%. Higher values pull the two venues farther apart and broaden the upper promenade.`]);
  if (type === 'tower') {
    for (const [key, label] of [['sky', 'Skybridges'], ['roof', 'Roof connection']]) {
      const { mode, count, level, width, tension, pressure, sag } = iteration.connections[key];
      if (mode === 'off') {
        notes.push([label, 'The tower volumes stay separate at this height.']);
        continue;
      }
      const position = key === 'sky'
        ? `${count} ${count === 1 ? 'span' : 'spans'} centered around ${level}% of the shorter tower’s height`
        : 'A span anchored to the inner edge of each roof';
      const material = ['fabric', 'bubble'].includes(mode)
        ? ` Tension ${tension}% resists inflation ${pressure}%. Sag ${sag}% lowers the edge cables.`
        : mode === 'shell' ? ' A constant curved section follows straight rulings.' : ' The straight truss carries the deck between the landings.';
      notes.push([label, `${position} in ${linkForms[mode].toLowerCase()} form, with a ${width} m deck.${material}`]);
    }
    notes.push(['Seasonal courtyard', `${courtyardPrograms[iteration.courtyard.use]} occupies a ${iteration.courtyard.area}% activity footprint beside the public passage.`]);
  }
  if (baseline && baseline !== iteration) {
    const delta = [];
    for (const [key, label] of [['width', 'width'], ['depth', 'depth'], ['height', 'height']]) {
      const value = p[key] - baseline.params[key];
      if (value) delta.push(`${value > 0 ? '+' : ''}${value}${type === 'imported' ? '%' : ' m'} ${label}`);
    }
    if (delta.length) notes.unshift([`Compared with ${baseline.name}`, delta.join(' · ')]);
  }
  for (const [tier, route] of Object.entries(iteration.routes)) {
    const trace = sites[iteration.site].traces[tier];
    const letter = tier === 'moderate' ? 'M' : tier[0].toUpperCase();
    const destination = towerPrograms[route.program] ?? trace.label;
    const summary = route.mode === 'off' ? 'The approach is disconnected in this iteration.'
      : `${route.width} m ${routeForms[route.mode].toLowerCase()} starts ${route.elevation} m relative to the site datum. ${routePatterns[route.pattern]} toward ${destination.toLowerCase()}.`;
    notes.push([`${letter} · ${tiers[tier].label} network — ${destination}`, summary]);
  }
  const values = iteration.climate;
  const climate = climateAt(values);
  if (values.shadows || values.shade || values.wind || values.enclosure) {
    const sun = climate.altitude < 0 ? 'Sun below the horizon' : `Sun ${Math.round(climate.altitude)}° above the horizon`;
    const interventions = [];
    if (values.shade) interventions.push(`canopy projection ${values.shade}% on the sun-facing approach`);
    if (values.wind) interventions.push(`windward baffles ${values.wind}% coverage`);
    if (values.enclosure) interventions.push(`seasonal enclosure ${values.enclosure}% with greater closure in colder months`);
    notes.push(['Climate response', `${months[values.month]} at ${values.hour}:00 MST. ${sun}. ${climate.temperature} °C monthly mean and wind most often from ${climate.windLabel}.${interventions.length ? ` Geometry responds with ${interventions.join(', ')}.` : ''}`]);
  }
  for (const [key, { label, effect }] of Object.entries(researchPrinciples)) {
    if (key === 'flow' && type === 'imported') continue;
    const setting = iteration.research[key];
    const before = baseline?.research[key];
    const change = baseline && baseline !== iteration && before !== setting ? ` (baseline ${before}%)` : '';
    notes.push([label, `${setting}%${change}. ${effect}`]);
  }
  return notes;
}

export function renderStudyDrawings(card, viewer, baseline) {
  const sheet = card.element.querySelector('.study-drawings');
  if (!sheet.open || !card.model) return;
  drawSitePlan(card.model.userData.sitePlan, sheet.querySelector('.drawing-plan'), true);
  const elevation = sheet.querySelector('.drawing-elevation');
  viewer?.draw(elevation, card.model, { azimuth: 0, elevation: .0001, zoom: 1 });
  const notes = sheet.querySelector('.drawing-notes');
  notes.replaceChildren();
  for (const [label, summary] of annotationList(card.iteration, baseline)) {
    const name = document.createElement('dt');
    name.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = summary;
    notes.append(name, detail);
  }
}
