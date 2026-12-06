import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDefaults } from '../build-study.js';
import { defaultMaterialStudy } from '../materials.js';
import { buildingSettings, copyWorkspace, makeWorkspaceFile, readWorkspaceFile } from '../workspace-file.js';

function building(id, preset, site, modelId) {
  const settings = buildingSettings(preset, site);
  return {
    id, name: id, preset, site, modelId, active: id + '-2', sketches: [],
    iterations: [1, 2].map((index) => ({
      ...structuredClone(settings), id: id + '-' + index, name: 'Iteration ' + index, preset, modelId,
      view: { azimuth: .6, elevation: .48, zoom: 1.1 + .15 * index, panX: .11, panY: -.25 },
      materialStudies: [defaultMaterialStudy(preset)], activeMaterial: 'base', build: buildDefaults(),
    })),
  };
}

function example() {
  const tower = building('Tower', 'tower', 'tower');
  const imported = building('Imported object', 'imported', 'garden', 'shape');
  tower.sketches.push({ id: 'plan', name: 'Site plan.png', extension: 'png' });
  Object.assign(tower.iterations[1].form, { rotation: -35, boundary: 'overhang' });
  tower.iterations[1].form.glazing = 'clear';
  tower.iterations[1].climate.wind = 80;
  tower.iterations[1].connections.sky.mode = 'fabric';
  tower.iterations[1].connections.sky.plan = 'straight';
  tower.iterations[1].build.crossings.low = 'tunnel';
  Object.assign(tower.iterations[1].params, { claddingPanelSize: 120, glazingPanelSize: 360 });
  const state = { conceptId: tower.id, concepts: [tower, imported], models: [{ id: 'shape', name: 'Object.obj', extension: 'obj' }],
    mode: 'build', linked: false, compare: true };
  return { state, files: new Map([['plan', new Blob([new Uint8Array([4, 9, 8])])], ['shape', new Blob(['v 0 0 0'])]]) };
}

test('a workspace file preserves every iteration setting and reference byte', async () => {
  const { state, files } = example();
  const file = await makeWorkspaceFile(state, (id) => files.get(id));
  const unpacked = await readWorkspaceFile(file);
  assert.deepEqual(unpacked.workspace, JSON.parse(JSON.stringify(state)));
  assert.deepEqual([...unpacked.files.keys()], ['shape', 'plan']);
  for (const [id, original] of files) {
    assert.deepEqual(await unpacked.files.get(id).arrayBuffer(), await original.arrayBuffer());
  }
  assert.equal(unpacked.files.get('plan').type, 'image/png');

  let nextId = 0;
  const imported = copyWorkspace(unpacked, () => 'new' + ++nextId);
  assert.notEqual(imported.workspace.conceptId, state.conceptId);
  assert.equal(imported.workspace.conceptId, imported.workspace.concepts[0].id);
  assert.equal(imported.workspace.concepts[0].active, imported.workspace.concepts[0].iterations[1].id);
  const importedModelId = imported.workspace.models[0].id;
  assert.notEqual(importedModelId, 'shape');
  assert.equal(imported.workspace.concepts[1].modelId, importedModelId);
  assert.ok(imported.workspace.concepts[1].iterations.every(({ modelId }) => modelId === importedModelId));
  assert.ok(imported.files.some(([id]) => id === importedModelId));
  assert.equal(imported.workspace.concepts[0].iterations[1].form.rotation, -35);
  const { claddingPanelSize, glazingPanelSize } = imported.workspace.concepts[0].iterations[1].params;
  assert.deepEqual([claddingPanelSize, glazingPanelSize], [120, 360]);
});

test('earlier workspaces use the shared panel width for both materials', async () => {
  const { state, files } = example();
  const prior = state.concepts[0].iterations[0].params;
  delete prior.claddingPanelSize;
  delete prior.glazingPanelSize;
  prior.fieldScale = 75;
  state.concepts[0].iterations[0].materialStudies[0].zones.glazing = 'bronze';
  const file = await makeWorkspaceFile(state, (id) => files.get(id));
  let nextId = 0;
  const { workspace } = copyWorkspace(await readWorkspaceFile(file), () => `new${++nextId}`);
  const { claddingPanelSize, glazingPanelSize } = workspace.concepts[0].iterations[0].params;
  assert.deepEqual([claddingPanelSize, glazingPanelSize], [154, 154]);
  assert.equal(workspace.concepts[0].iterations[0].materialStudies[0].zones.glazing, 'bronzeGlass');
});

test('unrelated files, incomplete attachments and invalid settings are rejected', async () => {
  const { state, files } = example();
  const file = await makeWorkspaceFile(state, (id) => files.get(id));
  await assert.rejects(readWorkspaceFile(new Blob(['unrelated'])), /Choose a .fawn/);
  await assert.rejects(readWorkspaceFile(file.slice(0, -1)), /incomplete or invalid attachment/);
  await assert.rejects(makeWorkspaceFile(state, () => null), /unavailable/);
  state.concepts[0].iterations[1].climate.month = -1;
  await assert.rejects(makeWorkspaceFile(state, (id) => files.get(id)), /invalid or unsupported settings/);
});
