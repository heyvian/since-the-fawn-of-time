import { buildModel, customForm, disposeModel, formDetails, grounding, importedDefaults, parameterSpecs, parseModel, presets } from './models.js';
import { beadOptions, beadsFor, crownForms, facadeFields, glazingStyles, networkPalettes, panelSizeLimits, panelSizesFor, printScopes, reliefPatterns, roofUses, sites } from './connections.js';
import { climateAt, climateControls, climateSource, months } from './climate.js';
import { researchPrinciples } from './research.js';
import { shellProfiles, shellSliders } from './shell-study.js';
import { openStudyDrawings } from './study-drawings.js';
import { applyMaterialStudy, currentMaterialStudy, defaultMaterialStudy, finishCatalog, massingGlazing, resolveMaterialStudy } from './materials.js';
import { renderMaterialControls } from './material-controls.js';
import { buildDefaults } from './build-study.js';
import { critique, critiqueSources } from './design/catalog.js';
import { languages, precedents } from './design/precedents.js';
import { renderBuildControls, renderBuildReadout, summariseBuildRoute } from './build-controls.js';
import { drawSitePlan, renderConnectionControls } from './connection-controls.js';
import { createViewer, initialView } from './viewer.js';
import { download, to3dm, toObj } from './export.js';
import { getFile, referenceLimit, removeFile, removeFiles, saveFile, saveFiles } from './assets.js';
import { icon, insertIcons } from './icons.js';
import { coreLayouts, floorDefaults, floorLayouts, sourceAxes, sourceUnits } from './floor-study.js';
import { showFloorStudy } from './design/floor-plates.js';
import { renderFloorControls } from './floor-controls.js';
import { buildingSettings, copyWorkspace, makeWorkspaceFile, maxIterations, readWorkspaceFile } from './workspace-file.js';

const $ = (selector) => document.querySelector(selector);
const id = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const cap = (value, min, max) => Math.min(max, Math.max(min, value));
const workspaceKey = 'fawn-of-time-studio-v1';
const studioArenaUrl = 'https://fawnlchan-hue.github.io/studio-III-thoughts/data/arena.obj';

function presetDetails(iteration) {
  if (iteration.preset !== 'imported') return formDetails(iteration.preset);
  const record = state.models.find(({ id }) => id === iteration.modelId);
  return { name: record?.name ?? 'Imported model', caption: 'Imported mesh', icon: 'cube', defaults: importedDefaults };
}

function makeIteration(preset, name, modelId, site) {
  return {
    id: id(), preset, name, modelId, ...buildingSettings(preset, site), view: initialView(preset),
    materialStudies: [defaultMaterialStudy(preset)], activeMaterial: 'base', build: buildDefaults(),
  };
}

function makeConcept(preset, name, modelId) {
  const site = presets[preset] ? preset : Math.random() < .5 ? 'junction' : 'garden';
  const first = makeIteration(preset, preset === 'arena' ? 'Arena baseline' : 'Baseline', modelId, site);
  return { id: id(), name, preset, modelId, site, active: first.id, iterations: [first], sketches: [] };
}

function initialState() {
  const concept = makeConcept('arena', 'Arena study');
  const baseline = concept.iterations[0];
  baseline.name = 'Oblique canopy';
  Object.assign(baseline.params, { language: 'folded', gesture: 39, fluidity: 32, scenario: 'everyday' });
  const option = makeIteration('arena', 'Continuous canopy', undefined, 'arena');
  Object.assign(option.params, { width: 143, depth: 103, height: 40, gesture: 83, fluidity: 91, ground: 48, language: 'ribbon' });
  option.grounding = 'lift';
  concept.iterations.push(option);
  return { conceptId: concept.id, concepts: [concept], models: [], compare: true, linked: true, mode: 'design' };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(workspaceKey));
    if (saved?.concepts?.length && Array.isArray(saved.models)) {
      saved.concepts = saved.concepts.flatMap((building) => {
        const groups = new Map();
        for (const iteration of building.iterations) {
          const key = JSON.stringify([iteration.preset, iteration.modelId]);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(iteration);
        }
        return [...groups.values()].map((iterations, index) => {
          const { preset, modelId } = iterations[0];
          const site = presets[preset] ? preset : sites[building.site] ? building.site : 'junction';
          const name = index ? `${building.name} · ${formDetails(preset)?.name ?? 'Imported model'}` : building.name;
          const migrated = { ...building, id: index ? id() : building.id, name, preset, modelId, site, iterations };
          if (!iterations.some((iteration) => iteration.id === building.active)) migrated.active = iterations[0].id;
          else if (saved.conceptId === building.id) saved.conceptId = migrated.id;
          for (const iteration of iterations) {
            const defaults = buildingSettings(preset, site);
            iteration.site = site;
            const finish = defaultMaterialStudy(preset);
            iteration.materialStudies = iteration.materialStudies?.length
              ? iteration.materialStudies.map((study) => resolveMaterialStudy(study, preset)) : [finish];
            iteration.activeMaterial ??= iteration.materialStudies[0].id;
            const build = buildDefaults();
            iteration.build = { ...build, ...iteration.build, crossings: { ...build.crossings, ...iteration.build?.crossings } };
            iteration.params = { ...defaults.params, ...iteration.params,
              ...(preset === 'tower' ? { ...panelSizesFor(iteration.params), beadsPerFloor: beadsFor(iteration.params) } : {}) };
            iteration.climate = { ...defaults.climate, ...iteration.climate };
            iteration.research = { ...defaults.research, ...iteration.research };
            iteration.form = { ...defaults.form, ...iteration.form };
            iteration.floorStudy = { ...defaults.floorStudy, ...iteration.floorStudy };
            if (preset === 'tower') iteration.courtyard = { ...defaults.courtyard, ...iteration.courtyard };
            for (const field of ['routes', 'connections']) {
              if (!defaults[field]) continue;
              iteration[field] = Object.fromEntries(Object.entries(defaults[field])
                .map(([key, settings]) => {
                  const old = iteration[field]?.[key];
                  const current = { ...settings, ...old };
                  if (field === 'routes') {
                    if (current.mode === 'off') current.mode = settings.mode;
                    if (old?.gradeBias === undefined && Number.isFinite(old?.elevation)) {
                      current.gradeBias = cap(old.elevation - settings.elevation, -8, 8);
                    }
                  }
                  return [key, current];
                }));
            }
          }
          return migrated;
        });
      });
      saved.mode ??= 'design';
      return saved;
    }
  } catch {
    // The workspace remains usable if browser storage is unavailable.
  }
  return initialState();
}

const state = loadState();
const viewer = createViewer();
const concept = () => state.concepts.find(({ id }) => id === state.conceptId) ?? state.concepts[0];
const active = () => concept().iterations.find(({ id }) => id === concept().active) ?? concept().iterations[0];
const letter = (iteration) => String.fromCharCode(65 + concept().iterations.indexOf(iteration));
const cards = new Map();
const loadedModels = new Map();
const pendingModels = new Map();
const invalidModels = new Map();
const sessionModels = new Map();
const readReference = (id) => sessionModels.get(id) ?? getFile(id);
const floorMode = (mode = state.mode) => mode === 'floors' || mode === 'programme';
const drawQueue = new Set();
let frame = 0;
let saveTimer;
let toastTimer;
let previewUrl;
let settingsTab = 'form';

