import { beadOptions, beadsFor, bridgeLayouts, courtyardPrograms, entranceForms, facadeFields, networkColour, panelSizesFor, printScopes, roofUses, crownForms, routeForms,
  routeLandings, routePatterns, routeUses, tiers } from './connections.js';
import { paintDeckPlan } from './connection-controls.js';
import { climateAt, months } from './climate.js';
import { researchPrinciples } from './research.js';
import { shellDescriptions, shellProfiles } from './shell-study.js';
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
  if (data.shellStudy) {
    const { profile, gauge, preset } = data.shellStudy;
    notes.push(['Shell section and bearings', `${shellProfiles[profile]} at ${Math.round(gauge * 100)} cm base skin study. ${shellDescriptions[preset]}`]);
  }
  if (data.towerFit) {
    const { pitch, podiumLevels, floors, requested, spans } = data.towerFit;
    notes.push(['Adaptation / Flow · Studio III sheets 5 and 17',
      `Blades flare inward to the layered podium. Upper paths meet the public ring and amenity terrace at floor level. The lower route reaches the separate residential entrance. Public terrace at level ${podiumLevels}; tower floor-to-floor ${pitch.toFixed(1)} m and ${floors.join(' / ')} levels.`]);
    if (data.towerFit.lean.requested) {
      notes.push(['Tower lean', `${Math.abs(data.towerFit.lean.degrees).toFixed(1)}° resolved ${data.towerFit.lean.degrees >= 0 ? 'inward' : 'outward'}
        · roof shifts ${data.towerFit.lean.travel.map((n) => Math.abs(n).toFixed(1)).join(' and ')} m. Geometry respects the selected cell fit and keeps the towers clear of one another.`]);
    }
    notes.push(['Bridge layout', bridgeLayouts[data.towerFit.bridgeLayout]]);
    if (p.roofUse) notes.push([roofUses[p.roofUse], `${crownForms[p.crownForm]}.${p.roofUse !== 'plain'
      ? ` Clear windward panels protect the roof edge at ${p.roofWind}% coverage preference.` : ''}`]);
    const placement = data.towerFit.placement;
    notes.push(['Parcel-shaped terraces and tower rotation', `${placement.separation.toFixed(1)} m between tower centres at a ${placement.bearing}° pair bearing. The pair turns around the fixed site centre while the terrace edges follow the surveyed cell.`]);
    const { claddingPanelSize, glazingPanelSize } = panelSizesFor(p);
    notes.push(['Envelope fabrication study', `${facadeFields[p.claddingField]} cladding targets ${claddingPanelSize} cm wide panels. ${facadeFields[p.glazingField]} glazing targets ${glazingPanelSize} cm. Both patterns continue onto the galleries. ${p.printAmount
      ? `${beadOptions[beadsFor(p) === .5 ? '.5' : String(beadsFor(p))]} on ${printScopes[p.printScope ?? 'both'].toLowerCase()}. Print seam bearing ${p.seamRotation}° with ${p.seamStagger}% stagger.` : 'The cellular layouts are geometry studies for the skin and its joints.'}`]);
    if (spans.filter(({ type }) => type === 'sky').length < requested) notes.push(['Bridge fit', 'Some requested crossings could not find compatible bearings and clear the towers. Only fitted galleries appear.']);
    for (const span of spans) notes.push([span.type === 'roof' ? 'Level roof transfer' : `Fitted sky gallery · level ${span.floor}`,
      `${span.openSpan.toFixed(1)} m between bearings and a ${span.width.toFixed(1)} m deck. ${span.plan === 'straight' ? 'Straight in plan.' : `Single bow with ${span.curvature.toFixed(1)} m offset at mid-span.`} The deck and roof align with the tower floor datums.${span.type === 'roof' ? ' A glazed door closes the terrace end.' : ''}`]);
    if (data.towerFit.roofRequested && !spans.some(({ type }) => type === 'roof')) notes.push(['Roof transfer', 'No shared-level gallery with clear bearings fit at the shorter roof.']);
    const used = data.sitePlan.courtyard?.use;
    if (used) notes.push(['Seasonal courtyard', `${courtyardPrograms[used]} in ${months[iteration.climate.month]}. The occupied courtyard and public route have separate footprints.`]);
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
    const fit = route.lift ? ' A lift connects the entry to grade.' : route.alternateLevel
      ? ` The route uses podium level ${route.alternateLevel} to fit the ramp.` : '';
    const publicSpace = [route.plazas ? `${route.plazas} encounter terraces` : '', route.patinaCells ? `${route.patinaCells} cellular wear panels` : '',
      route.weatherShelters ? `${route.weatherShelters} climate shelters` : ''].filter(Boolean).join(' · ');
    notes.push([`${tiers[result.tier].label} route · ${route.program ?? route.label}`,
      `${connection}.${route.sourceJunction ? ' Paving transitions onto the surveyed deck.' : ''} ${routeForms[settings.mode]}. ${routePatterns[settings.pattern]}.${resultWidth} ${route.use ? `${routeUses[route.use]}. ` : ''}${route.threshold ? `${routeLandings[route.threshold]}. ` : ''}${route.entrance ? `${entranceForms[route.entrance]}. ` : ''}${summary}${fit}${publicSpace ? ` ${publicSpace}.` : ''}${result.failure ? ` ${result.failure}` : ''}`]);
  }
  for (const link of data.sitePlan.encounterLinks ?? []) notes.push(['Encounter connection',
    `${link.mode === 'stair' ? 'Stair with level landings' : 'Graded crossing'} between the ${link.tiers.join(' and ')} routes · ${link.length.toFixed(1)} m.`]);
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
  elevation: { title: 'South elevation', azimuth: 0, elevation: 0, zoom: 1 },
  section: { title: 'Section A–A', azimuth: 0, elevation: 0, zoom: 1 },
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

