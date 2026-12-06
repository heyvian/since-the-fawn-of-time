import { MeshBasicMaterial, SphereGeometry } from '../vendor/three.js';
import { beam, clamp, group, horizontalDistance, mesh, point, solid, tangent } from './geometry.js';
import { matchedWalk } from './deck-junctions.js';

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

function districtApproach(points, sample) {
  const port = points[0];
  const outgoing = tangent(points, 0).negate();
  const route = [port];
  let direction = outgoing;
  for (let step = 0; step < 15; step += 1) {
    const options = [];
    for (const angle of [0, .32, -.32, .65, -.65, 1.0, -1.0, 1.45, -1.45, ...(step < 4 ? [1.9, -1.9, 2.3, -2.3] : [])]) {
      const nextDirection = point(direction.x * Math.cos(angle) - direction.z * Math.sin(angle), 0,
        direction.x * Math.sin(angle) + direction.z * Math.cos(angle));
      const last = route.at(-1);
      const next = last.clone().addScaledVector(nextDirection, .92);
      const match = sample(next, .21);
      if (!match || route.slice(0, -1).some((q) => horizontalDistance(q, next) < .82)) continue;
      const side = point(nextDirection.z, 0, -nextDirection.x);
      const verge = [-.34, .34].filter((offset) => sample(next.clone().setY(match.y).addScaledVector(side, offset), .22)).length;
      if (!verge && step > 1) continue;
      next.y = match.y;
      if (points.slice(1, 13).some((p) => horizontalDistance(p, next) < .7)) continue;
      options.push({ next, direction: nextDirection, score: verge * 5 + nextDirection.dot(outgoing) * 2 - Math.abs(angle) });
    }
    if (!options.length) break;
    const winner = options.sort((a, b) => b.score - a.score)[0];
    direction = winner.direction;
    route.push(winner.next);
  }
  return route.slice(1).reverse();
}

export function networkWalks(routes, ctx) {
  const walks = [];
  for (const route of routes) {
    if (route.points.length < 5) continue;
    const { points, width, branch, use, through } = route;
    const walkSurface = (q) => route.walkSurface?.(q, .65) ?? ctx.districtSurface(q);
    const resolve = (points) => matchedWalk(points, walkSurface);
    const incoming = districtApproach(points, ctx.districtSurface);
    const outgoing = through ? districtApproach([...points].reverse(), ctx.districtSurface).reverse() : [];
    const entryHold = { kind: use === 'arrival' ? 'arrival' : 'entrance', seconds: use === 'arrival' ? 7 : 3.4 };
    const everyone = [...incoming, ...points, ...outgoing];
    walks.push({
      points: resolve(everyone), width: Math.min(width, 2.7), count: through ? 4 : 3,
      speed: through ? 1.25 : 1.15, hold: through ? undefined : entryHold, sample: walkSurface,
    });
    if (branch) {
      const knot = points.findIndex((q) => q.distanceTo(branch.points[0]) < .06);
      if (knot >= 0) walks.push({ points: resolve([...incoming, ...points.slice(0, knot + 1), ...branch.points.slice(1)]),
        width: Math.min(branch.width, 1.6), count: 2, speed: 1.02, hold: entryHold, sample: walkSurface });
    }
    for (const stop of (route.stays ?? []).slice(0, 2)) {
      const start = Math.max(0, stop.index - 13);
      walks.push({ points: resolve([...points.slice(start, stop.index), ...stop.points]), width: .9,
        count: stop.capacity, speed: .88, hold: { kind: stop.kind, seconds: stop.kind === 'market' ? 13 : 16, facing: stop.facing } });
    }
  }
  return walks;
}

function measureWalk(points) {
  const cumulative = [0];
  for (let i = 1; i < points.length; i += 1) {
    cumulative.push(cumulative[i - 1] + points[i].distanceTo(points[i - 1]));
  }
  return { cumulative, length: cumulative.at(-1) };
}

function prepareAgent(walk, i, count, person, measure) {
  const { points, width, hold, sample, speed: pace = 1.22, loop } = walk;
  const { cumulative, length } = measure;
  const speed = pace * (i ? .91 + (i % 4) * .085 : 1);
  const leg = length / speed;
  const dwell = hold ? hold.seconds * (1 + i % 3 * .10) : 0;
  const wander = loop ? leg : leg * 2 + dwell + 1.3;
  const stagger = hold ? leg + dwell * (.16 + i * .10) - (i === 0 ? .6 : 0) : (i + .58) / count * leg;
  const lane = i % 2 ? -.19 : .19;
  return { ...person, points, cumulative, length, sample, width, lane, speed, leg, wander, stagger,
    hold, dwell, loop, i, count };
}

export function renderOccupants(parent, walks) {
  const host = group(parent, 'People for scale');
  host.userData.previewContext = true;
  const agents = [];
  for (const walk of walks) {
    if (walk.points.length < 2) continue;
    const measure = measureWalk(walk.points);
    if (measure.length < 1.4) continue;
    const count = walk.count ?? 2;
    for (let i = 0; i < count; i += 1) {
      const colour = colours[agents.length % colours.length];
      const agent = prepareAgent(walk, i, count, figure(host, colour, i % 2 ? -1 : 1), measure);
      agent.body.userData.destination = walk.hold?.kind ?? 'through movement';
      agents.push(agent);
    }
  }
  function move(seconds) {
    for (const agent of agents) {
      const { body, legs, points, cumulative, length, sample, width, lane, speed, leg, wander, stagger, hold, dwell, loop, i, count } = agent;
      const progress = (seconds + stagger) % wander;
      const standing = !loop && progress >= leg && progress < leg + dwell;
      const returning = !loop && progress >= leg + dwell;
      const walked = returning ? length - (progress - leg - dwell) * speed : speed * progress;
      const endReached = walked <= 0 || walked >= length;
      const distance = clamp(walked - (standing ? Math.floor(i / 2) * .59 : 0), 0, length);
      const at = Math.max(1, cumulative.findIndex((m) => m >= distance));
      const from = points[at - 1], to = points[at];
      const t = (distance - cumulative[at - 1]) / Math.max(.001, cumulative[at] - cumulative[at - 1]);
      const direction = tangent(points, at - 1).lerp(tangent(points, at), t).normalize();
      const across = point(direction.z, 0, -direction.x);
      const rest = standing ? clamp((progress - leg) * 3.2, 0, 1) : 0;
      const space = width * lane + (count > 1 ? (i % 2 ? -.24 : .24) * rest : 0);
      const center = body.position.copy(from).lerp(to, t);
      const deck = sample?.(center);
      const offset = center.clone().addScaledVector(across, space);
      const sideDeck = sample?.(offset);
      if (!deck || sideDeck) center.copy(offset);
      if (sideDeck || deck) center.y = (sideDeck ?? deck).y + .009;
      const heading = standing && hold?.facing ? direction.clone().lerp(hold.facing.clone().sub(center).setY(0).normalize(), rest) : direction;
      body.rotation.y = Math.atan2(heading.x, heading.z) + (returning ? Math.PI : 0);
      const pace = standing || endReached ? 0 : Math.sin(distance * Math.PI * 2 / .72) * .34;
      legs[0].rotation.x = pace;
      legs[1].rotation.x = -pace;
      body.userData.activity = standing ? hold.kind : 'walking';
    }
  }
  move(0);
  host.userData.move = move;
  return host;
}
