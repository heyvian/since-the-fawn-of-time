import { BufferGeometry, Float32BufferAttribute } from '../vendor/three.js';
import { towerLinkDefaults } from '../connections.js';
import { languages } from './precedents.js';
import { buildGallery, fitGallery, fitGalleryLandings, galleryOpeningWidth } from './bridges.js';
import { area, atHeight, beam, box, buffer, center, clamp, closedShell, deck, group, horizontalDistance, lateral, mesh, mix, point, shellBearing, skin, smooth, solid, tangent, tau } from './geometry.js';
import { fitPortal, portalBreaks, portalFraction, portalPoint, portalSpan } from './portals.js';
import { hull, inside, makeLanding } from './routes.js';
import { arenaSection, bladeRing, terraceRing, venueSection } from './studio-profiles.js';
import { fitTowerPlacement, growRoofShoulders, leanTowers, parcelTerrace, renderCourtyard, renderRoof } from './tower-public.js';
import { terraceUnderside } from './terrace-clearance.js';
import { climateProfile } from './environment.js';
import { renderMarketStall } from './route-programme.js';
import { shellArch } from '../shell-study.js';
import { addCellField, beadPanel, beadPatch, beadReturn, beadSurface, envelopeCell, panelSpan, printApplies, wallIsOpaque } from './envelope.js';
import { guardBand, segmentedGuards, terraceRailStations } from './guard-bands.js';
import { supportClears } from './supports.js';

function ringProfile({ width, depth, y, t = 0, p, dx = 0, dz = 0, angle = 0, reverse = 1, lift = 0, scale = 1 }) {
  const form = languages[p.language] ?? languages.ribbon;
  const ease = mix(form.exponent * 1.15, form.exponent * .93, p.fluidity / 100);
  const count = form.faceting > .6 ? 24 : 56;
  const twist = angle + reverse * (p.twist / 100 - .32) * .66 * smooth(t);
  const lobes = .05 + p.lobe / 100 * (p.language === 'porous' ? .15 : .10);
  const exponent = clamp(ease, .38, .98);
  const rise = Math.sin(t * Math.PI) * (p.lean - 35) / 100;
  return Array.from({ length: count }, (_, i) => {
    const a = i / count * tau;
    const c = Math.cos(a), s = Math.sin(a);
    const flare = 1 + lobes * (Math.cos(3 * a - .55 - t * 1.3) * .73 + Math.sin(2 * a + t) * .27);
    const x = Math.sign(c) * Math.abs(c) ** exponent * width * .5 * flare * scale;
    const z = Math.sign(s) * Math.abs(s) ** exponent * depth * .5 * flare * scale;
    return point(x * Math.cos(twist) - z * Math.sin(twist) + dx + rise * width * .18 * reverse,
      y + lift * (.67 * Math.sin(a - .54) + .33 * Math.cos(2 * a + twist)),
      x * Math.sin(twist) + z * Math.cos(twist) + dz + rise * depth * .30);
  });
}

function transform(ring, pose, cell = 0) {
  return ring.map((q) => pose(q, cell));
}

function inward(ring, factor) {
  const c = center(ring);
  return ring.map((q) => c.clone().lerp(q, factor).setY(q.y));
}

function ringPlate(parent, outer, inner, outerBottom, innerBottom, finish, name, cut = []) {
  const count = outer.length;
  const positions = [outer, inner, innerBottom, outerBottom].flatMap((ring) => ring.flatMap((q) => q.toArray()));
  const indices = [];
  for (let r = 0; r < 4; r += 1) {
    const next = (r + 1) % 4;
    for (let i = 0; i < count; i += 1) {
      if (cut.includes(i)) continue;
      const j = (i + 1) % count;
      indices.push(r * count + i, next * count + i, r * count + j,
        r * count + j, next * count + i, next * count + j);
    }
  }
  for (const [index, reverse] of [[cut[0], false], [(cut.at(-1) + 1) % count, true]]) {
    if (!cut.length) break;
    const cap = [index, count + index, count * 2 + index, count * 3 + index];
    if (reverse) cap.reverse();
    const [a, b, c, d] = cap;
    indices.push(a, b, c, a, c, d);
  }
  return mesh(parent, buffer(positions, indices), finish, name);
}

function entries(ring, key, width, target) {
  const origin = center(ring);
  const approach = target.clone().sub(origin).setY(0).normalize();
  return {
    candidates: ring.map((_, index) => makeLanding(ring, index, ring[0].y, width, key))
      .map((port) => ({ ...port, alignment: (1 - port.normal.dot(approach)) * 10 }))
      .filter((port) => port.normal.dot(approach) > .16)
      .sort((a, b) => a.alignment - b.alignment).filter((_, i) => i % 2 === 0).slice(0, 13),
  };
}

