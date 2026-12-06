import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from '../vendor/three.js';
import { buildDefaults } from '../build-study.js';
import { climateDefaults } from '../climate.js';
import { routeDefaults, towerLinkDefaults } from '../connections.js';
import { siteCells } from '../design/cells.js';
import { districtRoutes } from '../design/district-routes.js';
import { inCell } from '../design/site.js';
import { applyMaterialStudy, clearMaterialStudy, defaultMaterialStudy } from '../materials.js';
import { buildModel, disposeModel, presets } from '../models.js';
import { surveyFor } from '../parcel-layout.js';

function iteration(preset) {
  const definition = presets[preset];
  return {
    preset, params: { ...definition.defaults }, site: preset, grounding: definition.ground,
    routes: routeDefaults(preset), connections: structuredClone(towerLinkDefaults),
  };
}

function near(a, b, tolerance = .0001) {
  assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
}

test('massing uses native cells, while rotated approaches keep metre-based network tie-ins', () => {
  for (const preset of Object.keys(presets)) {
    const source = iteration(preset);
    const baseline = buildModel(source);
    const rotated = buildModel({ ...source, form: { rotation: 35 } });
    assert.deepEqual(rotated.userData.sitePlan.parcels, siteCells[preset].map(({ ring }) => ring));
    assert.ok(rotated.getObjectByName('Maya terrain · registered grade').userData.previewContext);
    assert.equal(rotated.userData.design.rotation, 35);
    assert.ok(rotated.userData.parcelFit.scale <= 1 && !rotated.userData.parcelFit.failed);
    const cells = rotated.userData.sitePlan.parcels;
    let checkedSlabs = 0;
    rotated.getObjectByName('Form').traverse((part) => {
      if (part.name !== 'Floor slab') return;
      checkedSlabs += 1;
      const points = part.geometry.attributes.position;
      for (let i = 0; i < points.count; i += 1) {
        assert.ok(cells.some((ring) => inCell(points.getX(i), points.getZ(i), ring)));
      }
    });
    if (preset !== 'arena') assert.ok(checkedSlabs > 0);
    const { paths } = rotated.userData.sitePlan;
    for (const [index, path] of paths.entries()) {
      const survey = surveyFor(preset).tiers[path.tier];
      assert.deepEqual(path.port, survey.port);
      assert.equal(path.mode, 'built');
      assert.deepEqual(path.points[0], [survey.port[0], survey.port[2]]);
      assert.equal(path.profile[0], survey.port[1]);
      assert.equal(path.sourceJunction.length, 2);
      if (path.endPort) {
        assert.deepEqual(path.points.at(-1), [survey.exit[0], survey.exit[2]]);
        assert.equal(path.profile.at(-1), survey.exit[1]);
        assert.equal(path.outletJunction.length, 2);
      }
      assert.notDeepEqual(path.points, baseline.userData.sitePlan.paths[index].points);
    }
    disposeModel(baseline);
    disposeModel(rotated);
  }
});

test('tower gallery decks use fitted bearings at shared floor elevations', () => {
  const source = iteration('tower');
  Object.assign(source.connections.sky, { mode: 'fabric', count: 3, width: 14 });
  source.connections.roof.mode = 'shell';
  const model = buildModel(source);
  const fit = model.userData.towerFit;
  const routes = model.userData.sitePlan.paths;
  assert.equal(routes[0].landingOwner, 'podium');
  assert.equal(routes[1].landingOwner, 'podium');
  assert.equal(routes[2].program, 'Residential lobby');
  assert.ok(Math.min(...routes[2].profile) < Math.min(routes[2].port[1], routes[2].endPort[1]) - 2);
  assert.ok(model.getObjectByName('Continuous occupied podium ring'));
  const spans = fit.spans.filter(({ type }) => type === 'sky').sort((a, b) => a.floor - b.floor);
  assert.equal(spans.length, 3);
  for (const span of spans) {
    assert.ok(span.floor > fit.podiumLevels && span.floor < Math.min(...fit.floors));
    assert.ok(span.width <= 14 && span.openSpan > 1 && span.curvature > 1);
    near(span.elevation - spans[0].elevation, (span.floor - spans[0].floor) * fit.pitch);
  }
  const roof = fit.spans.find(({ type }) => type === 'roof');
  assert.equal(roof.floor, Math.min(...fit.floors));
  assert.ok(model.getObjectByName('Roof transfer gallery'));
  assert.ok(model.getObjectByName('Tapered perimeter spine'));
  disposeModel(model);
});

