import { beam, buffer, center, clamp, cubic, group, horizontalDistance, lateral, mesh, mix, point, smooth, solid } from './geometry.js';
import { portalBreaks, portalPoint } from './portals.js';
import { hull, inside, makeLanding, sweptCrossings } from './routes.js';
import { shellArch } from '../shell-study.js';
import { addCellField, beadPanel, beadSurface, faceWave, panelSpan, printApplies } from './envelope.js';

function arcPort(ring, i, width, owner) {
  return makeLanding(ring, i, ring[0].y, width, owner);
}

function widthAt(width, flair, t) {
  const ends = 1 - Math.sin(Math.PI * t) ** .8;
  return width * (1 + flair * .38 * ends + .08 * Math.sin(Math.PI * t) ** 2);
}

function atPort(port, sign, wrap) {
  return port.normal.clone().multiplyScalar(mix(.96, .52, wrap))
    .addScaledVector(port.tangent, sign * mix(.24, .76, wrap)).normalize();
}

export function fitGallery(a, b, settings) {
  const centerA = center(a);
  const centerB = center(b);
  const axis = centerB.clone().sub(centerA).setY(0).normalize();
  const side = point(axis.z, 0, -axis.x);
  const wrap = settings.perimeter / 100;
  const layout = settings.layout ?? 'free';
  const phase = settings.phase ?? 1;
  const bounds = [a, b].map((ring, i) => {
    const c = i ? centerB : centerA;
    const extent = Math.max(...ring.map((point) => Math.abs(point.clone().sub(c).dot(side))));
    const desired = layout === 'cross' ? phase * (i ? -1 : 1) * .87 : layout === 'staggered' ? phase * .70 : 0;
    return { c, extent, desired };
  });
  const station = (port, i) => port.point.clone().sub(bounds[i].c).dot(side);
  const laneFit = (port, i) => Math.abs(station(port, i) - bounds[i].extent * bounds[i].desired);
  const built = [];
  for (const [ring, toward] of [[a, axis], [b, axis.clone().negate()]]) {
    const candidates = ring.map((_, i) => arcPort(ring, i, settings.width, ring === a ? 'A' : 'B'))
      .filter(({ normal }) => normal.dot(toward) > .44);
    const i = ring === a ? 0 : 1;
    candidates.sort((u, v) => v.normal.dot(toward) - u.normal.dot(toward)
      + (layout === 'free' ? 0 : (laneFit(u, i) - laneFit(v, i)) * .18));
    built.push(layout === 'free' ? candidates.filter((_, index) => index % 2 === 0).slice(0, 10) : candidates.slice(0, 13));
  }
  const blocks = [{ key: 'A', polygon: hull(a), from: a[0].y - 1, to: a[0].y + 10 },
    { key: 'B', polygon: hull(b), from: b[0].y - 1, to: b[0].y + 10 }];
  let selected;
  for (const start of built[0]) {
    for (const end of built[1]) {
      const span = horizontalDistance(start.point, end.point);
      if (span < 2.5) continue;
      const available = Math.max(1.9, Math.min(centerA.distanceTo(start.point), centerB.distanceTo(end.point)) * 1.08);
      const width = Math.min(settings.width, available, span * .62);
      if (width < 1.85) continue;
      for (const sign of [1, -1]) {
        const dirA = atPort(start, sign, wrap);
        const dirB = atPort(end, sign, wrap);
        const reach = span * mix(.29, .59, wrap);
        const p1 = start.point.clone().addScaledVector(dirA, reach);
        const p2 = end.point.clone().addScaledVector(dirB, reach);
        const convex = settings.sweep / 100 * span * .23;
        const deck = cubic(start.point, p1.addScaledVector(side, convex), p2.addScaledVector(side, convex), end.point, 44);
        if (deck.slice(3, -3).some((q) => blocks.some(({ polygon }) => inside(q, polygon, .04)))) continue;
        const clearance = Math.ceil(deck.length * .13);
        if (sweptCrossings(deck.slice(clearance, -clearance), () => width * .92, blocks).length) continue;
        const middle = deck[22];
        const straightMiddle = start.point.clone().lerp(end.point, .5);
        const depth = horizontalDistance(middle, straightMiddle);
        if (layout !== 'free' && depth < Math.min(1.10, span * .10)) continue;
        const target = span * (.06 + wrap * .20 + Math.abs(settings.sweep) / 1500);
        const lane = [station(start, 0), station(end, 1)];
        const placement = layout === 'free' ? Math.abs(lane[0] - lane[1]) * .7
          : (laneFit(start, 0) + laneFit(end, 1)) * (layout === 'cross' ? 25 : 16);
        const score = Math.abs(depth - target) * 5 + span * .44 + placement
          + (sign !== (settings.sweep < 0 ? -1 : 1) ? 1.4 : 0);
        if (selected && selected.score <= score) continue;
        selected = { start, end, points: deck, width, span, depth, score, wrap, lane };
      }
    }
  }
  return selected;
}