function facadeBatch(parent, body, doors, solarPanels, p, ctx) {
  const apertures = doors.filter(({ owner }) => owner === body.key);
  // Keep cladding and glass on a common face where the enclosure joins a cut.
  const sealed = apertures.some(({ portal }) => portal);
  const shell = group(parent, 'Continuous envelope');
  const glass = group(parent, sealed ? 'Flush glazing' : 'Recessed glazing');
  const structure = group(parent, 'Envelope seams and structure');
  const layers = body.rings;
  const count = layers[0].length;
  const surface = [[], [], [], [], []];
  const faces = [[], [], [], [], []];
  const centers = layers.map(center);
  function add(quad, type) {
    const offset = surface[type].length / 3;
    surface[type].push(...quad.flatMap((q) => q.toArray()));
    for (let i = 1; i < quad.length - 1; i += 1) faces[type].push(offset, offset + i, offset + i + 1);
  }
  function shapedPanel(quad, normal, floor, j, cladding, t, profile) {
    const pattern = cladding ? p.claddingPattern : p.windowPattern;
    const strength = pattern === 'top' ? mix(.16, 1, t) : pattern === 'bottom' ? mix(1, .16, t)
      : pattern === 'random' ? .10 + .90 * (((floor * 131 + j * 73 + floor * j * 17) % 97) / 96) : 1;
    const relief = cladding ? p.claddingRelief ?? 0 : p.windowRelief ?? 0;
    const fold = cladding && !relief ? ctx.shell.gauge * ctx.shell.rise * (.32 + .32 * shellArch(ctx.shell, 2 * (j % 7) / 6 - 1)) : 0;
    const depth = relief / 100 * strength + fold;
    const framed = !cladding && p.glazingStyle === 'framed';
    const full = !cladding && p.glazingStyle === 'full';
    const field = cladding ? p.claddingField : p.glazingField;
    const joint = field === 'grid' && !cladding && !framed
      ? Math.min(.05, .02 / horizontalDistance(quad[0], quad[3])) : 0;
    if (field && field !== 'grid') {
      addCellField(quad, normal, field, p, (floor * 11 + j * 7) % 31, cladding, add,
        ctx.envelopeAllowance, relief / 100 * strength * .65, profile);
      return quad;
    }
    if (profile) {
      const beadDepth = relief / 100 * strength || (field === 'grid' && cladding ? .04 : 0);
      beadPanel(profile, cladding, framed, beadDepth, add, joint, 3);
      return quad;
    }
    if (!depth && !framed && !joint) {
      add(quad, cladding ? 0 : 1);
      return quad;
    }
    const x = framed ? .16 : cladding ? .15 : joint || .07;
    const y = joint && !depth ? 0 : full ? .012 : framed ? .12 : cladding ? .14 : .065;
    const face = (u, v) => envelopeCell(quad, u, v);
    const inner = [face(x, y), face(x, 1 - y), face(1 - x, 1 - y), face(1 - x, y)];
    const proposed = inner.map((q) => q.clone().addScaledVector(normal, depth));
    const panel = depth <= 0 || proposed.every(ctx.envelopeAllowance) ? proposed : inner;
    for (let i = 0; i < quad.length; i += 1) {
      if (!y && i % 2 === 1) continue;
      const next = (i + 1) % quad.length;
      add([quad[i], quad[next], panel[next], panel[i]], cladding || framed ? 0 : joint && i % 2 === 0 ? 3 : 1);
    }
    add(panel, cladding ? 0 : 1);
    return panel;
  }
  for (let floor = 0; floor < layers.length - 1; floor += 1) {
    const t = floor / (layers.length - 1);
    const row = layers[floor];
    const next = layers[floor + 1];
    const entries = apertures.filter((door) => Math.abs(door.point.y - row[0].y) < .14);
    const openings = entries.flatMap(({ portal }) => portal ? [portal] : []);
    const detailedOpenings = apertures.flatMap(({ portal, terrace, tier }) => (portal?.floorAligned || terrace || tier === 'low') && portal
      && (portal.row === row || portal.row === next || portal.next === row) ? [portal] : []);
    const bays = Array.from({ length: count }, (_, j) => {
      const k = (j + 1) % count;
      const mid = row[j].clone().lerp(row[k], .5);
      const cleared = entries.some((door) => !door.portal && horizontalDistance(door.point, mid) < door.width * .65);
      const cladding = wallIsOpaque(body, p, floor, j);
      const factor = sealed || p.printAmount ? 1 : cladding ? 1.008 : .976;
      const quad = [centers[floor].clone().lerp(row[j], factor), centers[floor + 1].clone().lerp(next[j], factor),
        centers[floor + 1].clone().lerp(next[k], factor), centers[floor].clone().lerp(row[k], factor)];
      const cuts = openings.flatMap((portal) => {
        const span = portalSpan(portal, j);
        return span ? [{ span, portal }] : [];
      });
      const normal = point(row[k].z - row[j].z, 0, row[j].x - row[k].x).normalize();
      return { cleared, cuts, quad, cladding, normal, printed: !cleared && !cuts.length && printApplies(p, cladding) };
    });
    for (let j = 0; j < count; j += 1) {
      const { cleared, cuts, cladding, normal, printed } = bays[j];
      let { quad } = bays[j];
      if (cleared) continue;
      if (cuts.length) {
        const [a, b, c, d] = quad;
        const split = cuts.flatMap(({ span }) => span);
        const stops = [0, 1, ...split].sort((x, y) => x - y)
          .filter((value, i, sorted) => i === 0 || value - sorted[i - 1] > 1e-7);
        for (let i = 1; i < stops.length; i += 1) {
          const lo = stops[i - 1], hi = stops[i];
          const mid = (lo + hi) * .5;
          const through = cuts.filter(({ span }) => mid > span[0] && mid < span[1]);
          const head = Math.max(0, ...through.map(({ portal }) => portal.head)) / body.pitch;
          if (head >= 1 - 1e-7) continue;
          const low = a.clone().lerp(d, lo), high = a.clone().lerp(d, hi);
          const topLow = b.clone().lerp(c, lo), topHigh = b.clone().lerp(c, hi);
          add([low.lerp(topLow, head), topLow, topHigh, high.lerp(topHigh, head)], cladding ? 0 : 1);
        }
        continue;
      }
      const field = cladding ? p.claddingField : p.glazingField;
      const module = field ? panelSpan(p, cladding) : 0;
      let end = j;
      if (module) {
        const limit = field === 'grid' ? module * 1.36 : Math.max(module * 2.5, 2.45);
        for (let k = j + 1; k < count; k += 1) {
          const candidate = bays[k];
          const across = horizontalDistance(quad[0], candidate.quad[3]);
          const tight = horizontalDistance(candidate.quad[0], candidate.quad[3]) < module * .46;
          if (candidate.cladding !== cladding || candidate.cuts.length || candidate.cleared || candidate.normal.dot(normal) < .995
            || (across > limit && (!tight || across > limit * 1.36))) break;
          end = k;
        }
        if (end > j) quad = [quad[0], quad[1], bays[end].quad[2], bays[end].quad[3]];
      }
      const width = (horizontalDistance(quad[0], quad[3]) + horizontalDistance(quad[1], quad[2])) / 2;
      const pieces = field === 'grid' ? Math.max(1, Math.round(width / module)) : 1;
      const columns = (end - j + 1) / pieces;
      for (let k = 0; k < pieces; k += 1) {
        const panelQuad = pieces === 1 ? quad : [[k, 0], [k, 1], [k + 1, 1], [k + 1, 0]]
          .map(([u, v]) => envelopeCell(quad, u / pieces, v));
        const column = j + k * columns;
        const fade = detailedOpenings.length ? (u, v) => {
          const station = column + u * columns;
          return Math.min(...detailedOpenings.map((portal) => {
            const t = portalFraction(portal, station);
            const side = Math.max(0, -t, t - 1) * (portal.hi - portal.lo);
            const beyond = portal.row === next ? (1 - v) : portal.next === row ? v : 0;
            return Math.max(smooth(clamp(beyond / .33, 0, 1)), smooth(clamp(side / 1.25, 0, 1)));
          }));
        } : undefined;
        const profile = printed ? beadSurface(panelQuad, normal, p, { floor, column, count, columns, fade,
          coreAt: (v) => centers[floor].clone().lerp(centers[floor + 1], v) }, ctx.envelopeAllowance) : undefined;
        const panel = shapedPanel(panelQuad, normal, floor, j, cladding, t, profile);
        if (profile) {
          const addJamb = (section) => add(section, 2);
          if (k === 0 && !bays[(j + count - 1) % count].printed) beadReturn(profile, panelQuad, 0, addJamb);
          if (k === pieces - 1 && !bays[(end + 1) % count].printed) beadReturn(profile, panelQuad, 1, addJamb);
        }
        if (!cladding && width / pieces > .10) solarPanels.push({ corners: panel, normal, width: width / pieces, phase: j });
      }
      const regular = !printed && !field;
      if (regular && (cladding || p.glazingStyle === 'original' || p.glazingStyle == null)
        && floor % (body.rings.length > 16 ? 3 : 1) === 0 && j % (p.fabrication > 65 ? 3 : 6) === 0) {
        const stop = Math.min(body.rings.length - 1, floor + (body.rings.length > 16 ? 3 : 1));
        const a = centers[floor].clone().lerp(row[j], .997);
        const b = centers[stop].clone().lerp(layers[stop][j], .997);
        beam(structure, a, b, cladding ? .18 : .105, cladding ? 'edge' : 'shade', cladding ? 'Shell panel seam' : 'Glazing mullion', 4);
      }
      j = end;
    }
  }
  if (faces[0].length) mesh(shell, buffer(surface[0], faces[0]), printApplies(p, true) ? 'printBead' : 'clay', 'Flowing façade panels');
  if (faces[1].length) mesh(glass, buffer(surface[1], faces[1]), 'glass', sealed ? 'Flush façade glazing' : 'Glazing recessed behind the skin');
  if (faces[2].length) mesh(shell, buffer(surface[2], faces[2]), 'printBead', 'Reveals between flat and printed bays');
  if (faces[3].length) mesh(structure, buffer(surface[3], faces[3]), printApplies(p, false) ? 'printBead' : 'edge', 'Glazing panel frames');
  if (faces[4].length) mesh(structure, buffer(surface[4], faces[4]), 'shade', 'Glazing layer mullions');
  for (const port of apertures) {
    if (port.portal) {
      if (!port.gallery || port.exterior) renderEntryClosure(parent, port, p, ctx);
      continue;
    }
    const portal = group(parent, port.gallery ? 'Sky gallery thresholds' : 'Program entrance');
    const corners = [-1, 1].map((sign) => port.point.clone().addScaledVector(port.tangent, sign * port.width * .57));
    const high = Math.min(body.pitch * .88, 3.5);
    for (const corner of corners) {
      beam(portal, corner, corner.clone().setY(corner.y + high), .26, 'shade', 'Portal jamb', 4);
    }
    beam(portal, corners[0].clone().setY(corners[0].y + high), corners[1].clone().setY(corners[1].y + high),
      .34, 'clay', 'Portal header', 4);
  }
}

function renderEntryClosure(parent, entry, p, ctx) {
  const { portal } = entry;
  const lobby = entry.tier === 'low' && ['west', 'east'].includes(entry.owner);
  const title = entry.terrace ? `Tower entrance from terrace level ${entry.terrace}` : lobby ? 'Low network lobby entrance' : 'Sealed entrance';
  const entrance = group(parent, title);
  const stations = [0, ...portalBreaks(portal), 1];
  const detailed = entry.terrace || lobby;
  const revealDepth = !detailed ? .08 : entry.solidBay ? .39 : p.glazingStyle === 'framed' ? .29 : .17;
  const sections = stations.map((t) => [
    portalPoint(portal, t, 0, revealDepth), portalPoint(portal, t, portal.head, revealDepth),
    portalPoint(portal, t, portal.head, revealDepth + .09), portalPoint(portal, t, 0, revealDepth + .09),
  ]);
  solid(entrance, sections, 'glass', 'Glazed entrance doors and sidelights');
  solid(entrance, stations.map((t) => [
    portalPoint(portal, t, -.18, -.06), portalPoint(portal, t, 0, -.06),
    portalPoint(portal, t, 0, .65), portalPoint(portal, t, -.18, .65),
  ]), 'path', 'Flush entrance threshold');
  const doorHalf = Math.min(.29, 1.1 / portal.width);
  for (const fraction of [0, .5 - doorHalf, .5, .5 + doorHalf, 1]) {
    beam(entrance, portalPoint(portal, fraction, 0, revealDepth - .026), portalPoint(portal, fraction, portal.head, revealDepth - .026),
      .082, 'shade', 'Entrance mullion', 4);
  }
  if (detailed) entranceSurround(entrance, entry, p, ctx, revealDepth, doorHalf);
}