function save() {
  clearTimeout(saveTimer);
  try {
    const concepts = state.concepts.filter(({ modelId }) => !sessionModels.has(modelId));
    const models = state.models.filter(({ id }) => !sessionModels.has(id));
    const conceptId = concepts.some(({ id }) => id === state.conceptId) ? state.conceptId : concepts[0]?.id;
    localStorage.setItem(workspaceKey, JSON.stringify({ ...state, models, concepts, conceptId }));
    $('#save-status').textContent = sessionModels.has(concept().modelId) ? 'Model available in this session' : 'Saved on this device';
  } catch {
    $('#save-status').textContent = 'Browser storage unavailable';
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 200);
}

function notify(message) {
  clearTimeout(toastTimer);
  const toast = $('#toast');
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3600);
}

function specs(iteration) {
  const values = [...parameterSpecs[iteration.preset]];
  if (iteration.preset !== 'imported') values.push(['fluidity', 'Form fluidity', 0, 100, '%']);
  values.push(['ground', 'Ground emphasis', 0, 100, '%']);
  if (iteration.grounding === 'through') {
    values.push(['approach', 'Passage bearing', -90, 90, '°']);
    values.push(['passageWidth', 'Passage width', 14, 33, '%']);
  }
  return values;
}

function option(value, label) {
  const item = document.createElement('option');
  item.value = value;
  item.textContent = label;
  return item;
}

function renderConcepts() {
  const select = $('#concept-select');
  select.replaceChildren(...state.concepts.map(({ id, name }) => option(id, name)));
  select.value = concept().id;
}

function renderStartingForm() {
  const shown = active();
  const details = presetDetails(shown);
  $('#starting-form-icon').innerHTML = icon(details.icon);
  $('#starting-form-name').textContent = details.name;
  $('#starting-form-caption').textContent = details.caption;
  const note = $('#preset-note');
  note.textContent = details.note ?? '';
  note.hidden = !note.textContent;
}