export const galleryOpeningWidth = (gallery) => widthAt(gallery.width, gallery.wrap, 0);

function outline(roof, deckHeight, sill, eave, crown) {
  return [[0, deckHeight], [1, deckHeight], [1, sill], [1, eave],
    ...roof.slice(0, -1).reverse().map((u) => [u, eave + crown(u)]), [0, sill]];
}

function bridgeShell(parent, rows, finishes) {
  const count = rows[0].outer.length;
  const stride = count * 2;
  const positions = rows.flatMap(({ outer, inner }) => [...outer, ...inner].flatMap((q) => q.toArray()));
  const faces = finishes.map(() => []);
  const quad = (indices, a, b, c, d) => indices.push(a, b, c, b, d, c);
  const last = rows.length - 1;
  for (let r = 0; r < last; r += 1) {
    const offset = r * stride;
    for (let c = 0; c < count; c += 1) {
      const next = (c + 1) % count;
      const index = c === 0 ? 0 : c === 2 || c === count - 2 ? 2 : c === 1 || c === count - 1 ? 1 : 3;
      const a = offset + c, b = offset + next;
      quad(faces[index], a, b, a + stride, b + stride);
      quad(faces[index], b + count, a + count, b + count + stride, a + count + stride);
    }
  }
  // Connect the inside and outside at both ends. The ring of reveals closes the
  // solid skin while the opening in its middle is the path people walk through.
  for (let c = 0; c < count; c += 1) {
    const next = (c + 1) % count;
    const end = last * stride;
    quad(faces[1], next, c, next + count, c + count);
    quad(faces[1], end + c, end + next, end + c + count, end + next + count);
  }
  const geometry = buffer(positions, faces.flat());
  let start = 0;
  faces.forEach((batch, i) => {
    geometry.addGroup(start, batch.length, i);
    start += batch.length;
  });
  return mesh(parent, geometry, finishes, 'Closed gallery enclosure');
}