function entranceSurround(host, entry, p, ctx, revealDepth, doorHalf) {
  const { portal, solidBay } = entry;
  const field = (solidBay ? p.claddingField : p.glazingField) ?? 'grid';
  const framed = p.glazingStyle === 'framed';
  const printed = printApplies(p, solidBay);
  const jambWidth = solidBay ? clamp(ctx.shell.gauge + panelSpan(p, true) * .037, .16, .38) : framed ? .19 : .086;
  const jamb = clamp(jambWidth / portal.width, .02, .17);
  const head = 1 - jambWidth / portal.head;
  const chamfer = { grid: 0, hex: .095, warped: .12, voronoi: .14, branching: .17 }[field];
  const breaks = portalBreaks(portal);
  const at = (u, v, inset = 0) => portalPoint(portal, u, v * portal.head, inset);
  const quad = [at(0, 0), at(0, 1), at(1, 1), at(1, 0)];
  const relief = (solidBay ? p.claddingRelief : p.windowRelief) ?? 0;
  const profile = beadSurface(quad, portal.normal, { ...p, printAmount: printed ? p.printAmount * .57 : 0 }, {
    floor: portal.floor, phase: [portal.floor, portal.floor + portal.head / portal.pitch],
    column: portal.lo, columns: portal.hi - portal.lo, count: portal.row.length, sectionAt: at, breaks,
  }, ctx.envelopeAllowance);
  const outer = [[0, 0], [0, 1], [0, 1], [1, 1], [1, 1], [1, 0]];
  const inner = [[jamb, 0], [jamb, head - chamfer], [jamb + chamfer * .62, head],
    [1 - jamb - chamfer * .62, head], [1 - jamb, head - chamfer * (field === 'warped' ? .62 : 1)], [1 - jamb, 0]];
  const positions = [], indices = [];
  const add = (face) => {
    const start = positions.length / 3;
    positions.push(...face.flatMap((q) => q.toArray()));
    for (let i = 1; i < face.length - 1; i += 1) indices.push(start, start + i, start + i + 1);
  };
  for (let i = 0; i < outer.length - 1; i += 1) {
    const j = i + 1;
    const band = [[...outer[i], 0], [...inner[j], 1], [...inner[i], 1]];
    if (outer[i][0] !== outer[j][0] || outer[i][1] !== outer[j][1]) band.splice(1, 0, [...outer[j], 0]);
    beadPatch(profile, band, 0, add,
      ([u, v, inset], course) => profile.at(u, v, clamp(relief / 180, -.15, .15) * Math.sin(Math.PI * inset), course)
        .lerp(at(u, v, revealDepth - .012), inset ** 3));
  }
  if (indices.length) mesh(host, buffer(positions, indices), printed ? 'printBead' : solidBay ? 'clay' : 'shade',
    solidBay ? 'Façade-shaped shell doorway frame' : 'Façade-shaped glazing doorway frame');
  for (const v of printed && !solidBay ? profile.layers : []) {
    for (const [lo, hi] of [[jamb, .5 - doorHalf], [.5 + doorHalf, 1 - jamb]]) {
      if (hi - lo > .06 && v < head - chamfer) beam(host, at(lo, v, revealDepth - .024), at(hi, v, revealDepth - .024),
        .025, 'shade', 'Glazing layer line at entrance sidelight', 4);
    }
  }
}

function floors(parent, body, p, detailing) {
  const host = group(parent, 'Level floor plates');
  for (const [i, ring] of body.rings.entries()) {
    const slab = inward(ring, i === body.rings.length - 1 ? .996 : .96);
    const bottom = atHeight(slab, slab[0].y - (detailing?.depth ?? 28) / 100);
    if (body.atrium && i > 0) {
      const opening = inward(slab, body.atrium);
      ringPlate(host, slab, opening, bottom, atHeight(opening, bottom[0].y), 'edge', 'Open atrium floor slab');
    } else solid(host, [bottom, slab],
      i === body.rings.length - 1 ? 'path' : 'edge', i === body.rings.length - 1 ? 'Roof terrace' : 'Floor slab');
    if (detailing && detailing.system !== 'off' && i < body.rings.length - 1) {
      const structural = group(host, 'Columns tied to level slabs');
      for (let j = 2; j < ring.length; j += Math.max(5, Math.round(detailing.span / 1.6))) {
        const a = center(ring).lerp(ring[j], .68);
        const b = center(body.rings[i + 1]).lerp(body.rings[i + 1][j], .68);
        beam(structural, a, b, detailing.column / 100, 'shade', 'Perimeter bearing between floor diaphragms', 4);
      }
    }
  }
  if (detailing?.system === 'core' && !body.atrium) {
    const lower = center(body.rings[0]);
    const upper = center(body.rings.at(-1));
    const narrowest = Math.min(...body.rings.flatMap((ring) => ring.map((q) => horizontalDistance(center(ring), q))));
    const width = clamp(narrowest * .40, .8, 2.6);
    const levels = body.rings.map((ring, i) => lower.clone().lerp(upper, i / (body.rings.length - 1)).setY(ring[0].y));
    for (const axis of [point(1, 0, 0), point(0, 0, 1)]) {
      const shift = point(axis.z, 0, -axis.x);
      const course = levels.map((q) => [q.clone().addScaledVector(axis, -width).addScaledVector(shift, -.17),
        q.clone().addScaledVector(axis, width).addScaledVector(shift, -.17),
        q.clone().addScaledVector(axis, width).addScaledVector(shift, .17),
        q.clone().addScaledVector(axis, -width).addScaledVector(shift, .17)]);
      solid(host, course, 'shade', 'Core wall coupled to floor plates');
    }
  }
}

function baseToGrade(parent, ring, ctx) {
  const lower = ring.map((q) => q.clone().setY(Math.min(q.y - .26, ctx.groundAt(q.x, q.z) - .13)));
  const top = atHeight(ring, ring[0].y - .23);
  const mid = lower.map((q, i) => q.clone().lerp(top[i], .55));
  const axis = center(ring);
  for (const q of mid) {
    const inward = axis.clone().sub(q).setY(0).normalize();
    q.addScaledVector(inward, ctx.shell.gauge * ctx.shell.rise * .45);
  }
  const sections = lower.map((q, i) => [q, mid[i], top[i]]);
  const inside = sections.map((row) => row.map((q) => q.clone()
    .addScaledVector(axis.clone().sub(q).setY(0).normalize(), ctx.shell.gauge)));
  closedShell(parent, sections, inside, 'shade', 'Shell plinth scribed to site grade', true);
}

function volumeObstacle(body, from = 0, to = body.rings.length - 1) {
  const first = body.rings[from];
  const last = body.rings[to];
  const subset = body.rings.slice(from, to + 1);
  return {
    key: body.key, from: first[0].y - .35, to: last[0].y + .02,
    polygon: hull(subset.flat().filter((_, index) => index % 2 === 0)),
  };
}

function towerPlan(p, ctx) {
  const g = ctx.grade + .24;
  const pitch = p.towerPitch / 10;
  const taller = Math.max(9, Math.floor((p.height - g) / pitch));
  const short = Math.max(6, Math.round(taller * (1 - p.asymmetry / 100 * .55)));
  const plazaLevel = ctx.terrace(g, pitch, p.podiumLevels, short - 3);
  const terraceIndex = Math.round((plazaLevel - g) / pitch);
  const pair = [short, taller].map((count, i) => {
    const side = i ? 1 : -1;
    const shelter = p.sanctuary === 'sheltered' ? 1 : p.sanctuary === 'vented' ? -1 : 0;
    const rings = Array.from({ length: count + 1 }, (_, floor) => {
      const wind = ctx.environment.windLocal.clone().multiplyScalar(ctx.environment.windWeight);
      return transform(bladeRing(p, side, floor / count, g + floor * pitch, wind, shelter, ctx.environment.windYaw), ctx.pose);
    });
    return { key: i ? 'east' : 'west', title: i ? 'East blade tower' : 'West blade tower', rings, pitch, side };
  });
  const placement = fitTowerPlacement(pair, p, ctx);
  const lean = leanTowers(pair, p.towerLean, ctx);
  growRoofShoulders(pair, p, ctx);
  const podium = Array.from({ length: terraceIndex }, (_, index) => {
    const level = index + 1;
    const encounter = (ctx.iteration.research.encounter - 35) / 100;
    const local = terraceRing(p, 1 - index * .046 + encounter * .08, g + level * pitch);
    const neutral = transform(local.map((q) => climateProfile(q, ctx.environment, p.depth * (.075 + level * .015))), ctx.pose);
    const outer = parcelTerrace(neutral, level, ctx);
    return { level, outer };
  });
  for (let i = 1; i < podium.length; i += 1) {
    podium[i].outer = podium[i].outer.map((q, j) => {
      const maximum = horizontalDistance(podium[i - 1].outer[j], ctx.pointAt) - .20;
      const reach = horizontalDistance(q, ctx.pointAt);
      return reach <= maximum ? q : ctx.pointAt.clone().lerp(q, maximum / reach).setY(q.y);
    });
  }
  const publicDeck = podium.at(-1);
  const amenityDeck = podium[Math.max(0, podium.length - 2)];
  const sky = { ...towerLinkDefaults.sky, perimeter: 82, ...ctx.iteration.connections?.sky };
  const roof = { ...towerLinkDefaults.roof, perimeter: 85, ...ctx.iteration.connections?.roof };
  const bridges = [];
  const preferred = clamp(Math.round(short * sky.level / 100), terraceIndex + 1, short - 1);
  const separation = Math.max(1, Math.round(short * sky.spacing / 100), Math.ceil((3.8 + sky.crown * .46) / pitch));
  const levels = Array.from({ length: Math.max(0, short - terraceIndex - 1) }, (_, i) => terraceIndex + 1 + i)
    .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
  function bridge(floor, settings, type) {
    const arrangement = type === 'sky' ? { ...settings, phase: bridges.length % 2 ? -1 : 1 } : settings;
    const gallery = fitGallery(pair[0].rings[floor], pair[1].rings[floor], arrangement, true);
    if (!gallery) return;
    gallery.start.owner = 'west';
    gallery.end.owner = 'east';
    for (const [i, entry] of [gallery.start, gallery.end].entries()) {
      entry.width = galleryOpeningWidth(gallery);
      entry.gallery = true;
      entry.portal = fitPortal(pair[i], entry, floor, entry.width);
    }
    fitGalleryLandings(gallery, floor, pitch);
    bridges.push({ gallery, floor, settings, type });
  }
  for (const floor of levels) {
    if (sky.mode === 'off' || bridges.length >= sky.count) break;
    if (bridges.some((span) => Math.abs(floor - span.floor) < separation)) continue;
    bridge(floor, sky, 'sky');
  }
  if (roof.mode !== 'off') bridge(short, roof, 'roof');
  function podiumDoors(tier, desired, width) {
    const doors = (deck) => entries(deck.outer, 'podium', width, ctx.ports[tier]).candidates.map((port) => ({ ...port, deck }));
    const candidates = doors(desired);
    // The occupied programme stays the same when a different public landing
    // offers a workable run from the survey deck.
    for (const deck of podium) {
      if (deck === desired) continue;
      const alternatives = doors(deck);
      for (const gate of alternatives) candidates.push({ ...gate,
        alignment: gate.alignment + 26 + Math.abs(deck.level - desired.level) * 7, alternateLevel: deck.level });
    }
    return { candidates };
  }
  const west = pair[0];
  const liftLevel = (tier, body) => {
    const start = ctx.ports[tier];
    const options = [1, 2, 3].filter((i) => body.rings[i]);
    return options.sort((a, b) => Math.abs(body.rings[a][0].y - start.y) - Math.abs(body.rings[b][0].y - start.y))[0];
  };
  function residentialDoors(tier, body = west, target = ctx.ports[tier]) {
    const candidates = entries(body.rings[0], body.key, 4.1, target).candidates;
    for (const floor of [liftLevel(tier, body), 1, 2].filter((n, i, all) => all.indexOf(n) === i)) {
      for (const gate of entries(body.rings[floor], body.key, 4.1, target).candidates) {
        candidates.push({ ...gate, alignment: gate.alignment + 62 + floor * 2,
          lift: { floor, base: body.rings[0][0].y } });
      }
    }
    return { candidates };
  }
  const targets = {
    commercial: podiumDoors('high', publicDeck, 6.6),
    amenities: podiumDoors('moderate', amenityDeck, 5.5),
    residential: residentialDoors('low'),
  };
  const arrivals = {
    balcony: (tier) => podiumDoors(tier, tier === 'high' ? publicDeck : amenityDeck, 6.3),
    interior: (tier, program) => {
      if (program === 'residential') return residentialDoors(tier);
      const body = pair[program === 'amenities' ? 1 : 0];
      const level = program === 'residential' ? 0 : program === 'commercial' ? publicDeck.level : amenityDeck.level;
      return entries(body.rings[level], body.key, 5.2, ctx.ports[tier]);
    },
    ground: (tier) => entries(pair[tier === 'moderate' ? 1 : 0].rings[0], 'ground', 5.2, ctx.ports[tier]),
  };
  const obstacles = pair.flatMap((body) => [[0, 2], [2, 4], [4, 6]].map(([a, b]) =>
    volumeObstacle(body, Math.min(a, body.rings.length - 1), Math.min(b, body.rings.length - 1))));
  const court = ctx.pose(point(0, g, p.depth * .06));
  const otherLobby = (entry, point) => residentialDoors('low', pair.find(({ key }) => key !== entry?.owner), point);
  const sharedLobby = podiumDoors('low', podium[0], 3.2);
  return { pair, lean, placement, podium, bridges, obstacles, targets, arrivals, otherLobby, sharedLobby, terraceIndex, plazaLevel, pitch, court,
    requested: sky.mode === 'off' ? 0 : sky.count, roofRequested: roof.mode !== 'off',
    footprints: [...pair.flatMap((body) => body.rings.map((ring, i) => ({ cell: 0, ring, upper: i > 0 }))),
      ...podium.map(({ outer }) => ({ cell: 0, ring: outer, upper: true }))] };
}