function drawingLabels(card, type, cut) {
  const { iteration, model } = card;
  const data = model.userData;
  const markers = [];
  const metres = (value) => `${value.toFixed(1)} m`;
  const route = (tier) => data.sitePlan.paths.find((path) => path.tier === tier);
  const grade = (tier) => (data.buildMeasurements.find((path) => path.tier === tier).steepest * 100).toFixed(1) + '%';
  const add = (label, detail, at, color = '#662d42') => {
    markers.push({ number: markers.length + 1, label, detail, at: at && (cut === undefined || at[2] <= cut) ? at : null, color });
  };
  const part = (name, label, detail) => {
    const object = typeof name === 'string' ? model.getObjectByName(name) : name;
    if (!object) return;
    const bounds = new Box3().setFromObject(object);
    if (bounds.isEmpty()) return;
    const anchor = bounds.getCenter(new Vector3());
    if (cut !== undefined && cut >= bounds.min.z) anchor.z = Math.min(cut - .01, anchor.z);
    add(label, detail, anchor.toArray());
  };
  const pathPin = (tier, label, detail, position = .45) => {
    const path = route(tier);
    if (!path.points.length) return;
    const i = Math.round((path.points.length - 1) * position);
    const [x, z] = path.points[i];
    add(label, detail, [x, path.profile[i] + .05, z], networkColour(data.sitePlan.palette, tier));
  };

  if (data.towerFit) {
    const { pitch, podiumLevels, adaptableBays, spans, podiumOpenings } = data.towerFit;
    const access = route('high');
    pathPin('high', 'Public address', `The high route arrives at ${metres(access.height)} on the site datum at a ${grade('high')} maximum running grade. ${access.alternateLevel
      ? `The approach uses podium level ${access.alternateLevel} to keep the route in grade.` : `The terraces give access to ${new Set(data.towerFit.terraceEntrances.map(({ tower }) => tower)).size} towers.`}`, .92);
    part('Sheltered market and workshop bays', 'Adaptation over time', `${adaptableBays} fitted bays on level ${podiumLevels}. In this iteration they serve ${
      { market: 'a market', workshop: 'workshops', closed: 'closed rooms' }[iteration.params.scenario]}. The public walk can remain open when the rooms close.`);
    const home = route('low');
    const addresses = data.towerFit.lobbyTowers.length === 2 ? 'both tower lobbies' : 'the residential address';
    pathPin('low', 'Residential addresses', `The ${metres(home.width)} low route serves ${addresses} at a ${grade('low')} maximum grade.${home.lift
      ? ' A lift makes the level change between the surveyed approach and ground.' : ' The residential entry stays distinct from the commercial terrace.'}`, .60);
    const court = data.sitePlan.courtyard;
    const first = podiumOpenings[0], top = podiumOpenings.at(-1);
    const viewDown = first === top ? `The atrium opening is ${Math.round(first.atriumArea)} m².`
      : `The view toward the court widens from ${Math.round(first.atriumArea)} m² at level ${first.level} to ${Math.round(top.atriumArea)} m² at level ${top.level}.`;
    const wrap = data.towerFit.wrapOpening;
    const openWrap = wrap?.resolved ? ` The opening runs through all ${podiumLevels} terraces and spans ${Math.round(wrap.resolved)}% of the wrap.` : '';
    if (court) add('Open courtyard', `${metres(court.width)} × ${metres(court.depth)} ${courtyardPrograms[court.use].toLowerCase()}. ${viewDown}${openWrap}`,
      [court.x, data.design.grade + .30, court.z]);
    const sky = spans.find(({ type }) => type === 'sky');
    if (sky) part(`Sky gallery 1 · level ${sky.floor}`, 'Gallery as envelope extension', `The enclosure spans ${metres(sky.openSpan)} between matching level ${sky.floor} landings with a ${metres(sky.width)} deck. Floor-to-floor height ${metres(pitch)}.`);
    const roof = data.towerFit.roofs.at(-1);
    if (roof.added > .25) part(model.getObjectByName('East blade tower')?.getObjectByName('Façade-grown crown'),
      'Roof grown from the façade', `The upper shell projects ${metres(roof.projection)} and adds ${roof.added.toFixed(1)} m² at the roof, for about ${roof.area.toFixed(1)} m² of terrace footprint.`);
  } else if (data.casinoFit) {
    const f = data.casinoFit;
    part('Public exhibition deck', 'Invitation to linger', `The exhibition landing is approximately ${metres(f.exhibitionWidth)} wide. Passersby can approach the changing programme from the lower public route.`);
    part('Public stair and step-free lift', 'Two ways to join', `The stair and step-free lift bridge ${metres(f.rise)} of elevation to the public landing, with access independent of both venues.`);
    part('Separate controlled casino threshold', 'Controlled entry', 'The casino has its own recessed door. The exhibition landing stays public and offers a place to turn back.');
    const gallery = f.spans.find(({ kind }) => kind === 'Covered lower encounter gallery');
    if (gallery) part('Covered encounter gallery', 'Upper encounter and lower passage', `A ${metres(gallery.width)} deck crosses ${metres(gallery.openSpan)} between the two envelopes. The public street continues below.`);
    pathPin('low', 'Arrival from the public network', `The lower district route has a ${grade('low')} maximum running grade. The first decision is whether to go up to the exhibition or keep walking.`);
  } else if (data.arenaFit) {
    const f = data.arenaFit;
    pathPin('low', 'Public passage stays open', `A ${metres(route('low').width)} route passes beneath the lifted outer edge with a ${grade('low')} maximum grade. The public way continues past the event entrance.`);
    part('Sheltered meeting place', 'Wait outside the queue', `The ${metres(f.meetingWidth)} waiting terrace stays available on ordinary days. The lifted saddle gives the meeting place a visible address.`);
    part('Recessed ticket doors', 'Ticketed threshold', `Doors sit ${metres(f.ticketSetback)} behind the main approach. ${iteration.params.scenario === 'event'
      ? 'The queue is shown beside the through-route.' : 'The weekday study keeps the waiting terrace and through-route open.'}`);
    part('Perforated entry screen', 'A glimpse of the concourse', 'Openings in the skirt reveal movement toward the ticketed concourse while the public passage continues around the bowl.');
    part('Folded roof', 'Saddle shell and seating', `${f.rows} fitted seating rows at ${f.pitch.toFixed(2)} m depth. The shell rises over the main threshold and bears outside the carved routes.`);
  }
  const exposure = data.environmentFit;
  if (exposure?.shaded || exposure?.visors) part('Sun-facing façade shading', 'Directional shade', `${exposure.shaded} louvers project up to ${metres(exposure.windowProjection)}. The shaded elevations change with the site sun and building rotation.`);
  if (type === 'section') {
    const shell = data.shellStudy;
    if (shell) part(data.arenaFit ? 'Folded roof' : data.towerFit ? 'Podium bearings outside the public passage' : 'Roof landscape',
      'Shell and bearings', `${shellProfiles[shell.profile]} with a ${Math.round(shell.gauge * 100)} cm base skin. ${shellDescriptions[shell.preset]}`);
  }
  if (!markers.length) {
    for (const [tier, { label }] of Object.entries(tiers)) pathPin(tier, `${label} network tie-in`, `The registered level stays fixed when the massing changes. Max. grade ${grade(tier)}.`);
  }
  return markers;
}

