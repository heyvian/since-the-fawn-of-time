import { courtyardPrograms, linkForms, routeForms, routePatterns, sites, tiers, towerPrograms } from './connections.js';
import { climateAt, months } from './climate.js';
import { researchPrinciples } from './research.js';
import { Box3, Vector3 } from './vendor/three.js';
import { currentMaterialStudy, finishCatalog, zones } from './materials.js';
import { download } from './export.js';
import { summariseBuildRoute } from './build-controls.js';
import { crossingTypes, structuralSystems } from './build-study.js';

function annotationList(iteration, baseline, mode, model) {
  const notes = [];
  const type = iteration.preset;
  const p = iteration.params;
  const { parcelFit, towerFit, arenaFit, casinoFit } = model.userData;
  if (parcelFit?.parcel) {
    const parcel = parcelFit.parcel.map(Math.round).join(' × ');
    notes.push(['Registered scale', `The highlighted plan parcel measures about ${parcel} m. The fit uses a ${parcelFit.setback} m study setback and gives a ${Math.round(parcelFit.width)} × ${Math.round(parcelFit.depth)} m design envelope.`]);
  }
  if (arenaFit) notes.push(['Seating fit', `${arenaFit.rows} of ${arenaFit.requested} requested rows fit between the field aisle, entry openings, and the canopy. Estimated ${arenaFit.seats.toLocaleString()} places at ${arenaFit.seatWidth} m per seat, before detailed aisle and egress checks.`]);
  if (casinoFit) {
    notes.push(['Shared venue levels', `Cultural centre and casino use a ${casinoFit.pitch.toFixed(1)} m floor grid. Upper and lower links meet fitted landings at common levels.`]);
    for (const span of casinoFit.spans) notes.push([span.kind, `Level ${span.index} · ${span.openSpan.toFixed(1)} m clear span · ${span.width.toFixed(1)} m fitted deck.`]);
  }
  if (towerFit) {
    notes.push(['Common tower floor grid', `${towerFit.floors.join(' / ')} upper levels on a ${towerFit.pitch.toFixed(1)} m floor-to-floor grid. ${towerFit.podiumLevels} public podium levels share a lift and connecting galleries.`]);
    const count = towerFit.spans.filter(({type}) => type === 'sky').length;
    if (count < towerFit.requested) notes.push(['Bridge fit limit', `${count} of ${towerFit.requested} skybridges fit after reserving the podium, roof landing, and vertical room for the chosen canopy.`]);
    for (const bridge of towerFit.spans) notes.push([
      bridge.type === 'roof' ? 'Roof transfer' : `Fitted skybridge · level ${bridge.floor}`,
      `${bridge.openSpan.toFixed(1)} m clear span between rim bearings at +${bridge.elevation.toFixed(1)} m. ${bridge.width.toFixed(1)} m fitted deck.${bridge.type === 'roof' ? ' A level deck leaves the shorter roof, then an internal lift reaches the higher roof.' : ''}`,
    ]);
  }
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
      : `${route.width} m ${routeForms[route.mode].toLowerCase()} keeps its network tie-in fixed. Interior grade bias ${route.gradeBias ?? 0} m. ${routePatterns[route.pattern]} toward ${destination.toLowerCase()}.`;
    notes.push([`${letter} · ${tiers[tier].label} network — ${destination}`, summary]);
  }
  const values = iteration.climate;
  const climate = climateAt(values);
  if (values.shadows || values.shade || values.glazing || values.wind || values.enclosure || values.sunRoute || values.windRoute) {
    const sun = climate.altitude < 0 ? 'Sun below the horizon' : `Sun ${Math.round(climate.altitude)}° above the horizon`;
    const interventions = [];
    if (values.shade) interventions.push(`canopy projection ${values.shade}% on the sun-facing approach`);
    if (values.glazing) interventions.push(`sun-facing glazing louvers at ${values.glazing}% depth`);
    if (values.wind) interventions.push(`windward baffles ${values.wind}% coverage and ${values.porosity}% openness`);
    if (values.sunRoute) interventions.push(`path curvature ${Math.abs(values.sunRoute)}% toward ${values.sunRoute > 0 ? 'sun' : 'shade'}`);
    if (values.windRoute) interventions.push(`path curvature ${Math.abs(values.windRoute)}% toward the ${values.windRoute > 0 ? 'leeward' : 'windward'} side`);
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
  if (mode !== 'design') {
    const study = currentMaterialStudy(iteration);
    if (study) notes.unshift([study.name, Object.entries(study.zones).map(([zone, finish]) => `${zones[zone]} · ${finishCatalog[finish].label}`).join(' / ') + `. Weathering ${study.weathering}%.`]);
  }
  for (const result of model.userData.buildMeasurements ?? []) {
    const connection = `${result.sourceElevation.toFixed(1)} m fixed deck tie-in${result.exitElevation === undefined ? '' : ` → ${result.exitElevation.toFixed(1)} m fixed outlet`}`;
    notes.push([`${tiers[result.tier].label} route · ${crossingTypes[result.crossing]}`, `${connection}. ${summariseBuildRoute(result)}`]);
  }
  if (mode === 'build') {
    if (iteration.build.system !== 'off') notes.push(['Building load path',
      `${structuralSystems[iteration.build.system]} with ${iteration.build.column} cm conceptual columns, ${iteration.build.span} m target support spacing, and ${iteration.build.depth} cm route deck thickness.`]);

  }
  return notes;
}