function fitTerraceDoors(plan, doors, p, ctx) {
  const result = [];
  for (const terrace of plan.podium) {
    const { level, outer, inner } = terrace;
    const plates = outer.flatMap((q, i) => {
      const j = (i + 1) % outer.length;
      return terrace.cut.includes(i) ? [] : [hull([q, outer[j], inner[j], inner[i]])];
    });
    const publicArrival = doors.find(({ deck }) => deck === terrace);
    for (const body of plan.pair) {
      const row = body.rings[level];
      const other = plan.pair.find((candidate) => candidate !== body);
      const obstacle = hull(other.rings[level]);
      let best;
      for (const [i, q] of row.entries()) {
        if (doors.some(({ owner, point, width }) => owner === body.key && Math.abs(point.y - q.y) < .15
          && horizontalDistance(point, q) < width / 2 + 1.4)) continue;
        const entry = makeLanding(row, i, q.y, 2.35, body.key);
        const portal = fitPortal(body, entry, level, entry.width);
        const jambs = [portalPoint(portal, 0, 0), portalPoint(portal, 1, 0)];
        if (horizontalDistance(...jambs) < 1.95) continue;
        for (const reach of [.8, 1.5, 2.4, 3.3, 4.25, 5.2]) {
          const landing = entry.point.clone().addScaledVector(entry.normal, reach);
          const edges = jambs.map((q) => q.clone().addScaledVector(entry.normal, reach));
          if ([landing, ...edges].some((q) => !plates.some((polygon) => inside(q, polygon, -.045)))) continue;
          if ([landing, ...edges, entry.point.clone().lerp(landing, .5)].some((q) => inside(q, obstacle, -.30))) continue;
          const solidBay = wallIsOpaque(body, p, level, i);
          const priority = p.terraceDoor === 'auto' || solidBay === (p.terraceDoor === 'solid') ? 0 : 5;
          const score = reach * 2.35 + priority + (publicArrival ? horizontalDistance(landing, publicArrival.point) * .22 : 0);
          const flush = jambs.every((q) => plates.some((polygon) => inside(q, polygon, -.08)));
          if (!best || score < best.score) best = { ...entry, portal, terrace: level, solidBay, landing, reach, score, flush };
          break;
        }
      }
      if (best) result.push(best);
    }
  }
  return result;
}