export function buildGallery(parent, gallery, settings, shell, detail, facade, allowance) {
  const points = gallery.points;
  const last = points.length - 1;
  const [a, b] = [gallery.start.portal, gallery.end.portal];
  const backwardA = lateral(points, 0).dot(gallery.start.tangent) < 0;
  const backwardB = lateral(points, last).dot(gallery.end.tangent) < 0;
  const roofPanels = shell.profile === 'fold' ? 8 : 12;
  // Both ends share subdivisions at every kink in the two cut façade edges.
  const breaks = [...portalBreaks(a, backwardA), ...portalBreaks(b, backwardB),
    ...Array.from({ length: roofPanels + 1 }, (_, i) => i / roofPanels)];
  const roof = breaks.sort((u, v) => u - v).filter((u, i) => i === 0 || u - breaks[i - 1] > 1e-6);
  roof[roof.length - 1] = 1;

  const structuralDepth = Math.max(detail?.depth / 100 || 0, gallery.span / 25, .42);
  const slab = clamp(structuralDepth * .66, .24, .68);
  function frame(portal, backward, inset, rectangular = false) {
    const shrink = .13 / galleryOpeningWidth(gallery);
    const at = (u, h) => portalPoint(portal, backward ? 1 - u : u, h, inset);
    const left = at(0, 0), right = at(1, 0);
    const sample = (u, h) => rectangular ? left.clone().lerp(right, u).setY(left.y + h) : at(u, h);
    return {
      outer: outline(roof, -slab, .55, portal.head, () => 0).map(([u, h]) => sample(u, h)),
      inner: outline(roof, 0, .55, portal.head - .16, () => 0).map(([u, h]) => sample(mix(shrink, 1 - shrink, u), h)),
    };
  }

  const start = frame(a, backwardA, 0);
  const end = frame(b, backwardB, 0);
  const recess = .52;
  const insideA = frame(a, backwardA, recess, !a.next);
  const insideB = frame(b, backwardB, recess, !b.next);
  const mode = settings.mode;
  const flexible = mode === 'fabric' || mode === 'bubble';
  const settle = Math.min(gallery.span * .24, galleryOpeningWidth(gallery) * .72 + .45);
  const rail = group(parent, 'Glazed bridge shell');
  const rows = [insideA, start];
  for (let i = 1; i < last; i += 1) {
    const q = points[i];
    const side = lateral(points, i);
    const t = i / last;
    const sin = Math.sin(Math.PI * t);
    const width = widthAt(gallery.width, gallery.wrap, t);
    const head = mix(a.head, b.head, t);
    const family = facade?.claddingField ?? 'grid';
    const skinLine = facade ? faceWave(facade, t, detailsHeight(points[i].y), family) : .50;
    const crown = mode === 'rigid' ? .34 : mode === 'shell' ? settings.crown * .23
      : settings.crown * (.14 + settings.pressure / 100 * .23 * (1 - settings.tension / 180));
    const innerRise = (u) => (flexible ? 1 - (2 * u - 1) ** 2 : shellArch(shell, 2 * u - 1)) * sin * crown
      * (flexible ? 1 : shell.rise);
    const roofThickness = (u) => mix(.16, shell.gauge, sin) + (mode === 'bubble' ? settings.pressure / 320 * sin * Math.sin(Math.PI * u) : 0);
    const silhouette = (u) => innerRise(u) + sin * ((2 * u - 1) * gallery.wrap * (.09 + skinLine * .17)
      - (flexible ? settings.sag / 520 * (1 - settings.tension / 105) : 0));
    const fromStart = horizontalDistance(q, points[0]);
    const fromEnd = horizontalDistance(q, points[last]);
    function section(profile, inset, portalFrame, endFrame) {
      return profile.map(([u, h], j) => {
        const shaped = q.clone().addScaledVector(side, (u - .5) * (width - inset * 2)).setY(q.y + h);
        if (fromStart < settle) shaped.lerp(portalFrame[j].clone().add(q.clone().sub(points[0])), 1 - smooth(fromStart / settle));
        if (fromEnd < settle) shaped.lerp(endFrame[j].clone().add(q.clone().sub(points[last])), 1 - smooth(fromEnd / settle));
        return shaped;
      });
    }
    const outer = outline(roof, -slab, .55, head + silhouette(1), (u) => silhouette(u) - silhouette(1));
    const inner = outline(roof, 0, .55, head + silhouette(1) - roofThickness(1),
      (u) => silhouette(u) - silhouette(1) + roofThickness(1) - roofThickness(u));
    // The eave on each wall uses the same point as its adjoining roof edge.
    rows.push({ outer: section(outer, 0, start.outer, end.outer), inner: section(inner, .13, start.inner, end.inner) });
  }
  rows.push(end, insideB);
  bridgeShell(rail, rows, ['path', 'clay', 'glass', flexible ? 'sail' : 'edge']);
  if (facade) wrapBridgeFacade(parent, rows, points, facade, allowance);

  const spine = group(parent, 'Edge girders');
  for (const sign of [-1, 1]) {
    const edge = sign === -1 ? 0 : 1;
    const glazing = sign === -1 ? rows[0].inner.length - 2 : 3;
    const sills = rows.slice(1, -1).map(({ outer }) => outer[sign === -1 ? outer.length - 1 : 2]);
    const ribs = rows.slice(1, -1).map(({ inner }) => inner[glazing]);
    const girders = rows.slice(1, -1).map(({ outer }, i, body) => {
      const q = outer[edge];
      const side = lateral(points, i).multiplyScalar(sign);
      const load = structuralDepth * (.34 + .63 * Math.sin(Math.PI * i / (body.length - 1)));
      return [q.clone().addScaledVector(side, -.32).setY(q.y + .05),
        q.clone().addScaledVector(side, .08).setY(q.y + .08),
        q.clone().addScaledVector(side, .19).setY(q.y - load * .58),
        q.clone().addScaledVector(side, -.24).setY(q.y - load)];
    });
    solid(spine, girders, 'edge', 'Tapered perimeter spine');
    for (let i = 3; i < ribs.length - 2; i += 5) {
      if (!facade) beam(rail, sills[i], ribs[i], .075, 'shade', 'Glazing mullion', 4);
      if (mode === 'rigid' && i + 5 < ribs.length) beam(spine, sills[i], ribs[i + 5], .14, 'shade', 'Diagonal spine brace');
    }
  }

  for (const [portal, profile] of [[a, insideA], [b, insideB]]) {
    if (portal.next) continue;
    const door = group(parent, 'Weather door at roof terrace');
    const [left, right] = profile.inner;
    const depth = .09;
    // A closed glazed leaf fits the full rectangular inner opening at the terrace.
    const bottom = [left, right, right.clone().addScaledVector(portal.normal, -depth),
      left.clone().addScaledVector(portal.normal, -depth)];
    solid(door, [bottom, bottom.map((q) => q.clone().setY(q.y + portal.head - .16))], 'glass', 'Glazed terrace door');
    const head = left.y + portal.head - .16;
    for (const u of [0, .5, 1]) {
      const q = left.clone().lerp(right, u);
      beam(door, q, q.clone().setY(head), .075, 'shade', 'Terrace door frame', 4);
    }
    beam(door, left.clone().setY(head), right.clone().setY(head), .075, 'shade', 'Terrace door head', 4);
  }
}