function updateSlider(input, output, suffix) {
  const percent = ((input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100;
  input.style.setProperty('--progress', `${percent}%`);
  output.textContent = suffix === 'dm' ? `${(input.valueAsNumber / 10).toFixed(1)} m`
    : `${input.value}${suffix === 'm' || suffix === 'cm' ? ' ' : ''}${suffix}`;
}

function sliderRow(prefix, [key, label, min, max, suffix], values, changed) {
  const row = document.createElement('div');
  const fieldId = `${prefix}-${key}`;
  row.className = 'parameter';
  row.innerHTML = `<label for="${fieldId}">${label}<output for="${fieldId}"></output></label>
    <input type="range" id="${fieldId}" min="${min}" max="${max}" aria-label="${label}">
    ${key === 'fluidity' ? '<div class="slider-ends" aria-hidden="true"><span>Angular folds</span><span>Fluid ribbons</span></div>' : ''}`;
  const input = row.querySelector('input');
  const output = row.querySelector('output');
  input.value = values[key];
  updateSlider(input, output, suffix);
  if (key === 'fluidity') input.title = 'Angular folds at the low end and flowing surfaces at the high end.';
  input.addEventListener('input', () => {
    values[key] = input.valueAsNumber;
    updateSlider(input, output, suffix);
    changed(input);
  });
  return row;
}

function showSettingsTab(tab, focus = false) {
  const next = active().preset !== 'tower' && ['links', 'envelope'].includes(tab) ? 'form' : tab;
  settingsTab = next;
  $('#tab-links').hidden = active().preset !== 'tower';
  $('#tab-envelope').hidden = active().preset !== 'tower';
  for (const button of document.querySelectorAll('.settings-tabs [role="tab"]')) {
    const current = button.id === `tab-${next}`;
    button.setAttribute('aria-selected', String(current));
    button.tabIndex = current ? 0 : -1;
    document.getElementById(button.getAttribute('aria-controls')).hidden = state.mode !== 'design' || !current;
    if (current && focus) button.focus();
  }
}

function renderClimate(iteration, changed) {
  const host = $('#climate-controls');
  const values = iteration.climate;
  host.innerHTML = `<div class="parameter ground-select"><label for="climate-month">Study month</label><select id="climate-month"></select></div>
    <p class="climate-readout" aria-live="polite"></p>
    <label class="climate-check"><input type="checkbox" id="climate-shadows"> Show local sun and shadows</label>`;
  const readout = host.querySelector('.climate-readout');
  const month = host.querySelector('#climate-month');
  for (const [index, name] of months.entries()) month.add(option(index, name));
  month.value = values.month;
  const shadow = host.querySelector('#climate-shadows');
  shadow.checked = values.shadows;
  function refresh() {
    const data = climateAt(values);
    readout.textContent = `${data.temperature.toFixed(1)} °C mean · Wind ${data.windLabel} at ${data.windSpeed.toFixed(1)} km/h mean · ${data.altitude < 0 ? 'Sun below horizon' : `Sun ${Math.round(data.altitude)}° elevation, ${Math.round(data.bearing)}° bearing`}`;
  }
  month.onchange = () => { values.month = Number(month.value); refresh(); changed(true); };
  shadow.onchange = () => { values.shadows = shadow.checked; changed(true); };
  for (const spec of climateControls) {
    const row = sliderRow('climate', spec, values, () => {
      if (spec[0] === 'hour' || spec[0] === 'north') {
        values.shadows = true;
        shadow.checked = true;
      }
      const porosity = host.querySelector('#climate-porosity');
      if (porosity) porosity.disabled = values.wind === 0;
      refresh();
      changed(false);
    });
    if (spec[0] === 'porosity') row.querySelector('input').disabled = values.wind === 0;
    if (spec[0] === 'sunRoute' || spec[0] === 'windRoute') {
      const ends = document.createElement('div');
      ends.className = 'slider-ends';
      ends.innerHTML = spec[0] === 'sunRoute' ? '<span>Seek shade</span><span>Seek sun</span>' : '<span>Windward</span><span>Seek shelter</span>';
      row.append(ends);
    }
    host.append(row);
  }
  const source = document.createElement('a');
  source.href = climateSource;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.className = 'climate-source';
  source.textContent = '2025 hourly observations · Calgary Intl A';
  const location = document.createElement('div');
  location.className = 'form-field';
  location.append(selectField('climate-wind-strategy', 'Courtyard airflow intent', {
    sheltered: 'Deflect wind from the court', vented: 'Keep a flow-through opening', neutral: 'Neutral massing',
  }, iteration.params.sanctuary ?? 'neutral', (value) => { iteration.params.sanctuary = value; changed(true); }));
  if (iteration.preset !== 'imported') host.append(location);
  host.append(source);
  refresh();
}

function renderResearch(iteration, changed) {
  const host = $('#research-controls');
  host.replaceChildren();
  for (const [key, { label, effect }] of Object.entries(researchPrinciples)) {
    if (key === 'flow' && iteration.preset === 'imported') continue;
    const row = sliderRow('research', [key, label, 0, 100, '%'], iteration.research, () => changed(false));
    const description = document.createElement('p');
    description.className = 'inspector-help';
    description.textContent = effect;
    row.append(description);
    host.append(row);
  }
}

function renderParameters() {
  const iteration = active();
  $('#active-letter').textContent = letter(iteration);
  function changed(immediate) {
    queue(iteration, true);
    if (immediate) save();
    else scheduleSave();
  }
  const all = specs(iteration);
  const isSite = ([key]) => ['ground', 'approach', 'passageWidth'].includes(key);
  const sliderFor = (spec) => sliderRow('parameter', spec, iteration.params, () => changed(false));
  const massing = all.filter((spec) => !isSite(spec));
  const basic = new Set(['width', 'depth', 'height', 'towerPitch', 'podiumLevels', 'civicPitch', 'rows', 'rowPitch']);
  $('#parameters').replaceChildren();
  inspectorSection($('#parameters'), 'Size and levels', massing.filter(([key]) => basic.has(key)).map(sliderFor), true);
  const shaping = massing.filter(([key]) => !basic.has(key));
  if (shaping.length) inspectorSection($('#parameters'), 'Massing deformation', shaping.map(sliderFor), true);
  $('#site-parameters').replaceChildren(...all.filter(isSite).map(sliderFor));
  renderFormBrief(iteration, changed);
  renderEnvelope(iteration, changed);
  renderSitePlacement(iteration, changed);
  const ground = $('#grounding');
  ground.replaceChildren(...Object.entries(grounding[iteration.preset]).map(([value, label]) => option(value, label)));
  ground.value = iteration.grounding;
  renderConnectionControls(iteration, sliderRow, changed);
  renderClimate(iteration, changed);
  renderResearch(iteration, changed);
  showSettingsTab(settingsTab);
  drawSitePlan(cards.get(iteration.id)?.model?.userData.sitePlan);
  renderFitStudy(cards.get(iteration.id)?.model);
  renderModeSettings();
}

function selectField(id, label, values, selected, onChange) {
  const field = document.createElement('label');
  field.className = 'form-field';
  field.textContent = label;
  const select = document.createElement('select');
  select.id = id;
  for (const [key, text] of Object.entries(values)) select.add(new Option(text, key));
  select.value = selected;
  select.onchange = () => onChange(select.value);
  field.append(select);
  return field;
}

function inspectorSection(host, title, controls, open = false) {
  const panel = document.createElement('details');
  panel.className = 'inspector-item property-group';
  const heading = document.createElement('summary');
  heading.textContent = title;
  panel.open = open;
  panel.append(heading, ...controls);
  host.append(panel);
}

function renderFormBrief(iteration, changed) {
  const host = $('#form-brief');
  host.replaceChildren();
  if (iteration.preset === 'imported') {
    host.append(selectField('obj-axis', 'Source up axis', sourceAxes, iteration.form.sourceUp ?? 'auto', (value) => {
      iteration.form.sourceUp = value; changed(true);
    }), selectField('obj-units', 'Source units', sourceUnits, iteration.form.sourceUnits ?? 'm', (value) => {
      iteration.form.sourceUnits = value; changed(true);
    }));
    return;
  }
  const p = iteration.params;
  const brief = critique[iteration.preset];
  const sources = document.createElement('p');
  sources.className = 'inspector-help';
  function describe() {
    const choice = languages[p.language] ?? languages.ribbon;
    sources.textContent = choice.note + ' ';
    choice.sources.forEach((key, index) => {
      const reference = precedents[key];
      if (index) sources.append(' · ');
      const link = document.createElement('a');
      link.href = reference.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = reference.name;
      sources.append(link);
    });
  }
  host.append(selectField('form-language', 'Form language', Object.fromEntries(Object.entries(languages).map(([key, { label }]) => [key, label])),
    p.language, (language) => { p.language = language; describe(); changed(true); }), sources);
  describe();
  host.append(selectField('form-glazing', 'Glazing in massing', massingGlazing, iteration.form.glazing, (value) => {
    iteration.form.glazing = value;
    changed(true);
  }));
  inspectorSection(host, 'Shell geometry', [selectField('shell-profile', 'Shell section', shellProfiles, p.shellProfile,
    (value) => { p.shellProfile = value; changed(true); }), ...shellSliders.map((spec) => sliderRow('form-shell', spec, p, () => changed(false)))]);
  if (!brief) return;
  const question = document.createElement('p');
  question.className = 'inspector-help';
  question.textContent = brief.heading;
  inspectorSection(host, 'Occupancy and critique', [question, selectField('occupancy-scenario', 'Occupancy scenario', brief.choices, p.scenario, (value) => {
    p.scenario = value;
    changed(true);
  }), ...brief.settings.map((spec) => sliderRow('critique', spec, p, () => changed(false)))]);
}

function renderEnvelope(iteration, changed) {
  const host = $('#envelope-controls');
  host.replaceChildren();
  if (iteration.preset !== 'tower') return;
  const p = iteration.params;
  const choose = (key, label, choices) =>
    selectField(`envelope-${key}`, label, choices, p[key], (value) => { p[key] = value; changed(true); });
  const tune = (spec) => sliderRow('envelope', spec, p, () => changed(false));
  const { min, max } = panelSizeLimits;
  inspectorSection(host, 'Crown and roof terrace', [
    choose('crownForm', 'Façade continuation', crownForms),
    choose('roofUse', 'Roof use', roofUses),
    tune(['roofGrowth', 'Upper façade spread', 0, 100, '%']),
    tune(['roofRise', 'Crown rise and fold', 0, 100, '%']),
    tune(['roofWind', 'Wind screen coverage', 0, 100, '%']),
  ], true);
  inspectorSection(host, 'Cladding', [
    choose('claddingField', 'Cladding cells', facadeFields),
    tune(['claddingPanelSize', 'Cladding target panel width', min, max, 'cm']),
    tune(['claddingRelief', 'Cladding bevel · recess ↔ emboss', -60, 60, 'cm']),
    choose('claddingPattern', 'Cladding relief distribution', reliefPatterns),
  ], true);
  inspectorSection(host, 'Glazing', [
    choose('glazingField', 'Glazing cells', facadeFields),
    tune(['glazingPanelSize', 'Glazing target panel width', min, max, 'cm']),
    choose('glazingStyle', 'Glazing and frames', glazingStyles),
    tune(['windowRelief', 'Glazing setback · recess ↔ project', -60, 60, 'cm']),
    choose('windowPattern', 'Glazing relief distribution', reliefPatterns),
  ]);
  inspectorSection(host, 'Printed courses', [
    choose('printScope', 'Apply printed courses to', printScopes),
    tune(['printAmount', 'Bead relief', 0, 100, '%']),
    selectField('envelope-beadsPerFloor', 'Beads per floor', beadOptions, beadsFor(p) === .5 ? '.5' : String(beadsFor(p)),
      (value) => { p.beadsPerFloor = Number(value); changed(true); }),
    tune(['seamRotation', 'Rotate print seams', -180, 180, '°']),
    tune(['seamStagger', 'Stagger seams up the façade', 0, 100, '%']),
  ]);
}

function renderSitePlacement(iteration, changed) {
  const host = $('#site-placement');
  host.replaceChildren();
  host.append(sliderRow('placement', ['rotation', 'Rotate building on site', -90, 90, '°'], iteration.form, () => changed(false)));
  const palettes = Object.fromEntries(Object.entries(networkPalettes).map(([key, { label }]) => [key, label]));
  host.append(selectField('network-palette', 'Network colours', palettes, iteration.form.palette,
    (value) => { iteration.form.palette = value; renderConnectionControls(iteration, sliderRow, changed); changed(true); }));
  if (iteration.preset !== 'imported') {
    host.append(selectField('placement-boundary', 'Cell fit', { fit: 'Fit to registered cell', overhang: 'Test upper-level overhang' },
      iteration.form.boundary, (value) => { iteration.form.boundary = value; changed(true); }));
  }
  if (iteration.preset === 'tower') inspectorSection(host, 'Tower pair placement', [
    sliderRow('placement', ['towerPlacement', 'Rotate pair around the courtyard', -180, 180, '°'], iteration.params, () => changed(false)),
    sliderRow('placement', ['towerSpacing', 'Use available parcel width', 0, 100, '%'], iteration.params, () => changed(false)),
  ], true);
  const note = document.createElement('p');
  note.className = 'inspector-help';
  note.textContent = 'Network tie-ins and weather directions stay fixed as the building rotates.';
  host.append(note);
}

function renderFitStudy(model) {
  const host = $('#fit-study');
  const routes = $('#site-measurements');
  const wrapReadout = $('#courtyard-wrap-fit');
  host.replaceChildren();
  routes.replaceChildren();
  const wrap = model?.userData.towerFit?.wrapOpening;
  if (wrapReadout) {
    wrapReadout.hidden = !wrap?.requested;
    if (wrap?.requested) wrapReadout.textContent = wrap.resolved
      ? `${Math.round(wrap.resolved)}% opens across all terrace levels with ${wrap.requested}% requested.`
      : 'This placement and bearing leave too little space for a shared opening.';
  }
  if (!model) {
    host.hidden = true;
    return;
  }
  const data = model.userData;
  host.hidden = !data.parcelFit?.parcel;
  if (!host.hidden) {
    const fit = data.parcelFit;
    const line = document.createElement('strong');
    const ids = data.design?.cells.map(({ label }) => label).join(' / ');
    line.textContent = `${ids || 'Registered site'} · ${fit.parcel.map(Math.round).join(' × ')} m`;
    const context = document.createElement('p');
    const size = data.size;
    context.textContent = `Resolved massing ${Math.round(size.x)} × ${Math.round(size.z)} m${fit.limiting ? ` · Reduced to fit the cell` : ''}`;
    if (fit.failed) context.textContent += ' · Fit needs review.';

    host.append(line, context);
    if (data.towerFit) {
      const report = data.towerFit;
      const spacing = document.createElement('p');
      spacing.textContent = `${report.placement.separation.toFixed(1)} m between tower centres · ${report.placement.bearing}° pair bearing`;
      host.append(spacing);
      if (report.lean.requested) {
        const line = document.createElement('p');
        line.textContent = `${Math.abs(report.lean.degrees).toFixed(1)}° resolved ${report.lean.degrees >= 0 ? 'inward' : 'outward'} lean · ${Math.abs(report.lean.travel.at(-1)).toFixed(1)} m at higher roof`;
        host.append(line);
      }
      const tower = document.createElement('p');
      const fitted = report.spans.filter(({ type }) => type === 'sky').length;
      tower.textContent = `${report.floors.join(' / ')} tower levels · ${report.pitch.toFixed(1)} m floor-to-floor · ${fitted}/${report.requested} requested skybridges fit`;
      host.append(tower);
      for (const span of report.spans) {
        const details = document.createElement('p');
        details.textContent = `${span.type === 'roof' ? 'Roof transfer' : `Level ${span.floor}`} · ${span.openSpan.toFixed(1)} m between bearings · ${span.width.toFixed(1)} m deck`;
        host.append(details);
      }
    }
    if (data.arenaFit) {
      const arena = document.createElement('p');
      arena.textContent = `${data.arenaFit.rows} of ${data.arenaFit.requested} rows fit · ${data.arenaFit.seats.toLocaleString()} estimated seats`;
      host.append(arena);
    }
    if (data.casinoFit) {
      const venue = document.createElement('p');
      venue.textContent = `Cultural centre / casino levels ${data.casinoFit.levels.join(' / ')} · ${data.casinoFit.spans.length} shared-level links`;
      host.append(venue);
    }
  }
  for (const result of data.buildMeasurements) {
    const details = document.createElement('p');
    const title = document.createElement('strong');
    title.textContent = `${result.tier[0].toUpperCase()}${result.tier.slice(1)} · Tie-in ${result.sourceElevation.toFixed(1)} m${result.exitElevation === undefined ? '' : ` → ${result.exitElevation.toFixed(1)} m`}`;
    details.append(title, result.failure ? result.failure : summariseBuildRoute(result));
    routes.append(details);
  }
}

function renderModeSettings() {
  const iteration = active();
  const design = state.mode === 'design';
  $('.settings-tabs').hidden = !design;
  for (const panel of document.querySelectorAll('[role="tabpanel"]')) {
    panel.hidden = !design || panel.id !== `settings-${settingsTab}`;
  }
  $('#sidebar-heading').textContent = { design: 'Building setup', materials: 'Material study', build: 'Build study',
    floors: 'Floor plates', programme: 'Programme' }[state.mode];
  $('#materials-inspector').hidden = state.mode !== 'materials';
  $('#build-inspector').hidden = state.mode !== 'build';
  $('#floor-inspector').hidden = !floorMode();
  $('#study-title').textContent = floorMode() ? (state.mode === 'programme' ? 'Programme options' : 'Floor plate options') : 'Design iterations';
  if (floorMode()) refreshFloorControls(iteration, cards.get(iteration.id)?.model);
  for (const button of document.querySelectorAll('[data-workspace-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.workspaceMode === state.mode));
  }
  if (state.mode === 'materials') {
    function update(rebuildControls = true) {
      if (rebuildControls) renderMaterialControls($('#materials-inspector'), iteration, sliderRow, update, id);
      queue(iteration, false, true);
      scheduleSave();
    }
    renderMaterialControls($('#materials-inspector'), iteration, sliderRow, update, id);
  }
  if (state.mode === 'build') {
    renderBuildControls($('#build-inspector'), iteration, sliderRow, () => {
      queue(iteration, true);
      scheduleSave();
    });
    renderBuildReadout(cards.get(iteration.id)?.model?.userData);
  }
}

function refreshFloorControls(iteration, model) {
  const settings = iteration.floorStudy ??= floorDefaults();
  const host = $('#floor-inspector');
  const focused = host.contains(document.activeElement) ? document.activeElement.id : '';
  renderFloorControls(host, settings, state.mode, model?.userData.floorReport, (key, value) => {
    settings[key] = value;
    if (model) {
      showFloorStudy(model, iteration, state.mode);
      queue(iteration);
    }
    refreshFloorControls(iteration, model);
    scheduleSave();
  });
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

function makeCardModel(iteration, mode, exportOnly = false) {
  const model = buildModel(iteration, loadedModels.get(iteration.modelId), mode === 'build' ? iteration.build : undefined);
  if (model && floorMode(mode)) showFloorStudy(model, iteration, mode, exportOnly);
  return model;
}

function paintMaterials(card) {
  if (!card.model) return;
  if (floorMode()) { card.element.querySelector('.finish-caption').hidden = true; return; }
  const finish = state.mode === 'design' ? undefined : currentMaterialStudy(card.iteration);
  applyMaterialStudy(card.model, finish);
  const group = card.element.querySelector('.finish-caption');
  group.hidden = !finish;
  if (finish) {
    group.querySelector('.finish-study-name').textContent = finish.name;
    for (const [index, swatch] of [...group.querySelectorAll('.finish-chip')].entries()) {
      const option = Object.values(finish.zones)[index];
      swatch.style.backgroundColor = finishCatalog[option].color;
    }
  }
}

function renderSketches() {
  const { sketches } = concept();
  $('#references-section').hidden = sketches.length === 0;
  const list = $('#references');
  list.replaceChildren();
  for (const sketch of sketches) {
    const row = document.createElement('div');
    row.className = 'sketch-row';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'button button-outline';
    open.textContent = sketch.name;
    open.title = sketch.name;
    open.onclick = () => showSketch(sketch);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-button';
    remove.setAttribute('aria-label', `Remove sketch ${sketch.name}`);
    remove.innerHTML = icon('x');
    remove.onclick = async () => {
      try {
        const owner = state.concepts.find(({ sketches }) => sketches.includes(sketch));
        if (!owner) return;
        const shared = state.concepts.some((building) => building !== owner
          && building.sketches.some((item) => item.id === sketch.id));
        if (!shared) await removeFile(sketch.id);
        owner.sketches = owner.sketches.filter((item) => item !== sketch);
        save();
        renderSketches();
      } catch {
        notify('The sketch could not be removed from browser storage.');
      }
    };
    row.append(open, remove);
    list.append(row);
  }
}

async function showSketch(sketch) {
  try {
    const file = await getFile(sketch.id);
    if (!file) throw new Error('Missing sketch.');
    previewUrl = URL.createObjectURL(file);
    $('#sketch-title').textContent = sketch.name;
    const image = $('#sketch-image');
    image.src = previewUrl;
    image.alt = sketch.name;
    $('#sketch-dialog').showModal();
  } catch {
    notify('This sketch is no longer available on this device.');
  }
}

function loadImportedModel(modelId) {
  if (loadedModels.has(modelId) || pendingModels.has(modelId) || invalidModels.has(modelId)) return;
  const record = state.models.find(({ id }) => id === modelId);
  if (!record) {
    invalidModels.set(modelId, 'The source model record is missing. Import the file again.');
    return;
  }
  const request = Promise.resolve(readReference(modelId)).then(async (file) => {
    if (!file) throw new Error('Missing model file.');
    loadedModels.set(modelId, await parseModel(file, record.extension));
  }).catch((error) => { invalidModels.set(modelId, error.message || 'Model unavailable. Import the file again.'); }).finally(() => {
    pendingModels.delete(modelId);
    for (const iteration of concept().iterations) {
      if (iteration.modelId === modelId) queue(iteration, true);
    }
  });
  pendingModels.set(modelId, request);
}

function setFallback(card, message) {
  const fallback = card.element.querySelector('.fallback');
  fallback.hidden = !message;
  fallback.textContent = message;
}

function refreshModel(card) {
  disposeModel(card.model);
  card.model = undefined;
  const { iteration } = card;
  const details = presetDetails(iteration);
  card.element.querySelector('.type-pill [data-icon]').innerHTML = icon(details.icon);
  card.element.querySelector('.type-name').textContent = details.name;
  const imported = loadedModels.get(iteration.modelId);
  const missing = iteration.preset === 'imported' && !imported;
  if (missing) loadImportedModel(iteration.modelId);
  if (!missing) card.model = makeCardModel(iteration, state.mode);
  if (card.model) {
    card.model.getObjectByName('Surrounding site').visible = !floorMode() && iteration.siteContext !== false;
    paintMaterials(card);
    if (peopleEnabled(iteration)) animatePeople();
  }
  card.element.querySelector('.drawings-button').disabled = !card.model;
  for (const selector of ['.drawings-button', '.people-button', '.context-button']) {
    card.element.querySelector(selector).hidden = floorMode();
  }
  card.element.querySelector('.view-label').lastChild.textContent = floorMode() ? ' 3D STUDY' : ' 3D MODEL';
  if (iteration === active() && state.mode === 'build') renderBuildReadout(card.model?.userData);
  if (iteration === active()) {
    if (floorMode()) refreshFloorControls(iteration, card.model);
    drawSitePlan(card.model?.userData.sitePlan);
    renderFitStudy(card.model);
  }
  const size = card.model?.userData.size;
  card.element.querySelector('.dimensions').textContent = size ? `${Math.round(size.x)} × ${Math.round(size.z)} × ${Math.round(size.y)} m` : '—';
  for (const button of card.element.querySelectorAll('[data-export]')) button.disabled = !card.model;
  let message = '';
  if (missing) message = invalidModels.get(iteration.modelId) ?? 'Loading model…';
  else if (!viewer) message = '3D preview requires WebGL. Exports are still available.';
  setFallback(card, message);
  if (missing) viewer?.clear(card.canvas);
}

function queue(iteration, geometry = false, appearance = false) {
  const card = cards.get(iteration.id);
  if (!card) return;
  card.dirty ||= geometry;
  card.appearanceDirty ||= appearance;
  drawQueue.add(card);
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    for (const entry of drawQueue) {
      if (!entry.element.isConnected) continue;
      if (entry.dirty) {
        refreshModel(entry);
        entry.dirty = false;
      } else if (entry.appearanceDirty) paintMaterials(entry);
      entry.appearanceDirty = false;
      const projection = viewer?.draw(entry.canvas, entry.model, entry.iteration.view, false, { people: !floorMode() });
      const scale = entry.element.querySelector('.viewport-scale');
      if (projection) {
        const pixels = entry.canvas.clientWidth / entry.canvas.width / projection.unitsPerPixel;
        const size = [2, 5, 10, 20, 50, 100].find((length) => length * pixels > 32) ?? 100;
        scale.style.width = `${size * pixels}px`;
        scale.textContent = `${size} m`;
        scale.hidden = false;
      } else scale.hidden = true;
    }
    drawQueue.clear();
  });
}

let peopleFrame;
let previousPeopleFrame = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const peopleEnabled = (iteration) => !floorMode() && (iteration.peopleFlow ?? !reducedMotion.matches);
function animatePeople() {
  if (peopleFrame || document.hidden) return;
  peopleFrame = requestAnimationFrame((now) => {
    peopleFrame = undefined;
    const activeCards = [...cards.values()].filter(({ element, canvas, iteration, model }) =>
      peopleEnabled(iteration) && model && element.isConnected && canvas.clientWidth && canvas.clientHeight);
    const elapsed = now - previousPeopleFrame;
    if (elapsed >= 40) {
      previousPeopleFrame = now;
      if (!document.querySelector('dialog[open]')) {
        for (const card of activeCards) {
          const area = card.canvas.getBoundingClientRect();
          if (area.bottom < 0 || area.top > window.innerHeight) continue;
          card.peopleTime = (card.peopleTime ?? 0) + Math.min(.20, elapsed / 1000);
          card.model.getObjectByName('People for scale').userData.move(card.peopleTime);
          queue(card.iteration);
        }
      }
    }
    if (activeCards.length) animatePeople();
  });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) animatePeople(); });