const views = {
  plan: { title: 'Site plan', azimuth: 0, elevation: Math.PI / 2 - .0001, zoom: .94 },
  elevation: { title: 'South elevation', azimuth: 0, elevation: 0, zoom: .94 },
  section: { title: 'Section A–A', azimuth: 0, elevation: 0, zoom: .94 },
  axo: { title: 'South-east axonometric', azimuth: .68, elevation: .61, zoom: .94 },
};
const elevations = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
function drawingView(kind, direction) {
  if (kind !== 'elevation') return views[kind];
  return { ...views.elevation, title: `${direction[0].toUpperCase()}${direction.slice(1)} elevation`, azimuth: elevations[direction] };
}
const exportWidth = 3600;
const exportHeight = 2400;

function linesFor(text, width, context) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && context.measureText(`${line} ${word}`).width > width) {
      lines.push(line);
      line = word;
    } else line += (line ? ' ' : '') + word;
  }
  if (line) lines.push(line);
  return lines;
}

function drawingLabels(model, type, cut) {
  const markers = [];
  if (type !== 'section') {
    for (const { tier, points, mode, program, height } of model.userData.sitePlan.paths) {
      if (mode === 'off') continue;
      const [x, z] = points[Math.min(5, points.length - 1)];
      markers.push({ at: [x, type === 'plan' ? 0 : height * .55, z], label: `${tiers[tier].label} route${program ? ` · ${program}` : ''}`, color: tiers[tier].color });
    }
  }
  const candidates = ['Canopy', 'Entrance thresholds', 'Encounter bridges', 'Skybridges', 'Roof-to-roof connection', 'Public podium', 'Climate response', 'Recessed passage', 'Building load path'];
  for (const [i, name] of candidates.entries()) {
    const part = model.getObjectByName(name);
    if (!part) continue;
    const bounds = new Box3().setFromObject(part);
    if (type === 'section' && cut < bounds.min.z) continue;
    const center = bounds.getCenter(new Vector3());
    if (type === 'section') center.z = Math.min(cut, center.z);
    markers.push({ at: [center.x, center.y, center.z], label: name, color: i % 2 ? '#634b3d' : '#622e42' });
  }
  return markers.slice(0, 8);
}

