import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDefaults } from '../build-study.js';
import { showFloorStudy } from '../design/floor-plates.js';
import { toObj } from '../export.js';
import { floorDefaults } from '../floor-study.js';
import { defaultMaterialStudy } from '../materials.js';
import { buildModel, disposeModel, measure, parseModel } from '../models.js';
import { initialView } from '../viewer.js';
import { buildingSettings, makeWorkspaceFile, readWorkspaceFile } from '../workspace-file.js';

function source() {
  let offset = 0;
  const box = (name, role, x, y, z, w, h, d) => {
    const vertices = [[0,0,0],[w,0,0],[w,0,d],[0,0,d],[0,h,0],[w,h,0],[w,h,d],[0,h,d]];
    const faces = [[1,2,3,4],[5,8,7,6],[1,5,6,2],[2,6,7,3],[3,7,8,4],[4,8,5,1]];
    const result = [`o ${name}`, `g ${role} Maya_Export`, 'usemtl studioClay',
      ...vertices.map(([u,v,s]) => `v ${x+u} ${y+v} ${z+s}`),
      ...faces.map((face) => 'f ' + face.map((i) => `${i+offset}//1`).join(' '))];
    offset += vertices.length;
    return result.join('\n');
  };
  return [
    '# Maya OBJ · Y up',
    box('West', 'Tower_West', -16, 0, -7, 13, 19, 14),
    box('East', 'Tower_East', 3, 0, -7, 13, 19, 14),
    ...[3.6, 7.2, 10.8, 14.4].map((y, i) => box(`Floor_W${i}`, 'FloorPlates', -16, y - .18, -7, 13, .18, 14)),
    box('Link', 'Skybridge', -3.2, 7.02, -2, 6.4, 2.7, 4),
  ].join('\n');
}

const iterationFor = (preset, modelId) => ({
  id: 'iteration', name: 'Baseline', preset, modelId,
  ...buildingSettings(preset, preset === 'imported' ? 'junction' : preset),
  view: initialView(preset), build: buildDefaults(), materialStudies: [defaultMaterialStudy(preset)], activeMaterial: 'base',
});

test('OBJ keeps Maya group names and builds separated wings with a transfer and adjustable storeys', async () => {
  const raw = new Blob([source()]);
  const imported = await parseModel(raw, 'obj');
  assert.deepEqual(measure(imported).toArray().map(Math.round), [32, 19, 14]);
  assert.deepEqual(imported.getObjectByName('West').userData.sourceLabels, ['West', 'Tower_West', 'Maya_Export']);
  const iteration = iterationFor('imported', 'model');
  const model = buildModel(iteration, imported);
  assert.ok(model.getObjectByName('Imported form').getObjectByName('West'));
  showFloorStudy(model, iteration, 'floors');
  const first = model.userData.floorReport;
  assert.equal(first.height, 3.6);
  assert.match(first.method, /detected/);
  assert.equal(first.plans[0].plates.length, 2);
  assert.equal(first.plans[0].cores.length, 2);
  assert.ok(first.plans.some(({ transfer, plates }) => transfer && plates.length === 1));
  assert.ok(first.source.some(({ labels, role }) => role === 'bridge' && labels.includes('Skybridge')));

  iteration.floorStudy = { ...floorDefaults(), height: 4.5, layout: 'atrium', programme: 'casino', density: 85 };
  showFloorStudy(model, iteration, 'programme');
  const adjusted = model.userData.floorReport;
  assert.equal(adjusted.height, 4.5);
  assert.equal(adjusted.plans[1].y - adjusted.plans[0].y, 4.5);
  assert.ok(adjusted.plans.some(({ plates }) => plates.some(({ holes }) => holes.length)));
  assert.ok(adjusted.plans.some(({ programme }) => programme.name === 'Gaming floor'));
  iteration.floorStudy.layout = 'envelope';
  showFloorStudy(model, iteration, 'programme', true);
  assert.ok(model.userData.floorReport.plans.some(({ programme }) => programme.objects.some(({ name }) => /Gaming|Slot/.test(name))));
  const obj = await toObj(model).text();
  assert.match(obj, /Study_floor_plate/);
  assert.match(obj, /Possible_stair_and_lift_core/);
  assert.doesNotMatch(obj, /Imported_form/);
  disposeModel(model);
});

test('OBJ reads mixed object syntax, relative indices, orientation metadata and reports invalid faces', async () => {
  const obj = ['# Z-up', 'o Test', 'g MayaLayer', 'v 0 0 0', 'v 3 0 0', 'v 3 3 5',
    'v 0 3 5', 'f -4 -3 \\', ' -2 -1 # face'].join('\r\n');
  const imported = await parseModel(new Blob([obj]), 'obj');
  const iteration = iterationFor('imported', 'mesh');
  iteration.form.sourceUnits = 'cm';
  const model = buildModel(iteration, imported);
  assert.ok(Math.abs(model.userData.size.y - .05) < .0001);
  await assert.rejects(parseModel(new Blob(['v 0 0 0\nf 1 2 3']), 'obj'), /missing vertex/);
  await assert.rejects(parseModel(new Blob(['v 0 0 0\nv 1 0 0\nl 1 2']), 'obj'), /no mesh surfaces/);
  disposeModel(model);
});

test('programme settings and source bytes survive a workspace round trip', async () => {
  const iteration = iterationFor('imported', 'mesh');
  iteration.floorStudy = { ...floorDefaults(), height: 4.45, variant: 17, cores: 'paired', programme: 'residential' };
  const workspace = { mode: 'programme', conceptId: 'building', compare: false, linked: true,
    concepts: [{ id: 'building', name: 'Towers', preset: 'imported', modelId: 'mesh', site: 'junction',
      iterations: [iteration], active: iteration.id, sketches: [] }],
    models: [{ id: 'mesh', name: 'Towers.obj', extension: 'obj' }] };
  const file = await makeWorkspaceFile(workspace, () => new Blob([source()]));
  const { workspace: restored, files } = await readWorkspaceFile(file);
  assert.equal(restored.mode, 'programme');
  assert.deepEqual(restored.concepts[0].iterations[0].floorStudy, iteration.floorStudy);
  assert.equal(await files.get('mesh').text(), source());
});

test('native arena and tower floor studies generate programme suited to their forms', () => {
  for (const [preset, programme, activity] of [
    ['arena', 'arena', /Concession|Ticket/],
    ['tower', 'mixed', /Dwelling|Studio bay|Shared lounge/],
  ]) {
    const iteration = iterationFor(preset);
    const model = buildModel(iteration);
    showFloorStudy(model, iteration, 'programme');
    const { plans, programme: inferred } = model.userData.floorReport;
    assert.equal(inferred, programme);
    assert.ok(plans.some(({ programme }) => programme.objects.some(({ name }) => activity.test(name))));
    disposeModel(model);
  }
});