function setView(iteration, view) {
  const targets = state.linked && state.compare ? concept().iterations : [iteration];
  for (const target of targets) {
    target.view = { ...view };
    queue(target);
  }
  scheduleSave();
}

function selectIteration(iteration) {
  if (iteration.id === active().id) return;
  concept().active = iteration.id;
  if (state.compare) {
    for (const card of cards.values()) {
      const selected = card.iteration.id === iteration.id;
      card.element.classList.toggle('is-active', selected);
      card.element.querySelector('.iteration-letter').setAttribute('aria-pressed', String(selected));
    }
  } else {
    renderCards();
  }
  renderStartingForm();
  renderParameters();
  save();
}

function bindCanvas(card) {
  const { canvas, iteration } = card;
  const pointers = new Map();
  function pan(dx, dy) {
    const view = iteration.view;
    const span = Math.max(1, canvas.clientHeight) * view.zoom;
    setView(iteration, {
      ...view,
      panX: (view.panX ?? 0) - dx / span,
      panY: (view.panY ?? 0) + dy / span,
    });
  }
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => {
    const touch = event.pointerType === 'touch';
    if (![0, 1, 2].includes(event.button) || pointers.size >= (touch ? 2 : 1)) return;
    if (event.button !== 0) event.preventDefault();
    selectIteration(iteration);
    pointers.set(event.pointerId, {
      x: event.clientX, y: event.clientY, pan: event.button !== 0 || event.shiftKey,
    });
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (pointers.size === 2) pan(dx / 2, dy / 2);
    else if (pointer.pan) pan(dx, dy);
    else {
      const view = iteration.view;
      setView(iteration, {
        ...view,
        azimuth: view.azimuth - dx * .008,
        elevation: cap(view.elevation + dy * .008, .08, 1.50),
      });
    }
  });
  canvas.addEventListener('lostpointercapture', (event) => pointers.delete(event.pointerId));
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    setView(iteration, { ...iteration.view, zoom: cap(iteration.view.zoom * Math.exp(-event.deltaY * .001), .65, 3.2) });
  }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    const deltas = { ArrowLeft: [-.13, 0, 0], ArrowRight: [.13, 0, 0], ArrowUp: [0, .13, 0], ArrowDown: [0, -.13, 0], '+': [0, 0, .15], '-': [0, 0, -.15] };
    const change = deltas[event.key];
    if (!change) return;
    event.preventDefault();
    if (event.shiftKey && event.key.startsWith('Arrow')) {
      pan(change[0] * 185, -change[1] * 185);
      return;
    }
    const view = iteration.view;
    setView(iteration, {
      ...view,
      azimuth: view.azimuth + change[0],
      elevation: cap(view.elevation + change[1], .08, 1.50),
      zoom: cap(view.zoom + change[2], .65, 3.2),
    });
  });
}

