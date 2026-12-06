import { buildModel, customForm, disposeModel, formDetails, grounding, importedDefaults, parameterSpecs, parseModel, presets } from './models.js';
import { routeDefaults, sites, towerLinkDefaults } from './connections.js';
import { climateAt, climateControls, climateDefaults, climateSource, months } from './climate.js';
import { researchDefaults, researchPrinciples } from './research.js';
import { renderStudyDrawings } from './study-drawings.js';
import { drawSitePlan, renderConnectionControls } from './connection-controls.js';
import { createViewer, initialView } from './viewer.js';
import { download, to3dm, toObj } from './export.js';
import { getFile, removeFile, saveFile } from './assets.js';
import { icon, insertIcons } from './icons.js';

const $ = (selector) => document.querySelector(selector);
const id = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const cap = (value, min, max) => Math.min(max, Math.max(min, value));
const workspaceKey = 'fawn-of-time-studio-v1';
const maxIterations = 12;
const studioArenaUrl = 'https://fawnlchan-hue.github.io/studio-III-thoughts/data/arena.obj';

function presetDetails(iteration) {
  if (iteration.preset !== 'imported') return formDetails(iteration.preset);
  const record = state.models.find(({ id }) => id === iteration.modelId);
  return { name: record?.name ?? 'Imported model', caption: 'Imported mesh', icon: 'cube', defaults: importedDefaults };
}

function buildingSettings(preset, site) {
  const definition = formDetails(preset);
  return {
    site,
    grounding: definition?.ground ?? 'landform',
    params: { approach: 20, passageWidth: 21, ...(definition?.defaults ?? importedDefaults) },
    routes: routeDefaults(site),
    connections: preset === 'tower' ? structuredClone(towerLinkDefaults) : undefined,
    courtyard: preset === 'tower' ? { use: 'terrace', area: 68 } : undefined,
    climate: { ...climateDefaults },
    research: { ...researchDefaults },
  };
}

function makeIteration(preset, name, modelId, site) {
  return { id: id(), preset, name, modelId, ...buildingSettings(preset, site), view: initialView() };
}

function makeConcept(preset, name, modelId) {
  const site = presets[preset] ? preset : Math.random() < .5 ? 'junction' : 'garden';
  const first = makeIteration(preset, preset === 'arena' ? 'Arena baseline' : 'Baseline', modelId, site);
  return { id: id(), name, preset, modelId, site, active: first.id, iterations: [first], sketches: [] };
}

function initialState() {
  const concept = makeConcept('arena', 'Arena study');
  const baseline = concept.iterations[0];
  baseline.name = 'Folded canopy';
  Object.assign(baseline.params, { gesture: 36, fluidity: 28 });
  const option = makeIteration('arena', 'Open canopy', undefined, 'arena');
  Object.assign(option.params, { width: 143, depth: 103, height: 40, gesture: 96, fluidity: 96, ground: 48 });
  option.grounding = 'lift';
  concept.iterations.push(option);
  return { conceptId: concept.id, concepts: [concept], models: [], compare: true, linked: true };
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
            iteration.params = { ...defaults.params, ...iteration.params };
            iteration.climate = { ...defaults.climate, ...iteration.climate };
            iteration.research = { ...defaults.research, ...iteration.research };
            if (preset === 'tower') iteration.courtyard = { ...defaults.courtyard, ...iteration.courtyard };
            for (const field of ['routes', 'connections']) {
              if (!defaults[field]) continue;
              iteration[field] = Object.fromEntries(Object.entries(defaults[field])
                .map(([key, settings]) => [key, { ...settings, ...iteration[field]?.[key] }]));
            }
          }
          return migrated;
        });
      });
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
const invalidModels = new Set();
const drawQueue = new Set();
let frame = 0;
let saveTimer;
let toastTimer;
let previewUrl;
let settingsTab = 'form';

