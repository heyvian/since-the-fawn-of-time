import { courtyardPrograms, routeForms, routePatterns, tiers } from './connections.js';
import { climateAt, months } from './climate.js';
import { researchPrinciples } from './research.js';
import { Box3, Vector3 } from './vendor/three.js';
import { currentMaterialStudy, finishCatalog, zones } from './materials.js';
import { download } from './export.js';
import { summariseBuildRoute } from './build-controls.js';
import { crossingTypes, structuralSystems } from './build-study.js';
import { critique, entryView, presets } from './design/catalog.js';
import { languages, precedents } from './design/precedents.js';
import { districtRoutes } from './design/district-routes.js';
import { siteCells } from './design/cells.js';
import { surveyedSites } from './site-survey.js';

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const heading = (degree) => compass[Math.round(degree / 45) % 8];

function annotationList(iteration, baseline, mode, model) {
  const data = model.userData;
  const type = iteration.preset;
  const p = iteration.params;
  const notes = [];
  const study = critique[type];
  if (study) notes.push([study.heading, `${study.choices[p.scenario] ?? 'Current scenario'}. ${entryView[type][1]}`]);
  if (data.parcelFit?.parcel) {
    notes.push(['Cell and grade',
      `${data.design.cells.map(({ label, area }) => `${label} · ${Math.round(area).toLocaleString()} m²`).join(' / ')}. Building rotated ${data.design.rotation}° from the parcel axis. Ground datum ${data.design.grade.toFixed(2)} m relative to the registered Maya context.${data.parcelFit.limiting ? ' The requested plan was reduced to fit.' : ''}`]);
  }
  if (data.towerFit) {
    const { pitch, podiumLevels, floors, requested, spans } = data.towerFit;
    notes.push(['Adaptation / Flow · Studio III sheets 5 and 17',
      `Blades flare inward to the layered podium. Upper paths meet the public ring and amenity terrace at floor level. The lower route reaches the separate residential entrance. Public terrace at level ${podiumLevels}; tower floor-to-floor ${pitch.toFixed(1)} m and ${floors.join(' / ')} levels.`]);
    if (spans.filter(({ type }) => type === 'sky').length < requested) notes.push(['Bridge fit', 'Some requested crossings could not find compatible bearings and clear the towers. Only fitted galleries appear.']);
    for (const span of spans) notes.push([span.type === 'roof' ? 'Level roof transfer' : `Fitted sky gallery · level ${span.floor}`,
      `${span.openSpan.toFixed(1)} m between bearings, ${span.width.toFixed(1)} m deck and ${span.curvature.toFixed(1)} m departure from the straight chord. The glazed enclosure fits the façade openings.${span.type === 'roof' ? ' A glazed door closes the terrace end.' : ''}`]);
    if (data.towerFit.roofRequested && !spans.some(({ type }) => type === 'roof')) notes.push(['Roof transfer', 'No shared-level gallery with clear bearings fit at the shorter roof.']);
    notes.push(['Seasonal courtyard', `${courtyardPrograms[iteration.courtyard.use]} beside the public walk. The courtyard and public route have separate footprints.`]);
  }
  if (data.casinoFit) {
    notes.push(['Encounter / Extend · Studio III sheets 6 and 16', `The tall cultural rings open to an atrium beside the low casino bowl. The lower public passage stays open beneath the gallery and roof walk. The extension of the casino envelope meets the upper entrance.`]);
    for (const span of data.casinoFit.spans) notes.push([span.kind, `A ${span.width.toFixed(1)} m wide deck follows a curved ${span.openSpan.toFixed(1)} m crossing at a matched floor level.`]);
  }
  if (data.arenaFit) {
    const f = data.arenaFit;
    notes.push(['Threshold / Carve · Studio III sheets 7 and 15', `The saddle follows the outer rim of the studio arena mesh. Perforated panels mark the carved entrances. The underpass runs beneath the outer lip, independently of the recessed ticket doors.`]);
    notes.push(['Seating and canopy', `${f.rows}/${f.requested} rows fit at ${f.pitch.toFixed(2)} m row depth. Approx. ${f.seats.toLocaleString()} places. The crest rises toward the public/event split.`]);
  }
  for (const result of data.buildMeasurements ?? []) {
    const route = data.sitePlan.paths.find(({ tier }) => tier === result.tier);
    const connection = `${result.sourceElevation.toFixed(1)} m fixed deck tie-in${result.exitElevation === undefined ? '' : ` → ${result.exitElevation.toFixed(1)} m network outlet`}`;
    const summary = route.points.length ? summariseBuildRoute(result) : 'No deck was drawn at this width and orientation.';
    const settings = iteration.routes[result.tier];
    const resultWidth = route.points.length ? ` ${route.width.toFixed(1)} m clear deck.` : '';
    notes.push([`${tiers[result.tier].label} route · ${route.program ?? route.label}`,
      `${connection}.${route.sourceJunction ? ' Paving transitions onto the surveyed deck.' : ''} ${routeForms[settings.mode]}. ${routePatterns[settings.pattern]}.${resultWidth} ${summary}${result.failure ? ` ${result.failure}` : ''}`]);
  }
  const values = iteration.climate;
  const weather = climateAt(values);
  const fit = data.environmentFit;
  if (fit && (values.shade || values.glazing || values.wind || values.shadows || values.sunRoute || values.windRoute || values.enclosure)) {
    const sides = fit.sunSides.join(', ') || 'none at this hour and fit';
    const wind = fit.windSides.join(', ') || 'no wind-side panel fits the clear route';
    notes.push(['Directional climate response', `${months[values.month]} at ${values.hour}:00 MST. Sun ${Math.round(weather.altitude)}° above horizon, ${Math.round(weather.bearing)}° bearing. Sun-facing sides ${sides}. ${fit.shaded} louvers project up to ${fit.windowProjection.toFixed(1)} m, with ${fit.visors} shaded arrivals. Wind from ${fit.wind} · deflectors ${wind}. Airflow is a geometric study.`]);
    if (values.enclosure) notes.push(['Seasonal vestibules', `${fit.temperature.toFixed(1)} °C monthly mean. ${fit.warmScreens} removable side screens fit beside the thresholds.`]);
    if (values.sunRoute || values.windRoute) notes.push(['Exposure and outdoor movement', `Solar preference ${values.sunRoute}% and leeward preference ${values.windRoute}%. The route solver weighs these preferences between fixed network tie-ins and open building thresholds.`]);
  }
  if (baseline && baseline !== iteration) {
    const delta = [['width', 'width'], ['depth', 'depth'], ['height', 'height']].flatMap(([key, label]) => {
      const value = p[key] - baseline.params[key];
      return value ? `${value > 0 ? '+' : ''}${value}${type === 'imported' ? '%' : ' m'} ${label}` : [];
    });
    if (delta.length) notes.push([`Compared with ${baseline.name}`, delta.join(' · ')]);
  }
  const reference = languages[data.design.language];
  if (reference) notes.push([reference.label, reference.sources.map((key) => precedents[key].name).join(' · ') + '. ' + reference.note]);
  for (const [key, { label, effect }] of Object.entries(researchPrinciples)) {
    if (key === 'flow' && type === 'imported') continue;
    notes.push([label, `${iteration.research[key]}%. ${effect}`]);
  }
  if (mode === 'build' && iteration.build.system !== 'off') notes.push(['Route structure',
    `${structuralSystems[iteration.build.system]} with up to ${iteration.build.span} m target bearing spacing and ${iteration.build.depth} cm route deck thickness.`]);
  if (mode !== 'design') {
    const palette = currentMaterialStudy(iteration);
    if (palette) notes.push([palette.name, Object.entries(palette.zones).map(([zone, finish]) =>
      `${zones[zone]} · ${finishCatalog[finish].label}`).join(' / ') + `. Weathering ${palette.weathering}%.`]);
  }
  return notes;
}