function makeCard(iteration) {
  const element = document.createElement('article');
  const selected = active() === iteration;
  element.className = 'iteration';
  element.classList.toggle('is-active', selected);
  element.innerHTML = `
    <header class="iteration-header">
      <button type="button" class="iteration-letter" aria-pressed="${selected}" aria-label="Select iteration ${letter(iteration)}">${letter(iteration)}</button>
      <input class="iteration-name" aria-label="Name of iteration ${letter(iteration)}" maxlength="60">
      <details class="iteration-menu">
        <summary class="icon-button" aria-label="Export iteration ${letter(iteration)}" title="Export iteration">${icon('download')}</summary>
        <div class="iteration-menu-content">
          <button type="button" data-export="obj">Maya · OBJ mesh</button>
          <button type="button" data-export="3dm">Rhino · 3DM mesh</button>
        </div>
      </details>
      <details class="iteration-menu">
        <summary class="icon-button" aria-label="Actions for iteration ${letter(iteration)}" title="Iteration actions">${icon('more')}</summary>
        <div class="iteration-menu-content">
          <button type="button" data-action="duplicate">Duplicate iteration</button>
          <button type="button" data-action="remove">Remove iteration</button>
        </div>
      </details>
    </header>
    <div class="viewport">
      <canvas tabindex="0" role="img" aria-label="Interactive 3D view of iteration ${letter(iteration)}. Use arrow keys to orbit, Shift plus arrow keys to pan, and plus or minus to zoom."></canvas>
      <span class="view-label">${icon('cube')} 3D MODEL</span>
      <span class="fallback" hidden></span>
      <span class="viewport-scale" hidden></span>
      <button type="button" class="icon-button context-button" aria-label="Site context" title="Toggle site context" aria-pressed="${iteration.siteContext !== false}">${icon('layers')}</button>
      <button type="button" class="icon-button fit-button" aria-label="Reset camera" title="Reset camera">${icon('fit')}</button>
    </div>
    <footer class="iteration-footer">
      <span class="type-pill"><span data-icon></span><span class="type-name"></span></span>
      <span class="dimensions"></span>
    </footer>
    <div class="iteration-tools">
      <button class="text-button drawings-button" type="button" aria-haspopup="dialog">Annotated drawings</button>
      <button class="text-button people-button" type="button" aria-pressed="${peopleEnabled(iteration)}" title="Play or pause 1.70 m scale figures">People flow</button>
      <span class="finish-caption" hidden><span class="finish-chip"></span><span class="finish-chip"></span><span class="finish-chip"></span><span class="finish-study-name"></span></span>
    </div>`;
  const canvas = element.querySelector('canvas');
  const card = { element, canvas, iteration };
  const people = element.querySelector('.people-button');
  people.onclick = () => {
    iteration.peopleFlow = !peopleEnabled(iteration);
    people.setAttribute('aria-pressed', String(iteration.peopleFlow));
    if (iteration.peopleFlow) animatePeople();
    save();
  };
  element.querySelector('.drawings-button').onclick = () => openStudyDrawings(card, viewer, concept().iterations[0], concept().name, state.mode);
  const context = element.querySelector('.context-button');
  context.onclick = () => {
    iteration.siteContext = iteration.siteContext === false;
    context.setAttribute('aria-pressed', String(iteration.siteContext));
    const surround = card.model?.getObjectByName('Surrounding site');
    if (surround) surround.visible = iteration.siteContext;
    queue(iteration);
    save();
  };
  element.querySelector('.iteration-letter').onclick = () => selectIteration(iteration);
  element.querySelector('.fit-button').onclick = () => setView(iteration, initialView(iteration.preset));
  const field = element.querySelector('.iteration-name');
  field.value = iteration.name;
  field.addEventListener('focus', () => selectIteration(iteration));
  field.addEventListener('change', () => {
    field.value = field.value.trim() || `Iteration ${letter(iteration)}`;
    iteration.name = field.value;
    syncIterationSelect();
    save();
  });
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') field.blur();
  });
  for (const menu of element.querySelectorAll('details')) {
    menu.addEventListener('toggle', () => {
      if (!menu.open) return;
      for (const other of document.querySelectorAll('.iteration-menu[open]')) if (other !== menu) other.open = false;
    });
  }
  for (const button of element.querySelectorAll('[data-export]')) button.onclick = () => exportIteration(card, button);
  const duplicate = element.querySelector('[data-action="duplicate"]');
  duplicate.disabled = concept().iterations.length >= maxIterations;
  duplicate.onclick = () => addIteration(iteration, false);
  const remove = element.querySelector('[data-action="remove"]');
  remove.disabled = concept().iterations.length < 2;
  remove.onclick = () => {
    const owner = concept();
    owner.iterations = owner.iterations.filter((choice) => choice.id !== iteration.id);
    if (owner.active === iteration.id) owner.active = owner.iterations[0].id;
    renderStudy();
    save();
  };
  bindCanvas(card);
  return card;
}