function podiumProgram(parent, p, ctx, plan, doors, terraceDoors) {
  const program = group(parent, 'Elevated public terrace');
  const ribbons = group(program, 'Shared podium and open courtyard');
  const posts = group(ribbons, 'Podium bearings outside the public passage');
  const paths = ctx.routes.flatMap((route) => [route, route.branch, route.secondLobby].filter(Boolean));
  const thickness = ctx.detail ? ctx.detail.depth / 100 : .52;
  const supported = ctx.supportFeet ??= [];
  for (const [index, podium] of plan.podium.entries()) {
    const { outer, inner, level } = podium;
    const host = group(ribbons, `Public podium level ${level}`);
    const lowerOuter = terraceUnderside(outer, ctx), lowerInner = terraceUnderside(inner, ctx);
    const cut = podium.cut;
    ringPlate(host, outer, inner, lowerOuter, lowerInner, 'path',
      cut.length ? 'Podium ring with protected courtyard opening' : 'Continuous occupied podium ring', cut);
    if (cut.length) {
      for (const j of [cut[0], (cut.at(-1) + 1) % outer.length]) {
        guardBand(host, [outer[j], inner[j]], p, false);
      }
    }
    const from = outer.map((q, i) => q.clone().lerp(inner[i], .44));
    if (level === 1) {
      for (let i = 1; i < from.length; i += 4) {
        if (cut.includes(i) || cut.includes((i + from.length - 1) % from.length)) continue;
        const q = from[i];
        const base = ctx.groundAt(q.x, q.z);
        const foot = q.clone().setY(base);
        const head = q.clone().setY(q.y - thickness * .57);
        const gauge = ctx.detail ? ctx.detail.column / 100 : .55;
        if (q.y - base < 1.3 || !supportClears(foot, head, gauge * .92, ctx)) continue;
        shellBearing(posts, foot, head, tangent(from, i), gauge, ctx.shell, 'Flared podium bearing on surveyed grade');
        supported.push(foot);
      }
    } else {
      const below = plan.podium[index - 1];
      for (let i = 2; i < from.length; i += 7) {
        if (cut.includes(i) || cut.includes(i - 1) || below.cut?.includes(i) || below.cut?.includes(i - 1)) continue;
        const head = from[i].clone().setY(from[i].y - thickness * .58);
        const foot = below.outer[i].clone().lerp(below.inner[i], .56);
        const gauge = ctx.detail ? ctx.detail.column / 127 : .57;
        if (supportClears(foot, head, gauge * .92, ctx)) shellBearing(posts, foot, head, tangent(from, i), gauge,
          ctx.shell, 'Folded transfer between balcony shells');
      }
    }
    for (const ring of [outer, inner]) {
      const bodyShapes = plan.pair.map(({ rings }) => hull(rings[Math.min(level, rings.length - 1)]));
      const joined = ring === outer ? doors.filter((door) => door.deck === podium && door.railJoins) : [];
      const stations = terraceRailStations(ring, cut, joined);
      const safe = stations.map(({ point: q, join, available }) => available && (join || (
        !bodyShapes.some((shape) => inside(q, shape, -.22))
        && !terraceDoors.some((door) => door.terrace === level && horizontalDistance(q, door.landing) < door.width * .66
          && horizontalDistance(q, door.point) < door.reach + .38)
        && !doors.some((door) => !joined.includes(door) && Math.abs(door.point.y - q.y) < .27 && horizontalDistance(door.point, q) < door.width * .58 + .25)
        && !paths.some(({ points, width, entry }) => !joined.includes(entry)
          && points.some((at) => Math.abs(at.y - q.y) < .20 && horizontalDistance(at, q) < width * .50 + .22)))));
      segmentedGuards(host, stations.map(({ point }) => point), safe, p, true);
    }
  }

  const upper = plan.podium.at(-1);
  const entryWalk = upper.outer.map((q, i) => q.clone().lerp(upper.inner[i], .70).setY(q.y + .025));
  const footprints = plan.pair.map(({ rings }) => hull(rings[Math.min(upper.level, rings.length - 1)]));
  const safeWalk = (q, i) => !upper.cut?.includes(i) && !upper.cut?.includes((i + entryWalk.length - 1) % entryWalk.length)
    && !footprints.some((polygon) => inside(q, polygon, -1.0));
  const first = entryWalk.findIndex((q, i) => !safeWalk(q, i));
  const stretches = [[]];
  for (let j = 1; j <= entryWalk.length; j += 1) {
    const i = (first + j) % entryWalk.length;
    if (safeWalk(entryWalk[i], i)) stretches.at(-1).push(entryWalk[i]);
    else if (stretches.at(-1).length) stretches.push([]);
  }
  for (const points of stretches.sort((a, b) => b.length - a.length).slice(0, 2)) {
    if (points.length > 2) ctx.walks.push({ points, width: .85, count: 2, speed: .92 });
  }
  const high = doors.find(({ program }) => program === 'Commercial podium') ?? plan.targets.commercial.candidates[0];
  const low = doors.find(({ program }) => program === 'Residential lobby') ?? plan.targets.residential.candidates[0];
  const weather = group(program, 'Sheltered market and workshop bays');
  const start = upper.outer.reduce((nearest, q, i) => horizontalDistance(q, high.point) <
    horizontalDistance(upper.outer[nearest], high.point) ? i : nearest, 0);
  function station(i) {
    const j = (i + upper.outer.length) % upper.outer.length;
    return upper.outer[j].clone().lerp(upper.inner[j], .36);
  }
  const used = [];
  const marketWalks = [];
  const total = upper.outer.length;
  for (let i = 0; i < total / 2 && used.length < p.rooms; i += 1) {
    const j = (start + 4 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 2 + total) % total;
    if (upper.cut?.includes(j % upper.outer.length)) continue;
    const q = station(j);
    if (used.some((p) => horizontalDistance(q, p) < 2.0)
      || footprints.some((polygon) => inside(q, polygon, -.9))) continue;
    if (paths.some((route) => route.points.some((arrival) => Math.abs(arrival.y - q.y) < .20
      && horizontalDistance(arrival, q) < route.width * .52 + 1.25))) continue;
    const next = station(j + 1);
    const axis = next.clone().sub(q).setY(0).normalize();
    const inward = point(axis.z, 0, -axis.x);
    const use = p.scenario === 'closed' ? 'Secured bay' : p.scenario === 'workshop' ? 'Workshop' : 'Market stall';
    used.push(q);
    if (p.scenario === 'market') {
      renderMarketStall(weather, q, axis, inward, ctx.shell,
        clamp(horizontalDistance(upper.outer[j], upper.inner[j]) / 4.7, .56, .90));
      const approach = stretches.find((segment) => segment.includes(entryWalk[j]));
      if (approach) {
        const i = approach.indexOf(entryWalk[j]);
        const path = i > 2 ? approach.slice(Math.max(0, i - 6), i + 1) : approach.slice(i, i + 7).reverse();
        if (path.length > 2) marketWalks.push({ points: path, width: .68, speed: .88, count: 3,
          hold: { kind: 'market', seconds: 15, facing: q } });
      }
      continue;
    }
    const room = group(weather, `${use} ${i + 1}`);
    const span = Math.max(.8, horizontalDistance(q, next) * 1.35);
    const part = box(room, q.clone().setY(q.y + (p.scenario === 'closed' ? 1.17 : .43)),
      span, p.scenario === 'closed' ? 2.34 : .86, .45, p.scenario === 'closed' ? 'shade' : 'patina', use);
    part.rotation.y = Math.atan2(inward.x, inward.z);
  }
  if (marketWalks.length) ctx.walks.push(marketWalks[0]);
  parent.userData.adaptableBays = used.length;
  return { from: station(start + 2).setY(high.point.y + 1.64), to: low.point.clone().lerp(high.point, .74).setY(high.point.y + 1.35) };
}

function renderTower(parent, p, ctx, plan, doors, solarPanels) {
  const root = group(parent, 'Twin towers');
  const secondary = ctx.routes.find(({ tier }) => tier === 'low')?.secondLobby?.entry;
  const access = secondary && !doors.includes(secondary) ? [...doors, secondary] : doors;
  const terraceDoors = fitTerraceDoors(plan, access, p, ctx);
  const all = [...access, ...terraceDoors, ...plan.bridges.flatMap(({ gallery }) => [gallery.start, gallery.end])];
  const lobbies = access.filter((entry) => entry.lift);
  for (const residentialLift of lobbies) {
    const groundRing = plan.pair.find(({ key }) => key === residentialLift.owner).rings[0];
    const groundDoor = makeLanding(groundRing, residentialLift.index, residentialLift.lift.base, 3.2, residentialLift.owner);
    all.push(groundDoor);
    const shaft = group(root, 'Accessible residential lift to grade');
    const ceiling = residentialLift.point.y;
    const sill = groundDoor.point.y;
    const core = groundDoor.point.clone().addScaledVector(groundDoor.normal, -2.12);
    const carriage = box(shaft, core.clone().setY((ceiling + sill) / 2),
      2.19, ceiling - sill + .42, 2.13, 'glass', 'Residential lift shaft');
    carriage.rotation.y = Math.atan2(groundDoor.normal.x, groundDoor.normal.z);
    for (const gate of [groundDoor, residentialLift]) {
      const vestibule = gate.point.clone().addScaledVector(gate.normal, -.62);
      deck(shaft, [vestibule, core.clone().setY(gate.point.y)], () => 2.15, .17, 'path', 'Step-free lift landing');
    }
  }
  for (const body of plan.pair) {
    for (const door of all.filter(({ owner, portal }) => owner === body.key && !portal)) {
      const floor = body.rings.findIndex((ring) => Math.abs(door.point.y - ring[0].y) < .14);
      if (floor >= 0) {
        door.portal = fitPortal(body, door, floor, door.width);
        door.solidBay = wallIsOpaque(body, p, floor, door.index);
      }
    }
    const host = group(root, body.title);
    baseToGrade(host, body.rings[0], ctx);
    floors(host, body, p, ctx.detail);
    facadeBatch(host, body, all, solarPanels, p, ctx);
    const roofDoor = all.find((door) => door.owner === body.key && door.portal && !door.portal.next);
    renderRoof(host, body, p, ctx, roofDoor);
  }
  const thresholds = group(parent, 'Flush tower landings from public terraces');
  for (const entry of terraceDoors) {
    if (entry.flush) continue;
    const { point: start, landing, normal, width } = entry;
    const sill = start.clone().addScaledVector(normal, -.32).setY(start.y - .003);
    const end = landing.clone().addScaledVector(normal, .12).setY(start.y - .003);
    deck(thresholds, [sill, end], () => width, (ctx.detail?.depth ?? 28) / 100, 'path', 'Entrance landing at terrace datum');
    ctx.walks.push({ points: [end, landing.clone().lerp(start, .45), sill], width: .75, count: 2, speed: .84 });
  }
  plan.terraceDoors = terraceDoors;
  const spans = group(parent, 'Curved inter-tower connections');
  let index = 0;
  for (const { gallery, settings, type, floor } of plan.bridges) {
    const host = group(spans, type === 'roof' ? 'Roof transfer gallery' : `Sky gallery ${++index} · level ${floor}`);
    buildGallery(host, gallery, settings, ctx.shell, ctx.detail, p, ctx.envelopeAllowance);
    if (type === 'roof') {
      const body = plan.pair[1];
      const roof = center(body.rings.at(-1));
      const foot = roof.clone().setY(gallery.end.point.y);
      const lift = group(host, 'Higher roof access');
      beam(lift, foot, roof, 2.4, 'glass', 'Plumb lift enclosure', 4);
      if (horizontalDistance(gallery.end.point, foot) > .10) deck(lift, [gallery.end.point, foot], () => 2.4, .28, 'path', 'Lift lobby connection');
    }
  }
  renderCourtyard(parent, plan.basin, ctx);
  return podiumProgram(parent, p, ctx, plan, access, terraceDoors);
}