function compose(canvas, viewer, data, width, height, notesInImage) {
  const { card, kind, offset, title, notes, direction } = data;
  const view = drawingView(kind, direction);
  const unit = width / 1200;
  const context = canvas.getContext('2d');
  canvas.width = width;
  canvas.height = height;
  context.fillStyle = '#f8f4ec';
  context.fillRect(0, 0, width, height);
  context.scale(unit, unit);
  const pageHeight = height / unit;
  const margin = 27;
  const divider = notesInImage ? 865 : 1173;
  const imageX = margin;
  const imageY = 92;
  const imageWidth = divider - margin - 9;
  const imageHeight = pageHeight - imageY - 35;
  const render = document.createElement('canvas');
  const cut = kind === 'section' ? card.model.userData.sitePlan.depth * offset / 100 : undefined;
  const project = viewer?.draw(render, card.model, view, false, {
    width: Math.round(imageWidth * unit), height: Math.round(imageHeight * unit), cut,
  });
  context.fillStyle = '#eee7db';
  context.fillRect(imageX, imageY, imageWidth, imageHeight);
  if (project) context.drawImage(render, imageX, imageY, imageWidth, imageHeight);

  context.fillStyle = '#662d42';
  context.font = '600 11px system-ui';
  context.fillText('FAWN OF TIME  /  CONCEPT STUDIO', margin, 31);
  context.fillStyle = '#251c20';
  context.font = '32px Georgia';
  context.fillText(view.title, margin, 63);
  context.font = '500 12px system-ui';
  context.fillStyle = '#5f544f';
  context.fillText(title, margin, 81, 1135);
  if (kind === 'section') {
    context.fillText(`Cut Z = ${cut.toFixed(1)} m · Looking north`, margin, pageHeight - 19);
  } else {
    context.fillText(kind === 'plan' ? 'North ↑ · Schematic site context' : 'Concept study · Orthographic projection', margin, pageHeight - 19);
  }

  if (project) {
    const space = project.unitsPerPixel * unit;
    const segment = [5, 10, 20, 50, 100].find((length) => length / space > 38) ?? 100;
    const x = imageX + 9;
    const y = imageY + imageHeight - 12;
    context.fillStyle = '#332930';
    context.fillRect(x, y, segment / space, 1.55);
    context.font = '600 10px system-ui';
    context.fillText(`${segment} m`, x, y - 6);
  }
  if (project) {
    const labels = drawingLabels(card.model, kind, cut).map((marker) => {
      const [px, py] = project(...marker.at);
      return { ...marker, x: imageX + px / unit, y: imageY + py / unit };
    }).sort((a, b) => a.y - b.y);
    let leftY = imageY + 18;
    let rightY = leftY;
    for (const { x, y, label, color } of labels) {
      const right = x >= imageX + imageWidth / 2;
      context.font = '600 11px system-ui';
      const labelWidth = Math.min(230, context.measureText(label).width + 14);
      const boxX = right ? imageX + imageWidth - labelWidth - 12 : imageX + 12;
      const desired = Math.min(imageY + imageHeight - 25, y - 8);
      const boxY = Math.max(right ? rightY : leftY, desired);
      if (boxY > imageY + imageHeight - 18) continue;
      if (right) rightY = boxY + 22;
      else leftY = boxY + 22;
      context.strokeStyle = color;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(right ? boxX : boxX + labelWidth, boxY + 8);
      context.stroke();
      context.fillStyle = color;
      context.beginPath();
      context.arc(x, y, 3, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#fffdf6';
      context.fillRect(boxX, boxY, labelWidth, 17);
      context.fillStyle = '#38272b';
      context.fillText(label, boxX + 7, boxY + 12, labelWidth - 12);
    }
  }
  if (notesInImage) {
    const x = divider + 14;
    let y = imageY + 14;
    const notesWidth = 1200 - margin - x;
    let font = 11;
    let blocks;
    for (; font >= 6; font -= .35) {
      blocks = notes.map(([label, detail]) => {
        context.font = `600 ${font}px system-ui`;
        const heading = linesFor(label, notesWidth, context);
        context.font = `${font}px system-ui`;
        return [heading, linesFor(detail, notesWidth, context)];
      });
      const needed = blocks.reduce((total, [heading, body]) =>
        total + (heading.length + body.length) * font * 1.31 + font * .66, 0);
      if (needed < pageHeight - y - 20) break;
    }
    for (const [heading, lines] of blocks) {
      context.font = `600 ${font}px system-ui`;
      context.fillStyle = '#662d42';
      for (const line of heading) { context.fillText(line, x, y); y += font * 1.31; }
      context.font = `${font}px system-ui`;
      context.fillStyle = '#473c38';
      for (const line of lines) { context.fillText(line, x, y); y += font * 1.31; }
      y += font * .66;
    }
  }
}

const dialog = document.querySelector('#drawing-dialog');
const preview = dialog.querySelector('#drawing-canvas');
const button = dialog.querySelector('#download-drawing');
let current;

function updateDrawing(viewer) {
  for (const control of dialog.querySelectorAll('[data-drawing]')) control.setAttribute('aria-pressed', String(control.dataset.drawing === current.kind));
  dialog.querySelector('#section-position').hidden = current.kind !== 'section';
  dialog.querySelector('#elevation-direction').hidden = current.kind !== 'elevation';
  const width = Math.min(1800, Math.max(720, Math.round(preview.clientWidth * Math.min(devicePixelRatio, 1.6))));
  compose(preview, viewer, current, width, Math.round(width * .66), false);
}

export function openStudyDrawings(card, viewer, baseline, buildingName, mode) {
  if (!card.model) return;
  const notes = annotationList(card.iteration, baseline, mode, card.model);
  const title = `${buildingName} · ${card.iteration.name}`;
  current = { card, kind: 'plan', offset: 0, direction: 'south', title, notes };
  dialog.querySelector('#drawing-context').textContent = title;
  dialog.querySelector('#section-offset').value = 0;
  dialog.querySelector('#drawing-direction').value = 'south';
  dialog.querySelector('#drawing-fallback').hidden = !!viewer;
  button.disabled = !viewer;
  const key = dialog.querySelector('#drawing-notes');
  key.replaceChildren(...notes.flatMap(([label, detail]) => {
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = detail;
    return [term, description];
  }));
  dialog.showModal();
  updateDrawing(viewer);
  for (const control of dialog.querySelectorAll('[data-drawing]')) control.onclick = () => {
    current.kind = control.dataset.drawing;
    updateDrawing(viewer);
  };
  dialog.querySelector('#section-offset').oninput = (event) => {
    current.offset = event.target.valueAsNumber;
    updateDrawing(viewer);
  };
  dialog.querySelector('#drawing-direction').onchange = (event) => {
    current.direction = event.target.value;
    updateDrawing(viewer);
  };
  button.onclick = () => {
    const sheet = document.createElement('canvas');
    const filename = `${title} - ${drawingView(current.kind, current.direction).title}`;
    compose(sheet, viewer, current, exportWidth, exportHeight, true);
    sheet.toBlob((png) => { if (png) download(png, filename, 'png'); }, 'image/png');
  };
  const resize = new ResizeObserver(() => { if (dialog.open) updateDrawing(viewer); });
  resize.observe(preview.parentElement);
  dialog.addEventListener('close', () => {
    resize.disconnect();
    current = undefined;
  }, { once: true });
}