async function exportIteration(card, button) {
  if (!card.model) return;
  const format = button.dataset.export;
  const name = `${concept().name} - ${card.iteration.name}`;
  // Keep a separate model available if the user edits or switches studies while Rhino loads.
  const model = makeCardModel(card.iteration, state.mode, true);
  if (state.mode !== 'design' && !floorMode()) applyMaterialStudy(model, currentMaterialStudy(card.iteration));
  model.name = name;
  button.disabled = true;
  button.closest('details').open = false;
  notify(format === '3dm' ? 'Preparing Rhino export…' : 'Preparing OBJ export…');
  try {
    const file = format === '3dm' ? await to3dm(model) : toObj(model);
    download(file, name, format);
    notify(`${format.toUpperCase()} export ready.`);
  } catch (error) {
    console.error(error);
    notify('The export failed. Please try again.');
  } finally {
    disposeModel(model);
    button.disabled = !card.model;
  }
}

const resize = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const card = cards.get(entry.target.dataset.id);
    if (card) queue(card.iteration);
  }
});

function renderCards() {
  for (const { element, model } of cards.values()) {
    resize.unobserve(element);
    disposeModel(model);
  }
  cards.clear();
  const host = $('#iterations');
  host.classList.toggle('is-single', !state.compare || concept().iterations.length === 1);
  host.replaceChildren();
  const shown = state.compare ? concept().iterations : [active()];
  for (const iteration of shown) {
    const card = makeCard(iteration);
    card.element.dataset.id = iteration.id;
    cards.set(iteration.id, card);
    host.append(card.element);
    resize.observe(card.element);
    queue(iteration, true);
  }
}

