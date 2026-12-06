import { MeshBasicMaterial, SphereGeometry } from '../vendor/three.js';
import { beam, group, horizontalDistance, mesh, point, solid } from './geometry.js';

const colours = ['#713a4b', '#386573', '#ad6946'].map((color) => new MeshBasicMaterial({ color }));
const head = new SphereGeometry(.104, 8, 6);
const clothed = (part, colour) => {
  part.material = colour;
  part.userData.previewContext = true;
  part.castShadow = false;
  part.receiveShadow = false;
  return part;
};

function figure(parent, colour, stride) {
  const body = group(parent, '1.70 m scale figure');
  const panels = [[.67, .136, .085, -.03], [.93, .115, .095, -.06],
    [1.30, .229, .105, .035], [1.45, .104, .078, .088]].map(([y, x, z, sweep]) => [
    point(-x, y, sweep), point(-x * .52, y, -z + sweep), point(x * .55, y, -z + sweep),
    point(x, y, sweep), point(x * .54, y, z + sweep), point(-x * .52, y, z + sweep),
  ]);
  clothed(solid(body, panels, 'clay', 'Folded figure silhouette'), colour);
  const scalp = clothed(mesh(body, head, 'clay', 'Head'), colour);
  scalp.position.set(.026, 1.596, .079);
  scalp.userData.sharedGeometry = true;
  const legs = [];
  for (const sign of [-1, 1]) {
    const pivot = group(body, 'Stride');
    pivot.position.set(sign * .085, .76, -.026);
    clothed(beam(pivot, point(0, 0, 0), point(sign * .023, -.735, sign * stride * .12), .091, 'shade', 'Tapered leg', 5), colour);
    legs.push(pivot);
  }
  return { body, legs };
}

export function renderOccupants(parent, walks) {
  const host = group(parent, 'People for scale');
  host.userData.previewContext = true;
  const agents = [];
  for (const { points, width, count = 2, speed = 1.22 } of walks) {
    if (points.length < 2) continue;
    const cumulative = [0];
    for (let i = 1; i < points.length; i += 1) cumulative.push(cumulative[i - 1] + horizontalDistance(points[i], points[i - 1]));
    const length = cumulative.at(-1);
    if (length < 1.4) continue;
    for (let i = 0; i < count; i += 1) {
      const colour = colours[agents.length % colours.length];
      agents.push({ ...figure(host, colour, i % 2 ? -1 : 1), points, cumulative, length, width, speed,
        offset: (i + .58) / count * length, lane: i % 2 ? -.16 : .16 });
    }
  }
  function move(seconds) {
    for (const { body, legs, points, cumulative, length, width, speed, offset, lane } of agents) {
      const progress = (seconds * speed + offset) % (length * 2);
      const back = progress >= length;
      const distance = back ? 2 * length - progress : progress;
      const i = Math.max(1, cumulative.findIndex((m) => m >= distance));
      const from = points[i - 1], to = points[i];
      const direction = to.clone().sub(from).setY(0).normalize();
      const t = (distance - cumulative[i - 1]) / Math.max(.001, cumulative[i] - cumulative[i - 1]);
      body.position.copy(from).lerp(to, t).addScaledVector(point(direction.z, 0, -direction.x), width * lane);
      body.rotation.y = Math.atan2(direction.x, direction.z) + (back ? Math.PI : 0);
      const pace = seconds ? Math.sin((seconds * 1.72 + offset) * Math.PI * 2) * .23 : .11;
      legs[0].rotation.x = pace;
      legs[1].rotation.x = -pace;
    }
  }
  move(0);
  host.userData.move = move;
  return host;
}