test('all tower gallery forms have a closed skin and a glazed weather door at the roof terrace', () => {
  for (const mode of ['rigid', 'shell', 'fabric', 'bubble']) {
    const source = iteration('tower');
    source.connections.sky.mode = mode;
    source.connections.sky.count = 1;
    source.connections.roof.mode = mode;
    source.form = { rotation: mode === 'shell' ? 35 : 0 };
    const model = buildModel(source);
    const shells = [];
    model.traverse((object) => {
      if (object.name === 'Closed gallery enclosure') shells.push(object);
    });
    assert.equal(shells.length, 2);
    assert.ok(model.getObjectByName('Glazed terrace door'));
    assert.ok(model.getObjectByName('Glazed entrance doors and sidelights'));
    for (const { geometry } of shells) {
      const { index, attributes: { position } } = geometry;
      const edges = new Map();
      const a = new Vector3(), b = new Vector3(), c = new Vector3();
      for (let i = 0; i < index.count; i += 3) {
        const [u, v, w] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        a.fromBufferAttribute(position, u);
        b.fromBufferAttribute(position, v).sub(a);
        c.fromBufferAttribute(position, w).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-14, `${mode} has a degenerate face`);
        for (const [from, to] of [[u, v], [v, w], [w, u]]) {
          const key = from < to ? `${from}:${to}` : `${to}:${from}`;
          const edge = edges.get(key) ?? { count: 0, direction: 0 };
          edge.count += 1;
          edge.direction += from < to ? 1 : -1;
          edges.set(key, edge);
        }
      }
      assert.ok([...edges.values()].every(({ count, direction }) => count === 2 && direction === 0));
    }
    const enclosure = shells[0];
    const original = enclosure.material;
    applyMaterialStudy(model, defaultMaterialStudy('tower'));
    assert.equal(enclosure.material.length, 4);
    assert.notEqual(enclosure.material[0], original[0]);
    clearMaterialStudy(model);
    assert.equal(enclosure.material, original);
    disposeModel(model);
  }
});

test('the casino ground branch reaches the separate stair and lift and scenario changes the exhibition', () => {
  const source = iteration('casino');
  const exhibition = buildModel(source);
  assert.equal(exhibition.userData.sitePlan.paths.find(({ tier }) => tier === 'low').program, 'Public stair and lift');
  assert.ok(exhibition.getObjectByName('Public branch to programme'));
  assert.ok(exhibition.getObjectByName('Step-free lower landing'));
  assert.ok(exhibition.getObjectByName('Changing exhibition'));
  assert.ok(exhibition.getObjectByName('Separate controlled casino threshold'));
  assert.ok(exhibition.getObjectByName('Open atrium floor slab'));
  assert.ok(exhibition.getObjectByName('Continuous rooftop ribbon deck'));
  assert.equal(exhibition.userData.casinoFit.spans.length, 2);
  const quiet = buildModel({ ...source, params: { ...source.params, scenario: 'quiet' } });
  assert.equal(quiet.getObjectByName('Changing exhibition'), undefined);
  assert.ok(quiet.getObjectByName('Public exhibition deck'));
  disposeModel(exhibition);
  disposeModel(quiet);
});

test('route settings affect their geometry and climate assemblies reevaluate after rotation', () => {
  const source = iteration('tower');
  const bare = buildModel(source);
  const responsive = { ...source, climate: { ...climateDefaults, month: 1, wind: 80, glazing: 75, enclosure: 75,
    sunRoute: 95, windRoute: -20 } };
  responsive.routes = { ...source.routes, moderate: { ...source.routes.moderate, mode: 'fabric', sweep: 28 } };
  const shaded = buildModel(responsive);
  const rotated = buildModel({ ...responsive, form: { rotation: 75 } });
  assert.equal(bare.userData.environmentFit.shaded, 0);
  assert.ok(shaded.userData.environmentFit.shaded > 0 && shaded.userData.environmentFit.warmScreens > 0);
  assert.notEqual(shaded.userData.environmentFit.shaded, rotated.userData.environmentFit.shaded);
  assert.notEqual(shaded.userData.environmentFit.windYaw, rotated.userData.environmentFit.windYaw);
  assert.notDeepEqual(shaded.userData.sitePlan.paths[1].points, bare.userData.sitePlan.paths[1].points);
  assert.ok(shaded.getObjectByName('Tensioned path membrane'));
  for (const model of [bare, shaded, rotated]) disposeModel(model);
});

test('an arena tunnel keeps both registered deck heights and carries a lining', () => {
  const detail = buildDefaults();
  detail.crossings.low = 'tunnel';
  const model = buildModel(iteration('arena'), undefined, detail);
  const route = model.userData.sitePlan.paths.find(({ tier }) => tier === 'low');
  const deck = surveyFor('arena').tiers.low;
  assert.equal(route.profile[0], deck.port[1]);
  assert.equal(route.profile.at(-1), deck.exit[1]);
  assert.ok(model.getObjectByName('Arched tunnel lining'));
  assert.ok(model.getObjectByName('Perforated entry screen'));
  assert.ok(model.userData.arenaFit.seats > 0);
  disposeModel(model);
});

test('district links are measured on the registered walking network', () => {
  assert.equal(Object.keys(districtRoutes).length, 3);
  for (const [site, routes] of Object.entries(districtRoutes)) {
    assert.equal(routes.length, 2);
    for (const route of routes) {
      assert.ok(route.points.length > 8 && route.distance > 250);
      assert.equal(districtRoutes[route.destination].find(({ destination }) => destination === site).distance, route.distance);
    }
  }
});

test('finish changes preserve mesh positions and restore the clay model', () => {
  const model = buildModel(iteration('arena'));
  const target = model.getObjectByName('Pleated canopy skin');
  const original = target.material;
  const geometry = target.geometry;
  applyMaterialStudy(model, defaultMaterialStudy('arena'));
  assert.notEqual(target.material, original);
  assert.equal(target.geometry, geometry);
  clearMaterialStudy(model);
  assert.equal(target.material, original);
  disposeModel(model);
});