function syncIterationSelect() {
  const menu = $('#single-select');
  menu.replaceChildren(...concept().iterations.map((iteration) => option(iteration.id, `${letter(iteration)} · ${iteration.name}`)));
  menu.value = active().id;
}

function renderStudy() {
  const count = concept().iterations.length;
  $('#study-count').textContent = `${count} ${count === 1 ? 'iteration' : 'iterations'}`;
  $('#add-iteration').disabled = count >= maxIterations;
  $('#add-iteration').lastChild.textContent = floorMode() ? ' Generate option' : state.mode === 'design' ? ' Add iteration' : ' Copy iteration';
  $('#add-iteration').title = count >= maxIterations ? `Each building supports up to ${maxIterations} iterations` : 'Generate a variation of the active iteration';
  $('#compare-mode').setAttribute('aria-pressed', String(state.compare));
  $('#single-mode').setAttribute('aria-pressed', String(!state.compare));
  $('#single-select-wrap').hidden = state.compare || count < 2;
  $('#link-views').hidden = !state.compare || count < 2;
  $('#link-views').setAttribute('aria-pressed', String(state.linked));
  $('#link-views').setAttribute('aria-label', 'Link views');
  syncIterationSelect();
  renderStartingForm();
  renderParameters();
  renderSketches();
  renderCards();
}

function addIteration(source, generate) {
  const owner = concept();
  if (owner.iterations.length >= maxIterations) return;
  const iteration = {
    ...source, id: id(), name: generate ? `${floorMode() ? 'Floor option' : 'Variation'} ${owner.iterations.length + 1}` : `${source.name.slice(0, 53)} copy`,
    params: { ...source.params }, view: { ...source.view },
    routes: structuredClone(source.routes), connections: structuredClone(source.connections),
    courtyard: structuredClone(source.courtyard), climate: { ...source.climate }, research: { ...source.research },
    materialStudies: structuredClone(source.materialStudies), build: structuredClone(source.build), form: { ...source.form },
    floorStudy: { ...floorDefaults(), ...source.floorStudy },
  };
  if (generate && state.mode === 'design') {
    for (const [key, , min, max] of specs(iteration)) {
      const range = max - min;
      const delta = Math.ceil(range * (.06 + Math.random() * .12)) * (Math.random() > .5 ? 1 : -1);
      let value = cap(iteration.params[key] + delta, min, max);
      if (value === iteration.params[key]) value = cap(iteration.params[key] - delta, min, max);
      iteration.params[key] = value;
    }
  }
  if (generate && floorMode()) {
    const settings = iteration.floorStudy;
    settings.variant = settings.variant % 1000 + 1;
    const layouts = Object.keys(floorLayouts);
    const cores = Object.keys(coreLayouts).filter((key) => key !== 'none');
    settings.layout = layouts[(layouts.indexOf(settings.layout) + 1) % layouts.length];
    if (settings.cores !== 'none') settings.cores = cores[(cores.indexOf(settings.cores) + 1) % cores.length];
  }
  owner.iterations.push(iteration);
  owner.active = iteration.id;
  renderStudy();
  save();
  const card = cards.get(iteration.id);
  card.element.scrollIntoView({ block: 'nearest' });
}

function configureConceptDialog(rename) {
  const dialog = $('#concept-dialog');
  const name = $('#concept-name');
  const select = $('#concept-preset');
  name.setCustomValidity('');
  dialog.dataset.rename = String(rename);
  $('#concept-title').textContent = rename ? 'Rename building' : 'New building';
  $('#concept-submit').textContent = rename ? 'Save name' : 'Create building';
  $('#concept-preset-field').hidden = rename;
  select.replaceChildren(...Object.entries(presets).map(([key, value]) => option(key, value.name)), option('other', 'Other'));
  $('#concept-other').replaceChildren(option('custom', customForm.name), ...state.models.map((record) => option(record.id, record.name)));
  updateConceptOrigin();
  $('#concept-site').hidden = rename;
  name.value = rename ? concept().name : '';
  dialog.showModal();
  name.focus();
}

function updateConceptOrigin() {
  const preset = $('#concept-preset').value;
  const rename = $('#concept-dialog').dataset.rename === 'true';
  $('#concept-other-field').hidden = rename || preset !== 'other';
  $('#concept-site').textContent = preset === 'other'
    ? 'The studio assigns a schematic junction or garden-edge site.'
    : sites[preset]?.name ?? '';
}

function setImportFeedback(message) {
  const feedback = $('#import-feedback');
  feedback.textContent = message;
  feedback.hidden = !message;
}

let importing = false;
let loadingStudioArena = false;
async function importFile(file, source) {
  if (!file || importing || (loadingStudioArena && !source)) return;
  const extension = file.name.split('.').at(-1).toLowerCase();
  const sketch = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(extension);
  if (!sketch && !['glb', 'obj', 'stl'].includes(extension)) {
    setImportFeedback('Choose a PNG, JPG, WebP, GIF, GLB, OBJ or STL file.');
    return;
  }
  if (file.size > referenceLimit(extension) || !file.size) {
    setImportFeedback(`Choose a nonempty file up to ${referenceLimit(extension) / 1024 ** 2} MB.`);
    return;
  }
  importing = true;
  const owner = concept();
  const record = { id: id(), name: (source ? 'Studio III Arena' : file.name).slice(0, 150), extension, source };
  const input = $('#file-input');
  input.disabled = true;
  $('#studio-arena').disabled = true;
  setImportFeedback('Reading file…');
  try {
    let parsed;
    if (sketch) {
      const image = await createImageBitmap(file);
      image.close();
    } else {
      parsed = await parseModel(file, extension);
    }
    try {
      await saveFile(record.id, file);
    } catch (error) {
      if (sketch) throw error;
      sessionModels.set(record.id, file);
    }
    if (sketch) {
      owner.sketches.push(record);
      renderSketches();
      save();
    } else {
      state.models.push(record);
      loadedModels.set(record.id, parsed);
      openModelBuilding(record);
    }
    if (sketch || !sessionModels.has(record.id)) {
      $('#import-dialog').close();
      notify(sketch ? 'Sketch added to this building.' : 'Model opened as a new building.');
    } else {
      $('#import-dialog').close();
      notify('Model opened for this session. Download the workspace to keep it.');
    }
  } catch (error) {
    console.error(error);
    setImportFeedback(`Could not import this file. ${error.message || 'Check the format or browser storage.'}`);
  } finally {
    importing = false;
    input.disabled = false;
    $('#studio-arena').disabled = false;
    input.value = '';
  }
}

function openModelBuilding(record) {
  let building = state.concepts.find(({ modelId }) => modelId === record.id);
  if (!building) {
    const name = record.name.replace(/\.(obj|glb|stl)$/i, '').trim() || 'Imported model';
    building = makeConcept('imported', name, record.id);
    state.concepts.push(building);
  }
  state.conceptId = building.id;
  settingsTab = 'form';
  renderConcepts();
  renderStudy();
  save();
}

const workspaceDialog = $('#workspace-dialog');
const workspaceInput = $('#workspace-input');
const workspaceFeedback = $('#workspace-feedback');
const workspaceButtons = [...workspaceDialog.querySelectorAll('button')];

async function transferWorkspace(message, run) {
  for (const button of workspaceButtons) button.disabled = true;
  workspaceFeedback.textContent = message;
  try {
    await run();
    workspaceDialog.close();
  } catch (error) {
    workspaceFeedback.textContent = error.message || 'The workspace file could not be transferred.';
  } finally {
    for (const button of workspaceButtons) button.disabled = false;
    workspaceInput.value = '';
  }
}

