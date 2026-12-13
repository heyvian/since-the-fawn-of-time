import { referenceLimit } from './assets.js';
import { coreLayouts, floorDefaults, floorLayouts, programmeTypes, sourceAxes, sourceUnits } from './floor-study.js';
import { buildDefaults, crossingTypes, structuralSystems } from './build-study.js';
import { climateDefaults, months } from './climate.js';
import { beadsFor, bridgeLayouts, bridgePlans, courtyardPrograms, crownForms, entranceForms, facadeFields, glazingStyles, linkForms, networkPalettes, panelSizeLimits, panelSizesFor, printCourses, printScopes,
  reliefPatterns, roofUses, routeDefaults, routeForms, routeLandings, routePatterns, routeStudyDefaults,
  routeUses, sites, terraceDoorTypes, tiers, towerLinkDefaults, towerPrograms, towerStudyDefaults } from './connections.js';
import { critique, formDetails, grounding, importedDefaults } from './design/catalog.js';
import { languages } from './design/precedents.js';
import { defaultMaterialStudy, finishCatalog, massingGlazing, palettes, resolveMaterialStudy, zones } from './materials.js';
import { researchDefaults } from './research.js';
import { shellDefaults, shellProfiles } from './shell-study.js';

const encoder = new TextEncoder();
const signature = encoder.encode('FAWN001\n');
const prefixBytes = signature.length + 4;
const maxIndexBytes = 8 * 1024 * 1024;
const modelTypes = { glb: 'model/gltf-binary', obj: 'text/plain', stl: 'model/stl' };
const imageTypes = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const fileTypes = { ...modelTypes, ...imageTypes };

export const maxIterations = 12;

export function buildingSettings(preset, site) {
  const definition = formDetails(preset);
  return {
    site,
    grounding: definition?.ground ?? 'landform',
    params: { approach: 20, passageWidth: 21, ...(definition?.defaults ?? importedDefaults) },
    routes: routeDefaults(site),
    connections: preset === 'tower' ? structuredClone(towerLinkDefaults) : undefined,
    courtyard: preset === 'tower' ? { use: 'seasonal', area: 68 } : undefined,
    climate: { ...climateDefaults },
    research: { ...researchDefaults },
    form: { rotation: 0, boundary: 'fit', palette: 'maya', glazing: 'opaque' },
    floorStudy: floorDefaults(),
  };
}

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
const text = (value) => typeof value === 'string' && value.length > 0 && value.length <= 200;
const choice = (value, choices) => typeof value === 'string' && Object.hasOwn(choices, value);

function check(condition, message = 'The workspace contains invalid or unsupported settings.') {
  if (!condition) throw new Error(message);
}

function settingsMatch(value, defaults) {
  return object(value) && Object.entries(defaults).every(([key, initial]) => {
    if (typeof initial === 'number') return number(value[key], -1000, 1000);
    if (object(initial)) return settingsMatch(value[key], initial);
    return initial === undefined || typeof value[key] === typeof initial;
  });
}

function collect(records, types, references) {
  check(Array.isArray(records), 'The workspace reference list is invalid.');
  for (const record of records) {
    check(object(record) && text(record.id) && text(record.name) && choice(record.extension, types),
      'The workspace includes an invalid reference.');
    const existing = references.get(record.id);
    check(!existing || (existing.name === record.name && existing.extension === record.extension),
      'The workspace contains conflicting references.');
    references.set(record.id, record);
  }
}

