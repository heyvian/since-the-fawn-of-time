import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../vendor/three.js';
import { buildDefaults } from '../build-study.js';
import { climateDefaults } from '../climate.js';
import { routeDefaults, towerLinkDefaults } from '../connections.js';
import { siteCells } from '../design/cells.js';
import { districtRoutes } from '../design/district-routes.js';
import { buildJunctionDeck, districtSurface, renderSurveySurface } from '../design/deck-junctions.js';
import { addCellField, beadPanel, beadSurface } from '../design/envelope.js';
import { supportClears } from '../design/supports.js';
import { inCell } from '../design/site.js';
import { point } from '../design/geometry.js';
import { gradeProfile, publicGradeLimit, routeMetrics } from '../design/routes.js';
import { applyMaterialStudy, clearMaterialStudy, defaultMaterialStudy } from '../materials.js';
import { buildModel, disposeModel, presets } from '../models.js';
import { surveyFor } from '../parcel-layout.js';
import { shellFor } from '../shell-study.js';
import { terraceClearance } from '../design/terrace-clearance.js';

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

test('straight and bowed galleries meet adjacent tower floor plates at both ends', () => {
  const source = iteration('tower');
  Object.assign(source.params, { width: 119, depth: 86, towerPlacement: 73, towerSpacing: 95, towerLean: 10,
    towerSpiral: -28, printAmount: 42, printScope: 'cladding', claddingField: 'warped', glazingField: 'branching' });
  Object.assign(source.connections.sky, { layout: 'cross', count: 3, width: 4.8, spacing: 24, perimeter: 90 });
  source.routes.low.pattern = 'through';
  for (const plan of ['straight', 'bow']) {
    source.connections.sky.plan = plan;
    const model = buildModel(source);
    const links = model.getObjectByName('Curved inter-tower connections');
    const { spans, pitch, podiumLevels, terraceEntrances, lobbyTowers } = model.userData.towerFit;
    assert.equal(spans.length, 3);
    assert.equal(terraceEntrances.length, podiumLevels * 2);
    assert.deepEqual([...lobbyTowers].sort(), ['east', 'west']);
    for (const door of terraceEntrances) {
      const tower = model.getObjectByName(door.tower === 'west' ? 'West blade tower' : 'East blade tower');
      const entrance = tower.getObjectByName(`Tower entrance from terrace level ${door.level}`);
      assert.ok(entrance.getObjectByName(door.throughCladding ? 'Façade-shaped shell doorway frame' : 'Façade-shaped glazing doorway frame'));
    }
    for (const [i, { elevation, curvature }] of spans.entries()) {
      if (plan === 'straight') near(curvature, 0);
      else assert.ok(curvature > 1);
      const { position } = links.children[i].getObjectByName('Closed gallery enclosure').geometry.attributes;
      const heights = Array.from({ length: position.count }, (_, index) => position.getY(index));
      near(Math.max(...heights), elevation + pitch);
      near(Math.min(...heights), elevation - .28);
      assert.ok(heights.some((y) => Math.abs(y - elevation) < 1e-5));
    }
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

test('an infeasible arena tunnel falls back to the grade-checked route at the registered heights', () => {
  const detail = buildDefaults();
  detail.crossings.low = 'tunnel';
  const model = buildModel(iteration('arena'), undefined, detail);
  const route = model.userData.sitePlan.paths.find(({ tier }) => tier === 'low');
  const deck = surveyFor('arena').tiers.low;
  assert.equal(route.profile[0], deck.port[1]);
  assert.equal(route.profile.at(-1), deck.exit[1]);
  assert.equal(model.getObjectByName('Arched tunnel lining'), undefined);
  assert.equal(model.userData.buildMeasurements[2].crossing, 'original');
  assert.ok(model.userData.buildMeasurements[2].steepest <= publicGradeLimit + 1e-6);
  assert.match(model.userData.buildMeasurements[2].failure, /Cover and ramp lengths did not fit/);
  assert.ok(model.getObjectByName('Perforated entry screen'));
  assert.ok(model.userData.arenaFit.seats > 0);
  disposeModel(model);
});

test('public ramps reject excessive rise and preserve level landings at fixed heights', () => {
  const low = point(0, 0, 0), tooHigh = point(9, 2.7, 0);
  assert.equal(gradeProfile([low, tooHigh], () => 8), null);
  const far = point(55, 2.7, 0);
  const path = gradeProfile([low, far], (_, t) => Math.sin(t * Math.PI) * 12);
  assert.deepEqual(path[0].toArray(), low.toArray());
  assert.deepEqual(path.at(-1).toArray(), far.toArray());
  assert.equal(path[1].y, low.y);
  assert.equal(path.at(-2).y, far.y);
  assert.ok(routeMetrics({ points: path }).steepest <= publicGradeLimit + 1e-6);
});

test('tower studies resolve layout, grade, openings and seasonal programme without moving the tie-ins', () => {
  const source = iteration('tower');
  source.form = { palette: 'plan', boundary: 'overhang' };
  Object.assign(source.params, { towerLean: -12, podiumCut: 58, roofUse: 'walk', crownForm: 'shell', claddingRelief: 36,
    windowRelief: -32, glazingStyle: 'full', contextEcho: 62 });
  Object.assign(source.connections.sky, { count: 2, layout: 'cross' });
  source.research = { encounter: 94, patina: 89 };
  source.courtyard = { use: 'seasonal', area: 68 };
  source.climate = { ...climateDefaults, month: 0, wind: 80, shade: 71 };
  const winter = buildModel(source);
  const data = winter.userData;
  assert.ok(data.towerFit.lean.travel[1] < -5);
  const lanes = data.towerFit.spans.map(({ lane }) => lane);
  assert.equal(lanes.length, 2);
  assert.ok(lanes.every(([a, b]) => a * b < 0));
  assert.ok(lanes[0][0] * lanes[1][0] < 0);
  assert.ok(data.towerFit.podiumOpenings.some(({ sectors }) => sectors > 0));
  assert.equal(data.sitePlan.courtyard.use, 'rink');
  assert.ok(winter.getObjectByName('Rink perimeter boards'));
  assert.ok(winter.getObjectByName('Clear wind baffle'));
  assert.ok(winter.getObjectByName('Crown canopy'));
  assert.ok(data.buildMeasurements.every(({ steepest }) => steepest <= publicGradeLimit + 1e-6));
  for (const route of data.sitePlan.paths) assert.deepEqual(route.port, surveyFor('tower').tiers[route.tier].port);
  const mesh = winter.getObjectByName('High network · sampled Maya deck');
  assert.equal(mesh.material.color.getHexString(), 'ab465b');
  const approach = winter.getObjectByName('Paved approach with surveyed deck junction').material;
  assert.equal((Array.isArray(approach) ? approach[0] : approach).color.getHexString(), 'ab465b');
  assert.equal(new Set(data.towerFit.podiumOpenings.map(({ sectors }) => sectors)).size, 1);
  function railCaps(host) {
    const caps = [];
    host.traverse((obj) => {
      if (obj.name !== 'Rolled guard cap') return;
      for (const sign of [-1, 1]) caps.push(point(0, sign * obj.geometry.parameters.height / 2, 0)
        .applyQuaternion(obj.quaternion).add(obj.position));
    });
    return caps;
  }
  const pathCaps = railCaps(winter.getObjectByName('Fixed site routes and thresholds'));
  const terraceCaps = railCaps(winter.getObjectByName('Shared podium and open courtyard'));
  const joins = data.sitePlan.paths.flatMap((path) => path.terraceRailJoins ?? []);
  assert.ok(joins.length >= 2);
  for (const [x, y, z] of joins) {
    const atJoin = (q) => Math.hypot(q.x - x, q.z - z) < 1e-4 && q.y > y + 1;
    assert.ok(pathCaps.filter(atJoin).some((a) => terraceCaps.filter(atJoin).some((b) => a.distanceTo(b) < 1e-4)));
  }
  const summer = buildModel({ ...source, climate: { ...source.climate, month: 6 } });
  assert.equal(summer.userData.sitePlan.courtyard.use, 'pool');
  assert.ok(summer.getObjectByName('Swim lane marking'));
  const maze = buildModel({ ...source, courtyard: { ...source.courtyard, use: 'maze' } });
  assert.ok(maze.getObjectByName('Low maze hedge'));
  for (const model of [winter, summer, maze]) disposeModel(model);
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

test('shell settings reshape preset assemblies while fixed routes retain their grade and scale figures move', () => {
  const targets = { arena: 'Closed arena saddle shell', casino: 'Civic roof shell with clear gallery landing',
    tower: 'Continuous occupied podium ring' };
  for (const [preset, target] of Object.entries(targets)) {
    const source = iteration(preset);
    const baseline = buildModel(source);
    const revised = buildModel({ ...source, params: { ...source.params, shellProfile: 'fold', shellGauge: 60, shellRise: 100 },
      research: { flow: 90, encounter: 100, patina: 100, threshold: 70 },
      climate: { ...climateDefaults, shade: 100, wind: 100 } }, undefined, buildDefaults());
    assert.notDeepEqual(baseline.getObjectByName(target).geometry.attributes.position.array,
      revised.getObjectByName(target).geometry.attributes.position.array);
    for (const route of revised.userData.sitePlan.paths) assert.deepEqual(route.port, surveyFor(preset).tiers[route.tier].port);
    assert.ok(revised.userData.buildMeasurements.every(({ steepest }) => steepest <= publicGradeLimit + 1e-6));
    if (preset === 'casino') {
      assert.ok(revised.userData.sitePlan.paths.some(({ plazas, patinaCells }) => plazas > 0 && patinaCells > 0));
      assert.ok(revised.userData.sitePlan.encounterLinks.length > 0);
    }
    const people = revised.getObjectByName('People for scale');
    assert.ok(people.userData.previewContext && people.children.length >= 2);
    const visitors = people.children.filter(({ userData }) => userData.activity === 'walking');
    const person = people.children.find(({ userData }) => userData.activity !== 'walking');
    near(new Box3().setFromObject(person).getSize(new Vector3()).y, 1.70, .05);
    const before = visitors.map((visitor) => visitor.position.clone());
    people.userData.move(1);
    assert.ok(visitors.some((visitor, i) => visitor.position.distanceTo(before[i]) > .6));
    const destination = { tower: 'market', casino: 'exhibition', arena: 'waiting terrace' }[preset];
    people.userData.move(4);
    assert.ok(people.children.filter(({ userData }) => userData.activity === destination).length >= 2);
    assert.ok([10, 13, 16, 19, 24, 31].some((seconds) => {
      people.userData.move(seconds);
      return people.children.some(({ userData }) => userData.destination === destination && userData.activity === 'walking');
    }));
    disposeModel(baseline);
    disposeModel(revised);
  }
});

test('paving trims at the surveyed at-grade seam and continues beneath a separated deck', () => {
  const rectangle = (from, to, level) => ({ mesh: {
    positions: [from, level, -4, to, level, -4, to, level, 4, from, level, 4],
    indices: [0, 1, 2, 0, 2, 3],
  } });
  const survey = { tiers: { low: rectangle(-7, 1.25, 0), high: rectangle(3, 5, 3) } };
  const ctx = { survey, districtSurface: districtSurface(survey), shell: shellFor({}) };
  const points = [-2, 0, 1, 2, 3, 4, 5, 7].map((x) => point(x, 0, 0));
  const route = { points, start: points[0], source: { registered: true } };
  const host = new Group();
  buildJunctionDeck(host, route, () => 3, .3, 'path', ctx);
  const { geometry } = host.children[0];
  const box = new Box3().setFromObject(host);
  near(box.min.x, 1.25);
  near(box.max.x, 7);
  assert.ok(route.sourceJunction.every(([x, y]) => Math.abs(x - 1.25) < .0001 && y === 0));
  assert.ok(route.pavement.some((piece) => piece[0].some(([x]) => x === 4)));
  const edges = new Map();
  const { array } = geometry.index;
  for (let i = 0; i < array.length; i += 3) {
    const [a, b, c] = array.slice(i, i + 3);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = `${Math.min(u, v)}:${Math.max(u, v)}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...edges.values()].every((count) => count === 2));
  disposeModel(host);
});

test('a sloped main walk and acute branches share an unbroken deck and guard perimeter', () => {
  const ctx = { districtSurface: () => undefined, shell: shellFor({}) };
  const points = Array.from({ length: 25 }, (_, i) => point(i - 12, 4 + (i - 12) * .035, 0));
  const route = { points, start: points[0], source: {}, through: true, tier: 'low' };
  const branches = [[7, 1], [16, -1]].map(([at, side]) => {
    const start = points[at];
    const link = Array.from({ length: 15 }, (_, i) => start.clone().add(point(i * .57, i * .018, i * .43 * side)));
    return { route: { points: link, start, source: {}, width: 2.4 }, widthAt: () => 2.4 };
  });
  const host = new Group();
  const { loops, paving } = buildJunctionDeck(host, route, () => 3.8, .3, 'path', ctx, branches);
  assert.equal(host.children.length, 1);
  assert.equal(loops.length, 1);
  const top = loops[0];
  for (const { route: branch } of branches) {
    assert.equal(branch.walkSurface, route.walkSurface);
    assert.ok(branch.points.every((q) => route.walkSurface(q)));
    const seam = branch.points[0].clone().lerp(branch.points.find((q) => Math.abs(q.z) > 1.9), 1.9 / 2.15);
    // The centre of the branch mouth belongs to the pavement interior.
    assert.ok(top.every((a, i) => {
      const b = top[(i + 1) % top.length];
      const axis = b.clone().sub(a).setY(0);
      const t = Math.max(0, Math.min(1, seam.clone().sub(a).setY(0).dot(axis) / axis.lengthSq()));
      return a.clone().lerp(b, t).setY(0).distanceTo(seam.clone().setY(0)) > .68;
    }));
  }
  const indices = host.children[0].geometry.index.array;
  const edges = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = `${Math.min(u, v)}:${Math.max(u, v)}`;
      const edge = edges.get(key) ?? { count: 0, winding: 0 };
      edge.count += 1;
      edge.winding += u < v ? 1 : -1;
      edges.set(key, edge);
    }
  }
  assert.ok([...edges.values()].every(({ count, winding }) => count === 2 && winding === 0));
  const survey = { tiers: { low: { mesh: {
    positions: [-10, 3.8, -8, 10, 3.8, -8, 10, 3.8, 8, -10, 3.8, 8],
    indices: [0, 2, 1, 0, 3, 2],
  } } } };
  const trimmed = new Mesh(renderSurveySurface(survey, 'low', paving), new MeshBasicMaterial());
  const probe = new Raycaster(point(0, 10, 0), point(0, -1, 0));
  assert.equal(probe.intersectObject(trimmed).length, 0);
  probe.ray.origin.z = 7.5;
  assert.ok(probe.intersectObject(trimmed).length > 0);
  disposeModel(trimmed);
  disposeModel(host);
});

test('rotated tower pairs keep the courtyard centre while crown and cladding choices reach terraces and galleries', () => {
  const source = iteration('tower');
  const baseline = buildModel(source);
  const study = { ...source, params: { ...source.params, towerPlacement: 85, towerSpacing: 100, crownForm: 'cap',
    roofGrowth: 100, roofUse: 'patio', glazingField: 'branching', claddingField: 'warped', printAmount: 70, seamRotation: 35 } };
  const developed = buildModel(study);
  const previous = baseline.userData.towerFit;
  const result = developed.userData.towerFit;
  assert.deepEqual(result.placement.pivot, previous.placement.pivot);
  assert.ok(result.placement.separation > previous.placement.separation + 5);
  assert.ok(result.roofs.every(({ projection, added }) => projection > .30 && added > 5));
  assert.ok(developed.userData.sitePlan.courtyard);
  for (const name of ['Crown canopy', 'Roof patio', 'Shared façade glazing field', 'Cellular railing screen']) {
    assert.ok(developed.getObjectByName(name), name);
  }
  for (const path of developed.userData.sitePlan.paths) assert.deepEqual(path.port, surveyFor('tower').tiers[path.tier].port);
  const stand = developed.getObjectByName('People for scale').children[0];
  assert.equal(stand.getObjectByName('Stride'), undefined);
  assert.ok(stand.getObjectByName('Movement blur'));
  disposeModel(baseline);
  disposeModel(developed);
});

test('physical façade sizing merges tiny panes and the print study supports up to ten beads per floor', () => {
  const glazing = (width, fieldScale) => {
    let panes = 0;
    addCellField([point(0, 0, 0), point(0, 3, 0), point(width, 3, 0), point(width, 0, 0)],
      point(0, 0, -1), 'warped', { fieldScale }, 1, false, (_, type) => { if (type === 1) panes += 1; }, () => true);
    return panes;
  };
  assert.equal(glazing(.12, 100), 1);
  assert.ok(glazing(5, 100) > glazing(5, 0) * 2);
  const face = [point(0, 0, 0), point(0, 3.6, 0), point(2, 3.6, 0), point(2, 0, 0)];
  const elements = (beadsPerFloor) => {
    const profile = beadSurface(face, point(0, 0, -1), { ...presets.tower.defaults, printAmount: 90, beadsPerFloor },
      { floor: 0, column: 8, count: 32 }, () => true);
    for (let floorLine = 0; floorLine <= beadsPerFloor; floorLine += 1) {
      near(profile.at(.5, floorLine / beadsPerFloor).z, 0);
    }
    assert.ok(profile.at(.5, .5 / beadsPerFloor).z < 0);
    const parts = [0, 1, 2, 3, 4].map(() => []);
    beadPanel(profile, false, false, 0, (polygon, type) => parts[type].push(polygon));
    assert.ok(parts[3].some((polygon) => polygon.some((q) => q.z < 0)));
    assert.ok(parts[1].flat().every((q) => q.z === .025));
    return parts;
  };
  const single = elements(1), dense = elements(10);
  assert.deepEqual(single[1], dense[1]);
  assert.ok(single[4].length >= 5);
  assert.ok(dense[4].length > single[4].length * 4);
  assert.ok(dense[3].length > single[3].length * 4);
});

test('grid cladding and glazing size independently across both towers and the galleries', () => {
  const source = iteration('tower');
  const parts = (claddingPanelSize, glazingPanelSize) => {
    const model = buildModel({ ...source, params: { ...source.params, claddingPanelSize, glazingPanelSize } });
    const tower = model.getObjectByName('West blade tower');
    const gallery = model.getObjectByName('Curved inter-tower connections');
    const measures = ['Flowing façade panels', 'Flush façade glazing']
      .map((name) => tower.getObjectByName(name).geometry.attributes.position.count);
    measures.push(...['Gallery cladding joint', 'Gallery glazing mullion'].map((name) => {
      let count = 0;
      gallery.traverse((item) => { if (item.name === name) count += 1; });
      return count;
    }));
    disposeModel(model);
    return measures;
  };
  const baseline = parts(430, 430);
  const smallClay = parts(62, 430);
  const smallGlass = parts(430, 62);
  for (const i of [0, 2]) {
    assert.ok(smallClay[i] > baseline[i]);
    assert.equal(smallGlass[i], baseline[i]);
  }
  for (const i of [1, 3]) {
    assert.ok(smallGlass[i] > baseline[i]);
    assert.equal(smallClay[i], baseline[i]);
  }
});

test('a rotated pair fits the activity between the towers and opens the atrium upward', () => {
  const source = iteration('tower');
  Object.assign(source.params, { width: 119, depth: 86, towerPlacement: 73, towerSpacing: 95, podiumLevels: 4,
    towerLean: 10, fluidity: 11 });
  source.courtyard = { use: 'pool', area: 68 };
  const model = buildModel(source);
  const { courtyard } = model.userData.sitePlan;
  assert.ok(courtyard.width * courtyard.depth > 20);
  assert.ok(model.getObjectByName('Swimming water'));
  const { podiumOpenings } = model.userData.towerFit;
  assert.equal(podiumOpenings.length, 4);
  for (const [i, level] of podiumOpenings.entries()) {
    if (!i) continue;
    assert.ok(level.atriumArea > podiumOpenings[i - 1].atriumArea);
    assert.ok(level.terraceArea < podiumOpenings[i - 1].terraceArea);
  }
  disposeModel(model);
});

test('a tower can bead cladding and full-height glazing independently', () => {
  const source = iteration('tower');
  const params = { ...source.params, glazingStyle: 'full', glazingField: 'grid', claddingField: 'grid', beadsPerFloor: 1 };
  function skin(treatment) {
    const model = buildModel({ ...source, params: { ...params, ...treatment } });
    const tower = model.getObjectByName('West blade tower');
    const arrays = ['Flowing façade panels', 'Flush façade glazing'].map((name) => tower.getObjectByName(name).geometry.attributes.position.array);
    disposeModel(model);
    return arrays;
  }
  const [flatClay, flatGlass] = skin({ printAmount: 0 });
  const [beadedClay, independentGlass] = skin({ printAmount: 90, printScope: 'cladding' });
  const [independentClay, beadedGlass] = skin({ printAmount: 90, printScope: 'glazing' });
  const [bothClay, bothGlass] = skin({ printAmount: 90, printScope: 'both' });
  assert.deepEqual(independentGlass, flatGlass);
  assert.deepEqual(independentClay, flatClay);
  assert.notDeepEqual(beadedClay, flatClay);
  assert.notDeepEqual(beadedGlass, flatGlass);
  assert.deepEqual(bothClay, beadedClay);
  assert.deepEqual(bothGlass, beadedGlass);
});

test('bearing clearance checks the span between the footing and attachment', () => {
  const ctx = { obstacles: [], routes: [{ points: [point(-4, 3, 0), point(4, 3, 0)], width: 3 }] };
  assert.equal(supportClears(point(0, 0, 0), point(0, 7, 0), .33, ctx), false);
  assert.equal(supportClears(point(0, 0, 3), point(0, 7, 3), .33, ctx), true);
  assert.equal(supportClears(point(0, 0, 3), point(0, 7, -2), .33, ctx), false);
});

test('terrace clearance checks the full swept strip between sparse route stations', () => {
  const square = (r) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => point(x, 4, z));
  const deck = { outer: square(5), inner: square(3), cut: [], level: 1 };
  const ctx = { shell: shellFor(presets.tower.defaults) };
  const clearance = terraceClearance([deck], ctx);
  const path = [point(-8, 1.9, 0), point(8, 1.9, 0)];
  assert.equal(clearance.evaluate(path, () => 2).avoid.length, 1);
  const lower = path.map((q) => q.clone().setY(0));
  assert.ok(clearance.evaluate(lower, () => 2).minimum > 2.6);
  assert.equal(clearance.evaluate(lower, () => 2).avoid.length, 0);
  const edge = [point(-2, 1.9, 2.65), point(2, 1.9, 2.65)];
  assert.equal(clearance.evaluate(edge, () => .5).avoid.length, 0);
  assert.equal(clearance.evaluate(edge, () => 2).avoid.length, 1);
});

test('finish changes preserve mesh positions and restore the clay model', () => {
  const model = buildModel(iteration('arena'));
  const target = model.getObjectByName('Closed arena saddle shell');
  const original = target.material;
  const geometry = target.geometry;
  applyMaterialStudy(model, defaultMaterialStudy('arena'));
  assert.notEqual(target.material, original);
  assert.equal(target.geometry, geometry);
  clearMaterialStudy(model);
  assert.equal(target.material, original);
  disposeModel(model);
});

test('clear massing glass and glazing finishes change optics independently of geometry', () => {
  const source = iteration('tower');
  const model = buildModel({ ...source, form: { glazing: 'clear' } });
  const glass = model.getObjectByName('Flush façade glazing');
  const original = glass.material;
  assert.ok(original.transmission > .9);
  const geometry = glass.geometry;
  const study = defaultMaterialStudy('tower');
  study.zones.glazing = 'frost';
  applyMaterialStudy(model, study);
  assert.ok(glass.material.roughness > original.roughness);
  assert.equal(glass.geometry, geometry);
  clearMaterialStudy(model);
  assert.equal(glass.material, original);
  disposeModel(model);
});