function districtMap(context, model, frame) {
  const key = model.userData.sitePlan.district;
  if (!key) {
    context.fillStyle = '#584d48';
    context.font = '15px system-ui';
    context.fillText('District network drawings are available for the three registered presets.', frame.x + 24, frame.y + 32);
    return [];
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
  for (const [, survey] of sites) paintDeckPlan(context, survey, model.userData.sitePlan.palette, screen, [survey.origin[0], survey.origin[2]]);
  const colors = ['#783d56', '#176b71'];
  const markers = [];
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
    markers.push({ number: type === key ? 1 : journeys.indexOf(found) + 2, x, y, label: presets[type].name,
      detail: found ? `${found.distance} m along the network toward ${heading(found.bearing)} (${found.bearing}°). The highlighted route follows the registered path levels.` : 'The active building and its registered cell.',
      color: found ? colors[journeys.indexOf(found)] : '#783d56' });
  }
  context.fillStyle = '#36272d';
  context.font = '600 12px system-ui';
  context.fillText('N ↑', frame.x + 18, frame.y + 27);
  const marker = Math.min(100, Math.floor((frame.w / 4) / scale / 10) * 10);
  context.fillRect(frame.x + 18, frame.y + frame.h - 25, marker * scale, 1.5);
  context.fillText(`${marker} m`, frame.x + 18, frame.y + frame.h - 29);
  context.restore();
  return markers.sort((a, b) => a.number - b.number);
}