function arenaPlan(p, ctx) {
  const g = ctx.grade;
  const br = .80;
  const ring = (fraction, height, lift = 0) => {
    const section = arenaSection(p, fraction, height, lift);
    return transform(section.map((q) => fraction >= .83
      ? climateProfile(q, ctx.environment, p.depth * .071 * (fraction - .79) * 3.5) : q), ctx.pose);
  };
  const radius = Math.min(p.width, p.depth) * .5;
  const pitch = p.rowPitch / 100;
  const aisle = 1.8;
  const requested = p.rows;
  const available = Math.max(2, Math.floor((radius * (.76 - .39) - aisle) / pitch));
  const rows = Math.min(requested, available, Math.max(2, Math.floor((p.height * .54 - 3.25) / .44)));
  const landingRing = ring(br, g + .35);
  const threshold = entries(landingRing, 'bowl', 7.4 + p.aperture * .048, ctx.ports.high);
  const targets = {
    high: threshold,
    moderate: entries(landingRing, 'bowl', 5.5, ctx.ports.moderate),
    low: entries(landingRing, 'bowl', 5.0, ctx.ports.low),
  };
  const lower = ring(br * .99, g + .06);
  const passage = ring(.91, g).reduce((best, q) => {
    const span = (p) => horizontalDistance(p, ctx.ports.low) + horizontalDistance(p, ctx.outlets.low);
    return span(q) < span(best) ? q : best;
  });
  const arrivals = {
    balcony: (tier) => entries(ring(br, g + 4.2), 'arena-balcony', 6, ctx.ports[tier]),
    ground: (tier) => entries(landingRing, 'ground', 5.4, ctx.ports[tier]),
  };
  return { ring, rows, requested, pitch, radius, targets, arrivals,
    obstacles: [{ key: 'bowl', from: g - 2, to: g + p.height * .67, polygon: hull(lower) }],
    footprints: [{ cell: 0, ring: lower, upper: false }, { cell: 0, ring: ring(1.01, g + p.height), upper: true }],
    court: passage, br,
  };
}

function perforatedBay(parent, lower, upper, normal, porosity) {
  const boundary = [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]];
  const around = [225, 270, 315, 0, 45, 90, 135, 180].map((a) => a * Math.PI / 180);
  const r = mix(.17, .40, porosity / 100);
  const surface = (u, v) => lower[0].clone().lerp(lower[1], u).lerp(upper[0].clone().lerp(upper[1], u), v)
    .addScaledVector(normal, .14);
  const outer = boundary.map(([u, v]) => surface(u, v));
  const opening = around.map((a) => surface(.5 + r * Math.cos(a), .5 + r * Math.sin(a)));
  const underside = (ring) => ring.map((q) => q.clone().addScaledVector(normal, -.075));
  ringPlate(parent, outer, opening, underside(outer), underside(opening), 'edge', 'Perforated entry screen');
}

function renderArena(parent, p, ctx, plan, doors, solarPanels) {
  const host = group(parent, 'Arena bowl');
  const seat = group(host, 'Seating bands and aisles');
  const pitch = group(host, 'Event floor');
  const ground = ctx.grade;
  const ring = plan.ring;
  const field = ring(.36, ground - .18);
  solid(pitch, [atHeight(field, ground - .27), field], 'green', 'Field surface');
  const edge = ring(.395, ground - .11);
  skin(pitch, [edge, field], 'path', 'Event perimeter apron', { wrap: true });
  let places = 0;
  for (let r = 0; r < plan.rows; r += 1) {
    const i = .408 + r * plan.pitch / plan.radius;
    const y = ground + .16 + r * .40;
    const inside = ring(i, y), outside = ring(i + plan.pitch / plan.radius, y + .28);
    for (let j = 0; j < inside.length; j += 1) {
      if (j % Math.round(inside.length / 8) === 0) continue;
      places += horizontalDistance(inside[j], inside[(j + 1) % inside.length]);
    }
    skin(seat, [inside, outside], r % 2 ? 'edge' : 'clay', `Seat tread ${r + 1}`, {
      wrap: true, omit: (_, j) => j % Math.round(inside.length / 8) === 0,
    });
    skin(seat, [atHeight(outside, y + .40), outside], 'shade', 'Riser', { wrap: true, omit: (_, j) => j % Math.round(inside.length / 8) === 0 });
  }
  const envelope = group(parent, 'Canopy and concourse');
  const concourse = group(host, 'Public edge and controlled concourse');
  const shell = group(envelope, 'Folded roof');
  const saddle = p.height * mix(.46, .67, p.gesture / 100) * (.84 + ctx.shell.rise * .16);
  const high = doors.find((port) => port.tier === 'high') ?? plan.targets.high.candidates[0];
  const low = doors.find((port) => port.tier === 'low') ?? plan.targets.low.candidates[0];
  const inner = Math.min(.82, Math.max(.69, .408 + plan.rows * plan.pitch / plan.radius + .04));
  const edgeHeight = ground + p.height * .29;
  const roof = [ring(1.005, edgeHeight, saddle), ring(.963, edgeHeight + .44, saddle * .97),
    ring(.887, edgeHeight + .75, saddle * .81), ring(inner, ground + .75 + plan.rows * .40, saddle * .43)];
  const faceRise = p.height * .037 + p.meeting * .016;
  for (const [row, band] of roof.entries()) {
    for (const q of band) {
      q.y += Math.exp(-(horizontalDistance(q, high.point) ** 2) / (p.width ** 2 * .052)) * faceRise * (1 - row * .11);
    }
  }
  const underside = roof.map((row, i) => row.map((q) => q.clone().setY(q.y - ctx.shell.gauge
    - .14 - shellArch(ctx.shell, i / 1.5 - 1) * .43 * ctx.shell.rise)));
  closedShell(shell, roof[0].map((_, i) => roof.map((band) => band[i])),
    roof[0].map((_, i) => underside.map((band) => band[i])), 'edge', 'Closed arena saddle shell', true);

  const publicRoute = ctx.routes.find(({ tier }) => tier === 'low');
  const path = publicRoute?.points ?? [];
  const carving = doors.filter(({ tier }) => tier !== 'low').map((entry) => ({ q: entry.point, width: entry.width, lift: 3.15 + p.recess * .021 }));
  if (path.length) {
    const center = path.reduce((nearest, q) =>
      horizontalDistance(q, plan.court) < horizontalDistance(nearest, plan.court) ? q : nearest);
    if (horizontalDistance(center, plan.court) < 9) carving.push({ q: center, width: publicRoute.width * 2.6 + 4, lift: 3.3 + p.recess * .02 });
  }
  const spring = ring(.915, ground + .24);
  const threshold = spring.map((q) => {
    const relief = Math.max(0, ...carving.map(({ q: gate, width, lift }) => {
      const range = width * .98 + 2.3;
      const distance = horizontalDistance(q, gate);
      return Math.max(0, 1 - (distance / range) ** 2) ** 1.5 * Math.max(lift, gate.y - q.y + 2.75);
    }));
    return q.clone().setY(q.y + relief);
  });
  const shoulders = ring(.944, ground + p.height * .16, saddle * .34);
  const base = group(envelope, 'Scalloped entrance skirt');
  for (let i = 0; i < spring.length; i += 1) {
    const j = (i + 1) % spring.length;
    const reveal = [underside[0][i], underside[0][j]];
    const bottom = [threshold[i], threshold[j]].map((q, k) => q.clone().setY(Math.min(q.y, reveal[k].y - 1.04)));
    const crown = [shoulders[i], shoulders[j]].map((q, k) => q.clone().setY(
      Math.min(reveal[k].y - .27, Math.max(q.y, bottom[k].y + .72))));
    const porous = (i % 6 < 3 + Math.floor(p.aperture / 38));
    skin(base, [bottom, crown, reveal], porous ? 'glass' : 'clay', porous ? 'Recessed arena glazing' : 'Compression skirt panel');
    const edge = spring[i].clone();
    if (threshold[i].y < edge.y + .7) {
      edge.y = ctx.groundAt(edge.x, edge.z);
      shellBearing(base, edge, threshold[i].clone().lerp(crown[0], .39), tangent(spring, i),
        ctx.detail?.column / 123 || .45, ctx.shell, 'Bearing at arch spring');
    }
    if (!porous) continue;
    const normal = point(spring[j].z - spring[i].z, 0, spring[i].x - spring[j].x).normalize();
    solarPanels.push({ corners: [bottom[0], crown[0], crown[1], bottom[1]], normal,
      width: horizontalDistance(bottom[0], bottom[1]), phase: i });
    if (carving.some(({ q, width }) => horizontalDistance(q, bottom[0]) < width * 1.8) && i % 2 === 0) {
      perforatedBay(base, bottom, crown, normal, p.aperture);
    } else if (i % (p.fabrication > 61 ? 1 : 2) === 0) {
      beam(base, bottom[0], crown[1], .086, 'shade', 'Diagonal porch screen', 4);
    }
  }
  const landings = group(concourse, 'Public ground beneath the carved arches');
  for (const entry of doors.filter(({ tier }) => tier !== 'high')) {
    const q = entry.point;
    const outside = q.clone().addScaledVector(entry.normal, .12);
    const inside = q.clone().addScaledVector(entry.normal, -2.0);
    deck(landings, [outside, q, inside], (t) => mix(entry.width, entry.width * 1.16, Math.sin(t * Math.PI)), .23,
      'path', 'Continuous paving through arena entrance');
  }
  const door = high.point.clone().addScaledVector(high.normal, -mix(.7, 4.0, p.recess / 100));
  const curb = door.clone().addScaledVector(high.tangent, -Math.min(high.width * .20, mix(.65, 1.6, p.meeting / 100)));
  deck(concourse, [high.point, curb], (t) => mix(high.width, Math.min(high.width, 5.2), t), .22, 'path', 'Recessed ticket approach');
  const meeting = group(concourse, 'Sheltered meeting place');
  const seatRadius = mix(2.7, 6.2, p.meeting / 100);
  const meetingCenter = high.point.clone().addScaledVector(high.tangent, seatRadius + p.passage * .55)
    .addScaledVector(high.normal, .55);
  const meetingRing = ringProfile({ width: seatRadius * 1.53, depth: seatRadius * 1.08, y: ground + .38,
    dx: meetingCenter.x, dz: meetingCenter.z, p, scale: .99 });
  solid(meeting, [atHeight(meetingRing, ground + .10), meetingRing], 'path', 'Waiting terrace');
  for (let i = -1; i <= 1; i += 1) {
    const a = meetingCenter.clone().addScaledVector(high.tangent, i * seatRadius * .39).setY(ground + .73);
    const b = a.clone().addScaledVector(high.normal, -.89);
    beam(meeting, a, b, .44, 'shade', 'Waiting bench', 4);
  }
  const waiting = [-.63, -.29, .19, .51].map((u) => meetingCenter.clone().addScaledVector(high.tangent, seatRadius * u)
    .addScaledVector(high.normal, seatRadius * .30).setY(ground + .39));
  ctx.walks.push({ points: waiting, width: .64, speed: .83, count: p.scenario === 'event' ? 4 : 2,
    hold: { kind: 'waiting terrace', seconds: 17, facing: high.point } });
  const gate = group(concourse, 'Recessed ticket doors');
  for (let i = -1; i <= 1; i += 1) {
    const latch = curb.clone().addScaledVector(high.tangent, i * 1.35).setY(ground + .42);
    const checkpoint = box(gate, latch.clone().setY(ground + 1.55), .98, 2.20, .18, 'glass', 'Ticket portal');
    checkpoint.rotation.y = Math.atan2(high.normal.x, high.normal.z);
    if (p.scenario === 'event') {
      for (let row = 1; row <= 3; row += 1) {
        const post = latch.clone().addScaledVector(high.normal, row * .95);
        beam(gate, post, post.clone().setY(post.y + .85), .12, 'patina', 'Event queue post');
      }
    }
  }
  const marker = group(concourse, 'Daylight and underpass threshold');
  for (const sign of [-1, 1]) {
    const q = low.point.clone().addScaledVector(low.tangent, sign * p.passage * .51).addScaledVector(low.normal, .85);
    beam(marker, q, q.clone().setY(q.y + 2.4), .23, 'edge', 'Public wayfinding fin');
  }
  parent.userData.arenaFit = { rows: plan.rows, requested: p.rows, pitch: plan.pitch, seats: Math.floor(places / .53),
    ticketSetback: horizontalDistance(high.point, curb), meetingWidth: seatRadius * 1.53 * .99 };
  return { from: high.point.clone().addScaledVector(high.normal, p.passage + 3.6).setY(ground + 1.63),
    to: meetingCenter.clone().lerp(door, .55).setY(ground + 1.55) };
}