async function importWorkspace(file) {
  const { workspace, files } = copyWorkspace(await readWorkspaceFile(file), id);
  const { conceptId, compare, linked, mode } = workspace;
  const combined = { conceptId, compare, linked, mode,
    concepts: [...state.concepts, ...workspace.concepts], models: [...state.models, ...workspace.models] };
  if (files.length) await saveFiles(files);
  try {
    const durable = { ...combined, concepts: combined.concepts.filter(({ modelId }) => !sessionModels.has(modelId)),
      models: combined.models.filter(({ id }) => !sessionModels.has(id)) };
    localStorage.setItem(workspaceKey, JSON.stringify(durable));
  } catch {
    if (files.length) await removeFiles(files.map(([fileId]) => fileId));
    throw new Error('There is not enough browser storage to save the workspace.');
  }
  Object.assign(state, combined);
  clearTimeout(saveTimer);
  $('#save-status').textContent = 'Saved on this device';
  settingsTab = 'form';
  renderConcepts();
  renderStudy();
  const count = workspace.concepts.length;
  notify(count === 1 ? 'Imported 1 building.' : `Imported ${count} buildings.`);
}

insertIcons();
renderConcepts();
renderStudy();
save();

$('.workspace-mode').addEventListener('click', (event) => {
  const choice = event.target.closest('[data-workspace-mode]');
  if (!choice || state.mode === choice.dataset.workspaceMode) return;
  const rebuild = state.mode === 'build' || choice.dataset.workspaceMode === 'build' || floorMode() || floorMode(choice.dataset.workspaceMode);
  state.mode = choice.dataset.workspaceMode;
  renderModeSettings();
  $('#add-iteration').lastChild.textContent = floorMode() ? ' Generate option' : state.mode === 'design' ? ' Add iteration' : ' Copy iteration';
  for (const card of cards.values()) queue(card.iteration, rebuild, true);
  save();
});
$('.settings-tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) showSettingsTab(tab.id.slice(4));
});
$('.settings-tabs').addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = [...$('.settings-tabs').querySelectorAll('[role="tab"]:not([hidden])')];
  const current = tabs.indexOf(event.target);
  if (current < 0) return;
  event.preventDefault();
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
    : (current + tabs.length + (event.key === 'ArrowRight' ? 1 : -1)) % tabs.length;
  showSettingsTab(tabs[index].id.slice(4), true);
});
$('#compare-mode').onclick = () => { state.compare = true; renderStudy(); save(); };
$('#single-mode').onclick = () => { state.compare = false; renderStudy(); save(); };
$('#link-views').onclick = () => {
  state.linked = !state.linked;
  $('#link-views').setAttribute('aria-pressed', String(state.linked));
  if (state.linked) setView(active(), active().view);
  save();
};
$('#single-select').onchange = (event) => selectIteration(concept().iterations.find(({ id }) => id === event.target.value));
$('#add-iteration').onclick = () => addIteration(active(), state.mode === 'design' || floorMode());
$('#reset-parameters').onclick = () => {
  const iteration = active();
  Object.assign(iteration, buildingSettings(iteration.preset, iteration.site));
  renderParameters();
  queue(iteration, true);
  save();
};
$('#grounding').onchange = (event) => {
  const iteration = active();
  iteration.grounding = event.target.value;
  iteration.params.approach ??= 20;
  iteration.params.passageWidth ??= 21;
  renderParameters();
  queue(iteration, true);
  save();
};
$('#concept-select').onchange = (event) => {
  state.conceptId = event.target.value;
  renderStudy();
  save();
};
$('#new-concept').onclick = () => configureConceptDialog(false);
$('#rename-concept').onclick = () => configureConceptDialog(true);
$('#concept-form').onsubmit = (event) => {
  event.preventDefault();
  const nameInput = $('#concept-name');
  const dialog = $('#concept-dialog');
  const name = nameInput.value.trim();
  if (!name) {
    nameInput.setCustomValidity('Enter a building name.');
    nameInput.reportValidity();
    return;
  }
  if (dialog.dataset.rename === 'true') concept().name = name;
  else {
    const startingForm = $('#concept-preset').value;
    const choice = startingForm === 'other' ? $('#concept-other').value : startingForm;
    const created = makeConcept(formDetails(choice) ? choice : 'imported', name, formDetails(choice) ? undefined : choice);
    state.concepts.push(created);
    state.conceptId = created.id;
  }
  renderConcepts();
  renderStudy();
  save();
  dialog.close();
};
$('#concept-preset').onchange = updateConceptOrigin;
$('#concept-name').oninput = (event) => event.target.setCustomValidity('');
$('#open-workspace').onclick = () => {
  workspaceFeedback.textContent = '';
  workspaceDialog.showModal();
};
$('#export-workspace').onclick = () => transferWorkspace('Packing workspace and references…', async () => {
  const file = await makeWorkspaceFile(state, readReference);
  download(file, 'Fawn of Time Workspace', 'fawn');
  notify('Workspace file ready to share.');
});
$('#import-workspace').onclick = () => workspaceInput.click();
workspaceInput.onchange = () => {
  const [file] = workspaceInput.files;
  if (file) transferWorkspace('Opening workspace…', () => importWorkspace(file));
};
workspaceDialog.addEventListener('cancel', (event) => {
  if ($('#import-workspace').disabled) event.preventDefault();
});
$('#open-import').onclick = () => {
  setImportFeedback('');
  $('#import-dialog').showModal();
};
$('#studio-arena').onclick = async () => {
  if (importing || loadingStudioArena) return;
  const saved = state.models.find(({ source }) => source === studioArenaUrl);
  if (saved && !invalidModels.has(saved.id) && await Promise.resolve().then(() => readReference(saved.id)).catch(() => null)) {
    $('#import-dialog').close();
    openModelBuilding(saved);
    notify('Studio III Arena opened.');
    return;
  }
  loadingStudioArena = true;
  $('#studio-arena').disabled = true;
  $('#file-input').disabled = true;
  setImportFeedback('Loading the Studio III arena…');
  try {
    const response = await fetch(studioArenaUrl, { credentials: 'omit', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const file = new File([await response.blob()], 'studio-iii-arena.obj', { type: 'text/plain' });
    await importFile(file, studioArenaUrl);
  } catch {
    setImportFeedback('The Studio III arena could not be loaded. Check your connection and try again.');
  } finally {
    loadingStudioArena = false;
    $('#studio-arena').disabled = false;
    $('#file-input').disabled = false;
  }
};
$('#file-input').onchange = (event) => importFile(event.target.files[0]);
const dropzone = $('#dropzone');
dropzone.addEventListener('dragover', (event) => {
  event.preventDefault();
  dropzone.classList.add('is-over');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-over'));
dropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  dropzone.classList.remove('is-over');
  importFile(event.dataTransfer.files[0]);
});
$('#import-dialog').addEventListener('cancel', (event) => {
  if (importing || loadingStudioArena) event.preventDefault();
});
$('#sketch-dialog').addEventListener('close', () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  $('#sketch-image').removeAttribute('src');
});
document.addEventListener('click', (event) => {
  const closer = event.target.closest('[data-close]');
  if (closer && !((importing || loadingStudioArena) && closer.dataset.close === 'import-dialog')) document.getElementById(closer.dataset.close).close();
  if (!event.target.closest('.iteration-menu')) {
    for (const menu of document.querySelectorAll('.iteration-menu[open]')) menu.open = false;
  }
});
window.addEventListener('pagehide', save);