function iterationIsValid(iteration, building, defaults, models) {
  if (!object(iteration) || !text(iteration.id) || !text(iteration.name)
    || iteration.preset !== building.preset || iteration.site !== building.site
    || iteration.modelId !== building.modelId || (iteration.preset === 'imported' && !models.has(iteration.modelId))
    || !choice(iteration.grounding, grounding[iteration.preset])) return false;

  const { params, climate, research, form, view, routes, connections, courtyard, build, materialStudies } = iteration;
  const newParams = building.preset === 'imported' ? params
    : { ...shellDefaults, ...(building.preset === 'tower' ? towerStudyDefaults : {}), ...params,
      ...(building.preset === 'tower' ? panelSizesFor(params) : {}) };
  const nextForm = { palette: 'maya', glazing: 'opaque', ...form };
  if (!settingsMatch(newParams, defaults.params) || !settingsMatch(climate, defaults.climate)
    || !settingsMatch(research, defaults.research) || !settingsMatch(nextForm, defaults.form)
    || !object(view) || !Number.isFinite(view.azimuth) || !Number.isFinite(view.elevation) || !number(view.zoom, .1, 10)
    || ['panX', 'panY'].some((key) => view[key] !== undefined && !Number.isFinite(view[key]))
    || !object(routes) || !settingsMatch(build, buildDefaults())) return false;
  if (!['width', 'depth', 'height'].every((key) => number(params[key], 1, 300))
    || !Number.isInteger(climate.month) || !number(climate.month, 0, months.length - 1)
    || !['fit', 'overhang'].includes(nextForm.boundary) || !choice(nextForm.palette, networkPalettes) || !choice(nextForm.glazing, massingGlazing)
    || !choice(build.system, structuralSystems) || !number(build.span, 1, 60)) return false;
  const study = { ...floorDefaults(), ...iteration.floorStudy };
  if (iteration.floorStudy !== undefined && !object(iteration.floorStudy)) return false;
  if (!(study.height === 0 || number(study.height, 2, 12)) || !number(study.datum, -8, 8)
    || !number(study.setback, 0, 4) || !number(study.density, 0, 100)
    || !Number.isInteger(study.variant) || !number(study.variant, 1, 1000)
    || !Number.isInteger(study.level) || !number(study.level, 0, 119)
    || !choice(study.layout, floorLayouts) || !choice(study.cores, coreLayouts) || !choice(study.programme, programmeTypes)
    || !['stack', 'level'].includes(study.display) || !['ghost', 'hidden'].includes(study.shell)
    || (nextForm.sourceUp !== undefined && !choice(nextForm.sourceUp, sourceAxes))
    || (nextForm.sourceUnits !== undefined && !choice(nextForm.sourceUnits, sourceUnits))) return false;
  if (building.preset !== 'imported' && (!choice(params.language, languages)
    || !choice(newParams.shellProfile, shellProfiles) || !number(newParams.shellRise, 0, 100) || !number(newParams.shellGauge, 12, 64)
    || !['sheltered', 'vented', 'neutral'].includes(params.sanctuary))) return false;
  if (critique[building.preset] && !choice(params.scenario, critique[building.preset].choices)) return false;

  if (Object.keys(routes).length !== Object.keys(tiers).length
    || !Object.keys(tiers).every((key) => {
      const route = { ...routeStudyDefaults, ...routes[key] };
      return settingsMatch(route, defaults.routes[key])
        && choice(route.mode, routeForms) && choice(route.pattern, routePatterns)
        && choice(route.use, routeUses) && choice(route.landing, routeLandings) && choice(route.entrance, entranceForms)
        && Number.isInteger(route.variation) && number(route.variation, 0, 12) && number(route.furnishings, 0, 100)
        && number(route.width, 1, 32) && choice(build.crossings[key], crossingTypes)
        && (building.preset !== 'tower' || choice(route.program, towerPrograms));
    })) return false;

  if (building.preset === 'tower' && (!number(params.towerPitch, 20, 60) || !number(params.rooms, 1, 20)
    || !number(newParams.towerLean, -12, 12) || !number(newParams.podiumCut, 0, 65) || !number(newParams.cutBearing, -180, 180)
    || !number(newParams.atriumOpening, 0, 100) || !number(newParams.atriumSpread, 0, 100)
    || !choice(newParams.terraceDoor, terraceDoorTypes)
    || !number(newParams.claddingRelief, -60, 60) || !number(newParams.windowRelief, -60, 60)
    || !choice(newParams.claddingPattern, reliefPatterns) || !choice(newParams.windowPattern, reliefPatterns)
    || !choice(newParams.glazingStyle, glazingStyles) || !choice(newParams.roofUse, roofUses)
    || !choice(newParams.crownForm, crownForms) || !number(newParams.roofWind, 0, 100)
    || !number(newParams.contextEcho, 0, 100)
    || !number(newParams.towerSpiral, -120, 120) || !number(newParams.towerSlump, 0, 100)
    || !number(newParams.towerPlacement, -180, 180) || !number(newParams.towerSpacing, 0, 100)
    || !number(newParams.roofGrowth, 0, 100) || !number(newParams.roofRise, 0, 100)
    || !choice(newParams.claddingField, facadeFields) || !choice(newParams.glazingField, facadeFields)
    || !number(newParams.claddingPanelSize, panelSizeLimits.min, panelSizeLimits.max)
    || !number(newParams.glazingPanelSize, panelSizeLimits.min, panelSizeLimits.max)
    || !number(newParams.printAmount, 0, 100) || !choice(newParams.printCourse, printCourses)
    || !choice(newParams.printScope, printScopes)
    || !(beadsFor(params) === .5 || Number.isInteger(beadsFor(params)) && number(beadsFor(params), 1, 10))
    || !number(newParams.seamRotation, -180, 180) || !number(newParams.seamStagger, 0, 100)
    || !object(connections) || Object.keys(connections).length !== 2
    || !settingsMatch({ sky: { layout: 'parallel', plan: 'bow', ...connections.sky }, roof: { plan: 'bow', ...connections.roof } }, defaults.connections)
    || !choice(connections.sky.layout ?? 'parallel', bridgeLayouts)
    || !Object.values(connections).every((link) => choice(link.mode, linkForms) && choice(link.plan ?? 'bow', bridgePlans) && number(link.width, 1, 32))
    || !number(connections.sky.count, 1, 6)
    || !settingsMatch(courtyard, defaults.courtyard) || !choice(courtyard.use, courtyardPrograms))) return false;
  if (building.preset === 'casino' && !number(params.civicPitch, 20, 70)) return false;
  if (!Array.isArray(materialStudies) || !materialStudies.length || materialStudies.length > 12) return false;
  const materialDefaults = defaultMaterialStudy(building.preset);
  const materialIds = new Set(materialStudies.map((study) => study?.id));
  return materialIds.size === materialStudies.length && materialIds.has(iteration.activeMaterial)
    && materialStudies.every((study) => settingsMatch(study, materialDefaults) && text(study.id) && text(study.name)
      && choice(study.palette, palettes) && Object.keys(study.zones).length === Object.keys(zones).length
      && Object.keys(zones).every((zone) => choice(study.zones[zone], finishCatalog)));
}