function detailsHeight(height) { return (height % 36) / 36; }

function wrapBridgeFacade(parent, rows, points, facade, allowance) {
  const { glazingField, claddingField, printAmount } = facade;
  const envelope = group(parent, 'Gallery cladding continued from the tower');
  const positions = [[], []], faces = [[], []];
  const add = (vertices, type) => {
    const offset = positions[type].length / 3;
    positions[type].push(...vertices.flatMap((q) => q.toArray()));
    for (let i = 1; i < vertices.length - 1; i += 1) faces[type].push(offset, offset + i, offset + i + 1);
  };
  const span = points.length;
  const portalKeepout = 2;
  const end = span - portalKeepout - 1;
  const strips = [[1, 2, 3, 1], [-1, -1, -2, 0]];
  for (const [sign, sill, head, foot] of strips) {
    const side = (i) => lateral(points, i).multiplyScalar(sign);
    const line = (i, index, offset = .046) => rows[i + 1].outer.at(index).clone().addScaledVector(side(i), offset);
    for (const [cladding, lower, upper, field, relief] of [[false, sill, head, glazingField, facade.windowRelief],
      [true, foot, sill, claddingField, facade.claddingRelief]]) {
      const target = panelSpan(facade, cladding);
      const printed = printApplies(facade, cladding);
      const flatGrid = field === 'grid' && !printed;
      const stop = flatGrid ? span - 1 : end;
      for (let i = flatGrid ? 0 : portalKeepout; i < stop;) {
        let j = i + 1;
        while (j < stop && horizontalDistance(points[i], points[j]) < target * .89) j += 1;
        if (j < stop && horizontalDistance(points[j], points[stop]) < target * .42) j = stop;
        if (flatGrid) {
          if (j < stop) beam(envelope, line(j, lower, .012), line(j, upper, .012), cladding ? .038 : .075,
            cladding ? 'edge' : 'shade', cladding ? 'Gallery cladding joint' : 'Gallery glazing mullion', 4);
          i = j;
          continue;
        }
        const offset = .064;
        const quad = [line(i, lower, offset), line(i, upper, offset), line(j, upper, offset), line(j, lower, offset)];
        const station = (u) => Math.min(j - 1, Math.floor(mix(i, j, u)));
        const normalAt = (u) => {
          const k = station(u);
          return side(k).lerp(side(k + 1), mix(i, j, u) - k).normalize();
        };
        const sectionAt = (u, v) => {
          const k = station(u);
          const before = line(k, lower, offset).lerp(line(k, upper, offset), v);
          const after = line(k + 1, lower, offset).lerp(line(k + 1, upper, offset), v);
          return before.lerp(after, mix(i, j, u) - k);
        };
        const profile = beadSurface(quad, side(i), { ...facade, printAmount: printed ? printAmount * .44 : 0 }, {
          sectionAt, normalAt, breaks: Array.from({ length: j - i - 1 }, (_, k) => (k + 1) / (j - i)),
          floor: 0, column: i, count: span, columns: j - i, fade: (u) => smooth(clamp(Math.min(i + (j - i) * u - portalKeepout,
            end - i - (j - i) * u) / 4, 0, 1)),
        }, allowance);
        if (field !== 'grid') addCellField(quad, side(i), field, facade, i, cladding, add, allowance, Math.max(0, relief) / 310, profile);
        else {
          const joint = cladding ? 0 : Math.min(.05, .02 / horizontalDistance(quad[0], quad[3]));
          beadPanel(profile, cladding, !cladding && facade.glazingStyle === 'framed', cladding ? .025 : 0, add, joint);
        }
        i = j;
      }
    }
  }
  for (const i of [0, 1]) {
    if (faces[i].length) mesh(envelope, buffer(positions[i], faces[i]), i ? 'glass' : 'edge',
      i ? 'Shared façade glazing field' : 'Shared façade cladding field');
  }
}
