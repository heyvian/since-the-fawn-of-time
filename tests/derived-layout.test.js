import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion } from '../vendor/three.js';
import { buildDefaults } from '../build-study.js';
import { climateDefaults } from '../climate.js';
import { routeDefaults, towerLinkDefaults } from '../connections.js';
import { applyMaterialStudy, clearMaterialStudy, defaultMaterialStudy } from '../materials.js';
import { buildModel, disposeModel, presets } from '../models.js';
import { fitParcel, surveyFor } from '../parcel-layout.js';

function iteration(preset) {
  const details = presets[preset];
  return {
    preset, params: { ...details.defaults }, site: preset, grounding: details.ground,
    routes: routeDefaults(preset), connections: structuredClone(towerLinkDefaults),
  };
}

test('each registered site uses its own parcel and fixed, metre-based route ports', () => {
  for (const preset of Object.keys(presets)) {
    const initial = iteration(preset);
    const design = buildModel(initial);
    const edited = structuredClone(initial);
    edited.params.width *= 1.35;
    edited.params.depth *= .82;
    for (const path of Object.values(edited.routes)) Object.assign(path, { pattern: 'through', bearing: 24, gradeBias: 5 });
    edited.climate = { ...climateDefaults, sunRoute: 75, windRoute: 55, wind: 70, shade: 80 };
    const study = buildDefaults();
    study.crossings.low = 'tunnel';
    const built = buildModel(edited, undefined, study);
    assert.ok(built.userData.parcelFit.parcel.length === 2);
    assert.ok(built.getObjectByName('West Village terrain').userData.previewContext);
    for (const [index, path] of design.userData.sitePlan.paths.entries()) {
      const next = built.userData.sitePlan.paths[index];
      const surveyed = surveyFor(preset).tiers[path.tier];
      assert.deepEqual(path.port, surveyed.port);
      assert.deepEqual(next.port, surveyed.port);
      assert.deepEqual(next.endPort, surveyed.exit);
      const at = next.points.at(-1);
      assert.ok(Math.hypot(at[0] - surveyed.exit[0], at[1] - surveyed.exit[2]) < .00001);
      assert.notDeepEqual(next.points, path.points);
    }
    disposeModel(design);
    disposeModel(built);
  }
});

test('tower bridge seats follow two actual floors on one pitch and roof access is plumb', () => {
  const source = iteration('tower');
  source.connections.sky = { ...source.connections.sky, mode: 'fabric', count: 3, width: 14 };
  source.connections.roof.mode = 'shell';
  const build = buildModel(source);
  const fit = build.userData.towerFit;
  const fitted = fit.spans.filter(({ type }) => type === 'sky');
  assert.equal(fitted.length, 3);
  for (const entry of fitted) {
    assert.ok(entry.floor > fit.podiumLevels);
    assert.ok(entry.floor < Math.min(...fit.floors));
    assert.ok(entry.width <= entry.requestedWidth && entry.openSpan > 1);
  }
  for (let i = 1; i < fitted.length; i += 1) {
    const a = fitted[i - 1];
    const b = fitted[i];
    assert.ok(Math.abs((b.elevation - a.elevation) - (b.floor - a.floor) * fit.pitch) < 1e-8);
  }
  const roof = fit.spans.find(({ type }) => type === 'roof');
  assert.equal(roof.floor, Math.min(...fit.floors));
  const lift = build.getObjectByName('Lift and stair enclosure');
  assert.ok(lift.quaternion.angleTo(new Quaternion()) < 1e-7);
  assert.ok(build.getObjectByName('West bearing'));
  assert.ok(build.getObjectByName('East bearing'));
  disposeModel(build);
});

test('parcel limits and seating or venue links respond to dimensions and floor settings', () => {
  assert.ok(fitParcel('arena', 210, 160).limiting);
  const small = iteration('arena');
  small.params.width = 70;
  small.params.depth = 55;
  small.params.rows = 27;
  const arena = buildModel(small);
  assert.ok(arena.userData.arenaFit.rows < 27);
  assert.ok(arena.userData.arenaFit.seats > 0);
  const casino = buildModel(iteration('casino'));
  const fit = casino.userData.casinoFit;
  assert.ok(fit.levels[0] > fit.levels[1]);
  assert.deepEqual(fit.spans.map(({ index }) => index), [1, fit.levels[1]]);
  disposeModel(arena);
  disposeModel(casino);
});

test('finish changes preserve mesh positions and can restore the clay model', () => {
  const model = buildModel(iteration('arena'));
  const target = model.getObjectByName('Swept canopy shell');
  const original = target.material;
  const geometry = target.geometry;
  applyMaterialStudy(model, defaultMaterialStudy('arena'));
  assert.notEqual(target.material, original);
  assert.equal(target.geometry, geometry);
  clearMaterialStudy(model);
  assert.equal(target.material, original);
  disposeModel(model);
});