function inspect(workspace) {
  check(object(workspace) && Array.isArray(workspace.concepts) && workspace.concepts.length
    && ['design', 'materials', 'build', 'floors', 'programme'].includes(workspace.mode)
    && typeof workspace.compare === 'boolean' && typeof workspace.linked === 'boolean',
  'The file does not contain a valid Fawn of Time workspace.');
  const references = new Map();
  collect(workspace.models, modelTypes, references);
  const modelIds = new Set(references.keys());
  const buildingIds = new Set();
  for (const building of workspace.concepts) {
    check(object(building) && text(building.id) && text(building.name) && !buildingIds.has(building.id)
      && choice(building.preset, grounding) && choice(building.site, sites)
      && Array.isArray(building.iterations) && building.iterations.length > 0 && building.iterations.length <= maxIterations
      && (building.preset === 'imported' ? modelIds.has(building.modelId) : building.modelId === undefined));
    buildingIds.add(building.id);
    const defaults = buildingSettings(building.preset, building.site);
    check(building.iterations.every((iteration) => iterationIsValid(iteration, building, defaults, modelIds)));
    const iterationIds = new Set(building.iterations.map(({ id }) => id));
    check(iterationIds.size === building.iterations.length && iterationIds.has(building.active));
    collect(building.sketches, imageTypes, references);
  }
  check(buildingIds.has(workspace.conceptId));
  return references;
}