const views = {
  plan: { title: 'Site plan', azimuth: 0, elevation: Math.PI / 2 - .0001, zoom: .94 },
  elevation: { title: 'South elevation', azimuth: 0, elevation: 0, zoom: .94 },
  section: { title: 'Section A–A', azimuth: 0, elevation: 0, zoom: .94 },
  axo: { title: 'South-east axonometric', azimuth: .68, elevation: .61, zoom: .94 },
  arrival: { title: 'Eye-level threshold study', azimuth: .45, elevation: .22, zoom: 1 },
  district: { title: 'District walking network', azimuth: 0, elevation: 0, zoom: 1 },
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
      if (mode === 'off' || !points.length) continue;
      const [x, z] = points[Math.min(5, points.length - 1)];
      markers.push({ at: [x, type === 'plan' ? 0 : height * .55, z], label: `${tiers[tier].label} route${program ? ` · ${program}` : ''}`, color: tiers[tier].color });
    }
  }
  const candidates = ['Folded roof', 'Sheltered meeting place', 'Recessed ticket doors', 'Encounter · public exhibition landing', 'Separate controlled casino threshold', 'Curved inter-tower connections', 'Elevated public terrace', 'Residential lobby address', 'Recessed passage', 'Sun-facing façade shading'];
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

function districtMap(context, model, frame) {
  const key = model.userData.sitePlan.district;
  if (!key) {
    context.fillStyle = '#584d48';
    context.font = '15px system-ui';
    context.fillText('District network drawings are available for the three registered presets.', frame.x + 24, frame.y + 32);
    return;
  }
  const sites = Object.entries(surveyedSites);
  const points = sites.flatMap(([id, survey]) => siteCells[id].flatMap(({ ring }) =>
    ring.map(([x, z]) => [x + survey.origin[0], z + survey.origin[2]])));
  const journeys = districtRoutes[key];
  const scale = Math.min((frame.w - 120) / (Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x))),
    (frame.h - 95) / (Math.max(...points.map(([, z]) => z)) - Math.min(...points.map(([, z]) => z))));
  const x0 = (Math.max(...points.map(([x]) => x)) + Math.min(...points.map(([x]) => x))) / 2;
  const z0 = (Math.max(...points.map(([, z]) => z)) + Math.min(...points.map(([, z]) => z))) / 2;
  const screen = ([x, z]) => [frame.x + frame.w / 2 + (x - x0) * scale, frame.y + frame.h / 2 + (z - z0) * scale];
  function trace(points) {
    context.beginPath();
    for (let i = 0; i < points.length; i += 1) {
      const p = screen(points[i]);
      if (i) context.lineTo(...p);
      else context.moveTo(...p);
    }
  }
  context.save();
  context.beginPath();
  context.rect(frame.x, frame.y, frame.w, frame.h);
  context.clip();
  for (const [, survey] of sites) {
    for (const [tier, { mesh }] of Object.entries(survey.tiers)) {
      context.fillStyle = tier === 'high' ? '#d1cdbe' : tier === 'moderate' ? '#d9d4c8' : '#dedacc';
      const q = mesh.positions;
      context.beginPath();
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const a = mesh.indices[i] * 3, b = mesh.indices[i + 1] * 3, c = mesh.indices[i + 2] * 3;
        context.moveTo(...screen([q[a] + survey.origin[0], q[a + 2] + survey.origin[2]]));
        context.lineTo(...screen([q[b] + survey.origin[0], q[b + 2] + survey.origin[2]]));
        context.lineTo(...screen([q[c] + survey.origin[0], q[c + 2] + survey.origin[2]]));
        context.closePath();
      }
      context.fill();
    }
  }
  const colors = ['#783d56', '#176b71'];
  for (const [i, journey] of journeys.entries()) {
    trace(journey.points);
    context.strokeStyle = colors[i];
    context.lineWidth = 2.9;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
  }
  for (const [type, survey] of sites) {
    const cells = siteCells[type];
    for (const { ring } of cells) {
      trace(ring.map(([x, z]) => [x + survey.origin[0], z + survey.origin[2]]));
      context.closePath();
      context.fillStyle = type === key ? '#a06173' : '#e9dbcb';
      context.strokeStyle = '#694457';
      context.lineWidth = 1.4;
      context.fill();
      context.stroke();
    }
    const [x, y] = screen([survey.origin[0], survey.origin[2]]);
    const found = journeys.find(({ destination }) => destination === type);
    const label = presets[type].name;
    context.font = '600 13px system-ui';
    const textWidth = context.measureText(label).width;
    const left = Math.min(frame.x + frame.w - textWidth - 16, Math.max(frame.x + 10, x - textWidth / 2));
    context.fillStyle = '#f8f4ec';
    context.fillRect(left - 5, y + 25, textWidth + 10, found ? 38 : 21);
    context.fillStyle = type === key ? '#783d56' : '#352932';
    context.fillText(label, left, y + 40);
    if (found) {
      context.font = '11px system-ui';
      context.fillText(`${found.distance} m on network · ${heading(found.bearing)}`, left, y + 54);
    }
  }
  context.fillStyle = '#36272d';
  context.font = '600 12px system-ui';
  context.fillText('N ↑', frame.x + 18, frame.y + 27);
  const marker = Math.min(100, Math.floor((frame.w / 4) / scale / 10) * 10);
  context.fillRect(frame.x + 18, frame.y + frame.h - 25, marker * scale, 1.5);
  context.fillText(`${marker} m`, frame.x + 18, frame.y + frame.h - 29);
  context.restore();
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
  const eye = kind === 'arrival' ? card.model.userData.arrivalView : undefined;
  const project = kind !== 'district' ? viewer?.draw(render, card.model, view, false, {
    width: Math.round(imageWidth * unit), height: Math.round(imageHeight * unit), cut, eye,
  }) : undefined;
  context.fillStyle = '#eee7db';
  context.fillRect(imageX, imageY, imageWidth, imageHeight);
  if (project) context.drawImage(render, imageX, imageY, imageWidth, imageHeight);
  if (kind === 'district') districtMap(context, card.model, { x: imageX, y: imageY, w: imageWidth, h: imageHeight });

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
    const footer = { plan: 'North ↑ · Studio III path-cell boundaries', district: 'Distances between network tie-ins · Studio III Maya deck mesh',
      arrival: 'Perspective from the decision point · Eye height about 1.65 m' };
    context.fillText(footer[kind] ?? 'Concept study · Orthographic projection', margin, pageHeight - 19);
  }

  if (project && !eye) {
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
  for (const journey of districtRoutes[card.model.userData.sitePlan.district] ?? []) {
    notes.push([`District walk · ${journey.name}`, `${journey.distance} m on the Maya-derived network toward ${heading(journey.bearing)} (${journey.bearing}°). Only coincident street levels count as junctions.`]);
  }
  dialog.querySelector('[data-drawing="district"]').hidden = !card.model.userData.sitePlan.district;
  dialog.querySelector('[data-drawing="arrival"]').hidden = !card.model.userData.arrivalView;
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