function paintPins(context, markers, frame) {
  const placed = [];
  const offsets = [[0, 0], [0, -22], [22, 0], [-22, 0], [0, 22], [19, -19], [-19, 19], [-19, -19], [19, 19]];
  const legend = [];
  for (const marker of markers) {
    const { x, y, number, color } = marker;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < frame.x || y < frame.y || x > frame.x + frame.w || y > frame.y + frame.h) continue;
    const position = offsets.map(([u, v]) => [x + u, y + v]).find(([u, v]) => u > frame.x + 11 && u < frame.x + frame.w - 11
      && v > frame.y + 11 && v < frame.y + frame.h - 11 && placed.every(([a, b]) => Math.hypot(u - a, v - b) >= 17));
    if (!position) continue;
    const [u, v] = position;
    placed.push(position);
    legend.push(marker);
    context.save();
    context.strokeStyle = color;
    context.lineWidth = 1.15;
    if (u !== x || v !== y) {
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(u, v);
      context.stroke();
    }
    context.beginPath();
    context.arc(u, v, 8.9, 0, Math.PI * 2);
    context.fillStyle = '#fffaf1';
    context.fill();
    context.strokeStyle = '#612e43';
    context.stroke();
    context.fillStyle = '#612e43';
    context.font = '700 10px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(number, u, v + .35);
    context.restore();
  }
  return legend;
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
  const frame = { x: imageX, y: imageY, w: imageWidth, h: imageHeight };
  const render = document.createElement('canvas');
  const cut = kind === 'section' ? card.model.userData.sitePlan.depth * offset / 100 : undefined;
  const eye = kind === 'arrival' ? card.model.userData.arrivalView : undefined;
  const inset = ['elevation', 'section'].includes(kind) ? { x: .065, y: .105 } : { x: .03, y: .035 };
  const project = kind !== 'district' ? viewer?.draw(render, card.model, view, false, {
    width: Math.round(imageWidth * unit), height: Math.round(imageHeight * unit), cut, eye, inset,
  }) : undefined;
  context.fillStyle = '#eee7db';
  context.fillRect(imageX, imageY, imageWidth, imageHeight);
  if (project) context.drawImage(render, imageX, imageY, imageWidth, imageHeight);
  const markers = kind === 'district' ? districtMap(context, card.model, frame) : project
    ? drawingLabels(card, kind, cut).filter(({ at }) => at).map((marker) => {
      const [px, py] = project(...marker.at);
      return { ...marker, x: imageX + px / unit, y: imageY + py / unit };
    }) : [];
  const legend = paintPins(context, markers, frame);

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
  if (notesInImage) {
    const x = divider + 14;
    let y = imageY + 17;
    const notesWidth = 1200 - margin - x;
    context.fillStyle = '#662d42';
    context.font = '700 11px system-ui';
    context.fillText('DRAWING LEGEND', x, y);
    y += 20;
    for (const { number, label, detail } of legend) {
      context.font = '700 11px system-ui';
      context.fillStyle = '#662d42';
      context.fillText(number, x, y);
      context.fillText(label, x + 19, y, notesWidth - 19);
      context.font = '11px system-ui';
      context.fillStyle = '#473c38';
      y += 15;
      for (const line of linesFor(detail, notesWidth - 19, context)) { context.fillText(line, x + 19, y); y += 14; }
      y += 10;
    }
    const supplemental = notes.slice(0, 3);
    let font = 11;
    let blocks;
    for (; font >= 6; font -= .35) {
      blocks = supplemental.map(([label, detail]) => {
        context.font = `600 ${font}px system-ui`;
        const heading = linesFor(label, notesWidth, context);
        context.font = `${font}px system-ui`;
        return [heading, linesFor(detail, notesWidth, context)];
      });
      const needed = blocks.reduce((total, [heading, body]) =>
        total + (heading.length + body.length) * font * 1.31 + font * .66, 0);
      if (needed < pageHeight - y - 20) break;
    }
    for (const [heading, lines] of font >= 6 ? blocks : []) {
      context.font = `600 ${font}px system-ui`;
      context.fillStyle = '#662d42';
      for (const line of heading) { context.fillText(line, x, y); y += font * 1.31; }
      context.font = `${font}px system-ui`;
      context.fillStyle = '#473c38';
      for (const line of lines) { context.fillText(line, x, y); y += font * 1.31; }
      y += font * .66;
    }
  }
  return legend;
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
  const fitted = !matchMedia('(max-width: 630px), (max-height: 485px)').matches;
  const aspect = fitted ? preview.clientHeight / Math.max(1, preview.clientWidth) : .66;
  const legend = compose(preview, viewer, current, width, Math.round(width * Math.max(.24, aspect)), false);
  dialog.querySelector('#drawing-legend').replaceChildren(...legend.map(({ number, label, detail }) => {
    const entry = document.createElement('li');
    entry.value = number;
    const title = document.createElement('strong');
    title.textContent = label;
    const text = document.createElement('p');
    text.textContent = detail;
    entry.append(title, text);
    return entry;
  }));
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