function venuePlan(p, ctx) {
  const pitch = p.civicPitch / 10;
  const floorCount = Math.max(3, Math.floor(p.height / pitch));
  const lower = clamp(Math.round(floorCount * (1 - p.asymmetry / 136)), 2, floorCount - 1);
  const ground = ctx.grade + .43;
  const pair = [floorCount, lower].map((count, index) => {
    const side = index ? 1 : -1;
    const joint = Math.max(2, Math.round(count * .47));
    const other = ctx.cells[index ? 0 : 1];
    const cell = ctx.cells[index];
    const toward = point(other.center[0] - cell.center[0], 0, other.center[1] - cell.center[1]).normalize();
    const rings = Array.from({ length: count + 1 }, (_, floor) => {
      const t = floor / count;
      const band = index ? t : floor <= joint ? floor / joint : (floor - joint) / (count - joint);
      const ring = venueSection(p, index, t, band, ground + floor * pitch)
        .map((q) => climateProfile(q, ctx.environment, p.depth * (.044 + t * .072)));
      const inset = index ? .94 : 1 - Math.max(0, t - .28) * .27;
      return transform(ring.map((q) => point(q.x * inset, q.y, q.z * inset)), ctx.pose, index)
        .map((q) => q.addScaledVector(toward, p.width * (.065 + p.gap * .00043)));
    });
    return { key: index ? 'casino' : 'culture', title: index ? 'Low casino bowl' : 'Stacked cultural rings',
      rings, pitch, side, belts: index ? [1] : [joint - 1, count - 1],
      atrium: index ? 0 : clamp(.39 + p.aperture * .0017, .40, .57) };
  });
  const roofLevel = lower;
  const level = Math.min(2, roofLevel - 1);
  const galleryStyle = { mode: 'shell', perimeter: mix(47, 96, p.gesture / 100), sweep: p.gesture * .57, width: 3.2 + p.overlook * .043,
    crown: 2.2, pressure: 27, tension: 61, sag: 20 };
  function crossing(level, exterior) {
    const settings = exterior
      ? { ...galleryStyle, width: galleryStyle.width * .88, sweep: galleryStyle.sweep - 12 } : galleryStyle;
    const gallery = fitGallery(pair[0].rings[level], pair[1].rings[level], settings);
    if (!gallery) return;
    gallery.start.owner = 'culture';
    gallery.end.owner = 'casino';
    for (const [i, port] of [gallery.start, gallery.end].entries()) {
      port.gallery = true;
      port.exterior = exterior;
      port.width = galleryOpeningWidth(gallery);
      port.portal = fitPortal(pair[i], port, level, port.width);
    }
    return gallery;
  }
  const gallery = crossing(level, false);
  const roofLink = crossing(roofLevel, true);
  const street = center(pair[0].rings[0]).lerp(center(pair[1].rings[0]), .50).setY(ground);
  const targets = {
    high: entries(pair[0].rings[1], 'culture', 6.2, ctx.ports.high),
    moderate: entries(pair[1].rings[1], 'casino', 4.3, ctx.ports.moderate),
    low: entries(pair[0].rings[0], 'culture', 5.2, ctx.ports.low),
  };
  const arrivals = {
    balcony: (tier) => {
      const body = pair[tier === 'moderate' ? 1 : 0];
      return entries(body.rings[1], body.key, 5.4, ctx.ports[tier]);
    },
    ground: (tier) => entries(pair[tier === 'moderate' ? 1 : 0].rings[0], 'ground', 5.4, ctx.ports[tier]),
  };
  return { pair, gallery, galleryStyle, roofLink, roofLevel, street, level, arrivals,
    publicAccess: (door) => venueAccess(door ?? gallery?.start ?? targets.high.candidates[0], street, ctx, p),
    obstacles: pair.map((body) => volumeObstacle(body, 0, Math.min(3, body.rings.length - 1))), targets,
    court: street, footprints: pair.flatMap((body, i) => body.rings.map((ring, j) => ({ ring, cell: i, upper: j > 0 }))),
  };
}

function venueAccess(goal, street, ctx, p) {
  const scale = mix(2.7, 5.1, p.overlook / 100);
  const landing = goal.point.clone().addScaledVector(goal.normal, scale * .63);
  const inclination = Math.max(-.58, Math.min(.58, street.clone().sub(landing).setY(0).normalize().dot(goal.tangent)));
  const outward = goal.normal.clone().addScaledVector(goal.tangent, inclination).normalize();
  const probe = landing.clone().addScaledVector(outward, scale * .52 + 7.5);
  const estimatedRise = Math.max(.9, landing.y - ctx.groundAt(probe.x, probe.z) - .22);
  const lower = landing.clone().addScaledVector(outward, scale * .52 + (estimatedRise / .175 + 1) * .275 + 2.0);
  lower.y = ctx.groundAt(lower.x, lower.z) + .22;
  const rise = Math.max(.9, landing.y - lower.y);
  const number = Math.ceil(rise / .175);
  const run = number * .275;
  const approach = landing.clone().sub(lower).setY(0);
  const length = approach.length();
  approach.normalize();
  const stairEnd = landing.clone().addScaledVector(approach, -scale * .47);
  const stairStart = stairEnd.clone().addScaledVector(approach, -run).setY(lower.y);
  const side = point(approach.z, 0, -approach.x);
  const lift = stairEnd.clone().addScaledVector(side, scale * .72).setY(lower.y);
  const publicThreshold = (length >= run + 1.1 ? stairStart : lower).clone().setY(lower.y);
  return { goal, scale, landing, lower, rise, number, run, approach, length, stairEnd, stairStart, side, lift,
    entry: { point: publicThreshold, normal: approach.clone().negate(), width: 2.8, tangent: side, label: 'Public stair and lift' } };
}