// The index describes the workspace and the order of its raw attachments.
export async function makeWorkspaceFile(state, getFile) {
  const workspace = structuredClone(state);
  const references = inspect(workspace);
  const files = [];
  const assets = [];
  for (const [id, { name, extension }] of references) {
    const file = await getFile(id);
    check(file && number(file.size, 1, referenceLimit(extension)), `The reference “${name}” is unavailable on this device.`);
    assets.push({ id, size: file.size });
    files.push(file);
  }
  const index = encoder.encode(JSON.stringify({ workspace, assets }));
  check(index.length <= maxIndexBytes, 'The workspace settings are too large to archive.');
  const prefix = new Uint8Array(prefixBytes);
  prefix.set(signature);
  new DataView(prefix.buffer).setUint32(signature.length, index.length, true);
  return new Blob([prefix, index, ...files], { type: 'application/octet-stream' });
}

export async function readWorkspaceFile(file) {
  const prefix = new Uint8Array(await file.slice(0, prefixBytes).arrayBuffer());
  check(prefix.length === prefixBytes && signature.every((byte, i) => byte === prefix[i]),
    'Choose a .fawn workspace file saved by this version of Fawn of Time.');
  const indexSize = new DataView(prefix.buffer).getUint32(signature.length, true);
  let offset = prefixBytes + indexSize;
  check(indexSize > 0 && indexSize <= maxIndexBytes && offset <= file.size, 'The workspace file is incomplete.');
  let index;
  try {
    index = JSON.parse(await file.slice(prefixBytes, offset).text());
  } catch {
    throw new Error('The workspace settings could not be read.');
  }
  check(object(index), 'The workspace settings could not be read.');
  const { workspace, assets } = index;
  const references = inspect(workspace);
  check(Array.isArray(assets) && assets.length === references.size, 'The workspace reference list is incomplete.');

  const files = new Map();
  for (const asset of assets) {
    const record = object(asset) && references.get(asset.id);
    check(record && !files.has(asset.id) && Number.isInteger(asset.size) && number(asset.size, 1, referenceLimit(record.extension))
      && offset + asset.size <= file.size, 'The workspace has an incomplete or invalid attachment.');
    const end = offset + asset.size;
    files.set(asset.id, file.slice(offset, end, fileTypes[record.extension]));
    offset = end;
  }
  check(offset === file.size, 'The workspace file has unexpected extra data.');
  return { workspace, files };
}

export function copyWorkspace({ workspace, files }, newId) {
  const references = new Map([...files].map(([id, file]) => [id, { id: newId(), file }]));
  const referenceId = (id) => references.get(id)?.id;
  const copyReference = (record) => ({ ...record, id: referenceId(record.id) });
  const buildings = new Map(workspace.concepts.map((building) => {
    const iterations = new Map(building.iterations.map((iteration) => [iteration.id, {
      ...iteration, id: newId(), modelId: referenceId(iteration.modelId),
      ...(building.preset !== 'imported' ? { params: { ...shellDefaults,
        ...(building.preset === 'tower' ? towerStudyDefaults : {}), ...iteration.params,
        ...(building.preset === 'tower' ? { ...panelSizesFor(iteration.params), beadsPerFloor: beadsFor(iteration.params) } : {}) } } : {}),
      form: { palette: 'maya', glazing: 'opaque', ...iteration.form },
      materialStudies: iteration.materialStudies.map((study) => resolveMaterialStudy(study, building.preset)),
      routes: Object.fromEntries(Object.entries(iteration.routes).map(([tier, route]) => [tier, { ...routeStudyDefaults, ...route }])),
      ...(building.preset === 'tower' ? {
        connections: { sky: { layout: 'parallel', plan: 'bow', ...iteration.connections.sky },
          roof: { plan: 'bow', ...iteration.connections.roof } } } : {}),
    }]));
    return [building.id, { ...building, id: newId(), modelId: referenceId(building.modelId),
      active: iterations.get(building.active).id, iterations: [...iterations.values()], sketches: building.sketches.map(copyReference) }];
  }));
  return {
    workspace: { ...workspace, conceptId: buildings.get(workspace.conceptId).id, concepts: [...buildings.values()],
      models: workspace.models.map(copyReference) },
    files: [...references.values()].map(({ id, file }) => [id, file]),
  };
}