function save() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(workspaceKey, JSON.stringify(state));
    $('#save-status').textContent = 'Saved on this device';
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
  output.textContent = `${input.value}${suffix === 'm' ? ' ' : ''}${suffix}`;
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
  const next = active().preset !== 'tower' && tab === 'links' ? 'form' : tab;
  settingsTab = next;
  $('#tab-links').hidden = active().preset !== 'tower';
  for (const button of document.querySelectorAll('.settings-tabs [role="tab"]')) {
    const current = button.id === `tab-${next}`;
    button.setAttribute('aria-selected', String(current));
    button.tabIndex = current ? 0 : -1;
    document.getElementById(button.getAttribute('aria-controls')).hidden = !current;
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
  for (const spec of climateControls) host.append(sliderRow('climate', spec, values, () => { refresh(); changed(false); }));
  const source = document.createElement('a');
  source.href = climateSource;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.className = 'climate-source';
  source.textContent = '2025 hourly observations · Calgary Intl A';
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
  $('#parameters').replaceChildren(...all.filter((spec) => !isSite(spec)).map(sliderFor));
  $('#site-parameters').replaceChildren(...all.filter(isSite).map(sliderFor));
  const ground = $('#grounding');
  ground.replaceChildren(...Object.entries(grounding[iteration.preset]).map(([value, label]) => option(value, label)));
  ground.value = iteration.grounding;
  renderConnectionControls(iteration, sliderRow, changed);
  renderClimate(iteration, changed);
  renderResearch(iteration, changed);
  showSettingsTab(settingsTab);
  drawSitePlan(cards.get(iteration.id)?.model?.userData.sitePlan);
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
        await removeFile(sketch.id);
        const owner = state.concepts.find(({ sketches }) => sketches.includes(sketch));
        if (owner) owner.sketches = owner.sketches.filter((item) => item !== sketch);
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
    invalidModels.add(modelId);
    return;
  }
  const request = getFile(modelId).then(async (file) => {
    if (!file) throw new Error('Missing model file.');
    loadedModels.set(modelId, await parseModel(file, record.extension));
  }).catch(() => { invalidModels.add(modelId); }).finally(() => {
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
  if (!missing) card.model = buildModel(iteration, imported);
  if (iteration === active()) drawSitePlan(card.model?.userData.sitePlan);
  const size = card.model?.userData.size;
  card.element.querySelector('.dimensions').textContent = size ? `${Math.round(size.x)} × ${Math.round(size.z)} × ${Math.round(size.y)} m` : '—';
  for (const button of card.element.querySelectorAll('[data-export]')) button.disabled = !card.model;
  let message = '';
  if (missing) message = invalidModels.has(iteration.modelId) ? 'Model unavailable. Import the file again.' : 'Loading model…';
  else if (!viewer) message = '3D preview requires WebGL. Exports are still available.';
  setFallback(card, message);
  if (missing) viewer?.clear(card.canvas);
}

function queue(iteration, geometry = false) {
  const card = cards.get(iteration.id);
  if (!card) return;
  card.dirty ||= geometry;
  drawQueue.add(card);
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    for (const entry of drawQueue) {
      if (!entry.element.isConnected) continue;
      if (entry.dirty) {
        refreshModel(entry);
        entry.dirty = false;
      }
      viewer?.draw(entry.canvas, entry.model, entry.iteration.view);
      renderStudyDrawings(entry, viewer, concept().iterations[0]);
    }
    drawQueue.clear();
  });
}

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
  let pointer;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointer) return;
    selectIteration(iteration);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    const { azimuth, elevation, zoom } = iteration.view;
    setView(iteration, {
      azimuth: azimuth - (event.clientX - pointer.x) * .008,
      elevation: cap(elevation + (event.clientY - pointer.y) * .008, .08, 1.50),
      zoom,
    });
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = undefined; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    setView(iteration, { ...iteration.view, zoom: cap(iteration.view.zoom * Math.exp(-event.deltaY * .001), .65, 3.2) });
  }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    const deltas = { ArrowLeft: [-.13, 0, 0], ArrowRight: [.13, 0, 0], ArrowUp: [0, .13, 0], ArrowDown: [0, -.13, 0], '+': [0, 0, .15], '-': [0, 0, -.15] };
    const change = deltas[event.key];
    if (!change) return;
    event.preventDefault();
    const { azimuth, elevation, zoom } = iteration.view;
    setView(iteration, { azimuth: azimuth + change[0], elevation: cap(elevation + change[1], .08, 1.50), zoom: cap(zoom + change[2], .65, 3.2) });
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
      <canvas tabindex="0" role="img" aria-label="Interactive 3D view of iteration ${letter(iteration)}. Use arrow keys to orbit and plus or minus to zoom."></canvas>
      <span class="view-label">${icon('cube')} 3D MODEL</span>
      <span class="fallback" hidden></span>
      <button type="button" class="icon-button fit-button" aria-label="Reset camera" title="Reset camera">${icon('fit')}</button>
    </div>
    <footer class="iteration-footer">
      <span class="type-pill"><span data-icon></span><span class="type-name"></span></span>
      <span class="dimensions"></span>
    </footer>
    <details class="study-drawings">
      <summary>Annotated drawings</summary>
      <div class="drawing-views">
        <figure><figcaption>Site plan</figcaption><canvas class="drawing-plan" width="480" height="294" role="img" aria-label="Diagram of the three site approaches"></canvas></figure>
        <figure><figcaption>South elevation</figcaption><canvas class="drawing-elevation" role="img" aria-label="Orthographic south elevation"></canvas></figure>
      </div>
      <dl class="drawing-notes"></dl>
    </details>`;
  const canvas = element.querySelector('canvas');
  const card = { element, canvas, iteration };
  const drawings = element.querySelector('.study-drawings');
  drawings.open = iteration.drawingsOpen === true;
  drawings.addEventListener('toggle', () => {
    iteration.drawingsOpen = drawings.open;
    if (drawings.open) queue(iteration);
    scheduleSave();
  });
  element.querySelector('.iteration-letter').onclick = () => selectIteration(iteration);
  element.querySelector('.fit-button').onclick = () => setView(iteration, initialView());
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
  const model = buildModel(card.iteration, loadedModels.get(card.iteration.modelId));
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
  host.classList.toggle('is-single', !state.compare);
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
    ...source, id: id(), name: generate ? `Variation ${owner.iterations.length + 1}` : `${source.name.slice(0, 53)} copy`,
    params: { ...source.params }, view: { ...source.view },
    routes: structuredClone(source.routes), connections: structuredClone(source.connections),
    courtyard: structuredClone(source.courtyard), climate: { ...source.climate }, research: { ...source.research },
  };
  if (generate) {
    for (const [key, , min, max] of specs(iteration)) {
      const range = max - min;
      const delta = Math.ceil(range * (.06 + Math.random() * .12)) * (Math.random() > .5 ? 1 : -1);
      let value = cap(iteration.params[key] + delta, min, max);
      if (value === iteration.params[key]) value = cap(iteration.params[key] - delta, min, max);
      iteration.params[key] = value;
    }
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
  if (file.size > 25 * 1024 * 1024 || !file.size) {
    setImportFeedback('Choose a nonempty file up to 25 MB.');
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
    await saveFile(record.id, file);
    if (sketch) {
      owner.sketches.push(record);
      renderSketches();
      save();
    } else {
      state.models.push(record);
      loadedModels.set(record.id, parsed);
      save();
    }
    $('#import-dialog').close();
    notify(sketch ? 'Sketch added to this building.' : 'Model added. Choose New building → Other to use it.');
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

insertIcons();
renderConcepts();
renderStudy();
save();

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
$('#add-iteration').onclick = () => addIteration(active(), true);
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
$('#open-import').onclick = () => {
  setImportFeedback('');
  $('#import-dialog').showModal();
};
$('#studio-arena').onclick = async () => {
  if (importing || loadingStudioArena) return;
  const saved = state.models.find(({ source }) => source === studioArenaUrl);
  if (saved && !invalidModels.has(saved.id)) {
    $('#import-dialog').close();
    notify('Studio III Arena is available under New building → Other.');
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