function renderVenue(parent, p, ctx, plan, doors, solarPanels) {
  const { gallery, roofLink } = plan;
  const allDoors = [...doors, ...[gallery, roofLink].filter(Boolean).flatMap(({ start, end }) => [start, end])];
  for (const body of plan.pair) {
    const host = group(parent, body.title);
    baseToGrade(host, body.rings[0], ctx);
    floors(host, body, p, ctx.detail);
    facadeBatch(host, body, allDoors, solarPanels, p, ctx);
    const cap = group(host, 'Roof landscape');
    const roof = body.rings.at(-1);
    const deckRing = inward(roof, body.atrium ? body.atrium + .14 : .71);
    const ridge = roof.map((q, i) => q.clone().setY(q.y + .42 + p.flare / 100 * ctx.shell.rise * .74
      * (1 + Math.sin(i / roof.length * tau - .55))));
    const hatch = roofLink?.end.owner === body.key ? roofLink.end.portal : null;
    const cut = hatch ? roof.map((_, j) => portalSpan(hatch, j)) : [];
    const start = cut.findIndex((span, j) => !span && cut[(j + cut.length - 1) % cut.length]);
    const rim = (j) => [roof[j], ridge[j], deckRing[j].clone().setY(roof[j].y + .04)];
    const shell = Array.from({ length: roof.length }, (_, i) => (i + Math.max(start, 0)) % roof.length);
    const kept = start < 0 ? shell : shell.slice(0, shell.findIndex((j) => cut[j]) + 1);
    const sections = kept.map(rim);
    if (sections.length >= 2) closedShell(cap, sections, sections.map((row) => row.map((q) => q.clone().setY(q.y - ctx.shell.gauge))),
      'edge', 'Civic roof shell with clear gallery landing', start < 0);
    if (body.atrium) {
      const inner = body.rings.slice(1).map((ring) => inward(ring, body.atrium));
      skin(cap, inner, 'glass', 'Cultural atrium lining', { wrap: true });
    }
  }
  const { goal, scale, landing, lower, rise, number, run, approach, length, stairEnd, stairStart, side, lift, entry } =
    plan.publicAccess(doors.find((door) => door.tier === 'high'));
  const rail = group(parent, 'Encounter · public exhibition landing');
  const direction = goal.tangent;
  const publicRing = ringProfile({ width: scale * 1.9, depth: scale * 1.5, y: goal.point.y,
    p, dx: landing.x, dz: landing.z, angle: Math.atan2(direction.z, direction.x), scale: .96 });
  solid(rail, [atHeight(publicRing, goal.point.y - .34), publicRing], 'path', 'Public exhibition deck');
  if (gallery) {
    const covered = group(parent, 'Covered encounter gallery');
    buildGallery(covered, gallery, plan.galleryStyle, ctx.shell, ctx.detail);
    const supports = group(covered, 'Gallery bearings clear of public routes');
    const routes = ctx.routes.flatMap((route) => [route, route.branch].filter(Boolean));
    const candidates = [.29, .71];
    for (const position of candidates) {
      const index = Math.round(position * (gallery.points.length - 1));
      const q = gallery.points[index];
      const edge = lateral(gallery.points, index);
      for (const sign of [-1, 1]) {
        const base = q.clone().addScaledVector(edge, sign * (gallery.width * .64 + 1.2));
        base.y = ctx.groundAt(base.x, base.z);
        const bearing = q.clone().addScaledVector(edge, sign * gallery.width * .39);
        bearing.y -= Math.max(.42, gallery.span / 25) * .71;
        if (bearing.y - base.y < 1.75 || routes.some((route) => route.points.some((p) =>
          horizontalDistance(p, base) < route.width / 2 + 1.0))) continue;
        shellBearing(supports, base, bearing, tangent(gallery.points, index), .70, ctx.shell, 'Grounded gallery springing');
      }
    }
  }

  if (roofLink) {
    const promenade = group(parent, 'Public roof-to-roof envelope walk');
    const center = [
      roofLink.start.point.clone().addScaledVector(roofLink.start.normal, -1.28),
      ...roofLink.points,
      roofLink.end.point.clone().addScaledVector(roofLink.end.normal, -1.68),
    ];
    const width = (t) => roofLink.width * (1.18 - Math.sin(t * Math.PI) * .20);
    deck(promenade, center, width, .48, 'path', 'Continuous rooftop ribbon deck');
    ctx.walks.push({ points: roofLink.points.slice(1, -1), width: roofLink.width * .57, count: 2 });
    for (const sign of [-1, 1]) {
      const rows = center.map((q, i) => {
        const side = lateral(center, i).multiplyScalar(sign);
        const edge = q.clone().addScaledVector(side, width(i / (center.length - 1)) / 2);
        return [edge.clone().setY(edge.y - .43), edge.clone().addScaledVector(side, .20).setY(edge.y + .30),
          edge.clone().addScaledVector(side, .07).setY(edge.y + 1.04)];
      });
      skin(promenade, rows, 'edge', 'Envelope extension and roof walk guard');
    }
  }
  const access = group(rail, 'Public stair and step-free lift');
  if (length >= run + 1.1) {
    for (let i = 0; i < number; i += 1) {
      const q = stairStart.clone().lerp(stairEnd, (i + .5) / number);
      const top = lower.y + rise * (i + 1) / number;
      const tread = box(access, q.setY(top - .115), 2.15, .23, .286, 'edge', 'Public stair tread');
      tread.rotation.y = Math.atan2(approach.x, approach.z);
    }
  } else {
    const setback = Math.min(3.0, run * .45);
    const turn = stairEnd.clone().addScaledVector(approach, -setback).setY(lower.y + rise * .47);
    for (const [a, b, steps] of [[lower, turn, Math.ceil(number / 2)], [turn, stairEnd, Math.floor(number / 2)]]) {
      const tangent = b.clone().sub(a).setY(0);
      if (tangent.length() < .05) continue;
      const width = tangent.length() / steps;
      for (let i = 0; i < steps; i += 1) {
        const q = a.clone().lerp(b, (i + .5) / steps).setY(mix(a.y, b.y, (i + 1) / steps) - .115);
        const tread = box(access, q, 1.90, .23, width + .01, 'edge', 'Public stair tread');
        tread.rotation.y = Math.atan2(tangent.x, tangent.z);
      }
    }
    box(access, turn.clone().setY(turn.y - .12), 1.95, .24, 1.45, 'path', 'Stair landing');
  }
  beam(access, lift, lift.clone().setY(landing.y + 2.45), 2.1, 'glass', 'Public lift shaft', 4);
  const lifted = lift.clone().setY(landing.y);
  if (horizontalDistance(lifted, landing) > .1) deck(access, [lifted, landing], () => 2.08, .36, 'path', 'Step-free upper landing');
  const publicThreshold = entry.point;
  if (horizontalDistance(publicThreshold, lift) > .1) deck(access, [publicThreshold, lift], () => 1.95, .29, 'path', 'Step-free lower landing');

  if (p.scenario !== 'quiet') {
    const art = group(rail, p.scenario === 'festival' ? 'Festival installation' : 'Changing exhibition');
    for (let i = 0; i < (p.scenario === 'festival' ? 7 : 4); i += 1) {
      const q = landing.clone().addScaledVector(side, (i - 1.5) * scale * .17).addScaledVector(approach, -.27);
      beam(art, q, q.clone().addScaledVector(side, Math.sin(i * 1.7) * .56).setY(q.y + 1.35 + .38 * i), .22, 'patina', 'Installation blade', 5);
    }
    const overlooks = [-.52, -.20, .28, .48].map((u) => landing.clone().addScaledVector(side, u * scale)
      .addScaledVector(approach, scale * .37));
    ctx.walks.push({ points: overlooks, width: .62, speed: .77, count: p.scenario === 'festival' ? 4 : 3,
      hold: { kind: 'exhibition', seconds: 18, facing: landing } });
  }
  const casino = doors.find(({ owner, tier }) => owner === 'casino' && tier === 'moderate') ?? gallery?.end;
  if (casino) {
    const q = casino.point.clone().addScaledVector(casino.normal, -mix(.45, 2.55, p.recess / 100));
    const body = group(parent, 'Separate controlled casino threshold');
    const screen = box(body, q.clone().setY(q.y + 1.36), casino.width * .73, 2.72, .16, 'patina', 'Recessed controlled door');
    screen.rotation.y = Math.atan2(casino.normal.x, casino.normal.z);
  }
  parent.userData.casinoFit = { pitch: plan.pair[0].pitch,
    levels: plan.pair.map((body) => body.rings.length - 1),
    rise, exhibitionWidth: scale * 1.9 * .96,
    spans: [
      ...(gallery ? [{ index: plan.level, width: gallery.width, openSpan: gallery.span, kind: 'Covered lower encounter gallery' }] : []),
      ...(roofLink ? [{ index: plan.roofLevel, width: roofLink.width, openSpan: roofLink.span, kind: 'Public roof walk' }] : []),
    ] };
  return { from: lower.clone().addScaledVector(approach, -1.9).setY(lower.y + 1.65),
    to: landing.clone().setY(landing.y + .95) };
}

function customPlan(p, ctx) {
  const levels = Math.max(2, Math.round(p.height / 3.8));
  const pitch = p.height / levels;
  const body = { key: 'custom', pitch, title: 'Custom construction', rings: Array.from({ length: levels + 1 }, (_, i) =>
    transform(ringProfile({ width: p.width, depth: p.depth, y: ctx.grade + i * pitch, t: i / levels, p,
      scale: 1 - i / levels * p.gesture * .0042 }), ctx.pose)) };
  return { body, obstacles: [volumeObstacle(body, 0, Math.min(3, levels))],
    targets: Object.fromEntries(Object.entries(ctx.ports).map(([key, port]) => [key, entries(body.rings[0], 'custom', 4, port)])),
    footprints: body.rings.map((ring, i) => ({ ring, cell: 0, upper: i > 0 })),
  };
}

export function prepareForm(type, params, ctx) {
  const plans = { arena: arenaPlan, casino: venuePlan, tower: towerPlan, custom: customPlan };
  return plans[type](params, ctx);
}

export function renderForm(parent, type, params, ctx, plan, doors, solarPanels) {
  if (type === 'arena') return renderArena(parent, params, ctx, plan, doors, solarPanels);
  if (type === 'casino') return renderVenue(parent, params, ctx, plan, doors, solarPanels);
  if (type === 'tower') return renderTower(parent, params, ctx, plan, doors, solarPanels);
  const body = plan.body;
  baseToGrade(parent, body.rings[0], ctx);
  floors(parent, body, params, ctx.detail);
  facadeBatch(parent, body, doors, solarPanels, params, ctx);
}
