import { beam, center, clamp, cubic, deck, group, horizontalDistance, lateral, mix, point, skin, smooth, solid } from './geometry.js';
import { hull, inside, makeLanding, sweptCrossings } from './routes.js';

function arcPort(ring, i, width, owner) {
  return makeLanding(ring, i, ring[0].y, width, owner);
}

function widthAt(span, width, flair, t) {
  const ends = 1 - Math.sin(Math.PI * t) ** .8;
  return width * (1 + flair * .38 * ends + .08 * Math.sin(Math.PI * t) ** 2);
}

function atPort(port, sign, wrap) {
  return port.normal.clone().multiplyScalar(mix(.92, .35, wrap))
    .addScaledVector(port.tangent, sign * mix(.27, .94, wrap)).normalize();
}

export function fitGallery(a, b, settings, style) {
  const centerA = center(a);
  const centerB = center(b);
  const axis = centerB.clone().sub(centerA).setY(0).normalize();
  const side = point(axis.z, 0, -axis.x);
  const wrap = settings.perimeter / 100;
  const built = [];
  for (const [ring, toward] of [[a, axis], [b, axis.clone().negate()]]) {
    const candidates = ring.map((_, i) => arcPort(ring, i, settings.width, ring === a ? 'A' : 'B'))
      .filter(({ normal }) => normal.dot(toward) > .44);
    candidates.sort((u, v) => v.normal.dot(toward) - u.normal.dot(toward));
    built.push(candidates.filter((_, i) => i % 2 === 0).slice(0, 10));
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
        const target = span * (.06 + wrap * .20 + Math.abs(settings.sweep) / 1500);
        const folded = style === 'folded' ? span * .025 : 0;
        const score = Math.abs(depth - target) * 5 + span * .44 + Math.abs(centerA.clone().sub(start.point).dot(side) - centerB.clone().sub(end.point).dot(side)) * .7
          + (sign !== (settings.sweep < 0 ? -1 : 1) ? 1.4 : 0);
        if (selected && selected.score <= score) continue;
        selected = { start, end, points: deck, width, span, depth, score, wrap, folded };
      }
    }
  }
  return selected;
}

function structureSection(parent, gallery, settings, style, detail) {
  const points = gallery.points;
  const flair = gallery.wrap;
  const width = (t) => widthAt(gallery.span, gallery.width, flair, t);
  const depth = Math.max(detail?.depth / 100 || 0, gallery.span / 25, .42);
  deck(parent, points, width, depth * .66, 'clay', 'Continuous deck slab');
  const mode = settings.mode;
  const spine = group(parent, 'Edge girders');
  for (const sign of [-1, 1]) {
    const rows = points.map((q, i) => {
      const t = i / (points.length - 1);
      const side = lateral(points, i).multiplyScalar(sign);
      const rim = q.clone().addScaledVector(side, width(t) * .5);
      const l = Math.sin(Math.PI * t) ** .85;
      const root = depth * (.41 + .88 * l);
      const crown = mode === 'rigid' ? .98 + l * .48 : 1.03 + l * (.64 + flair * .81);
      return [
        rim.clone().addScaledVector(side, -.55).setY(rim.y - root),
        rim.clone().addScaledVector(side, .14 + l * .18).setY(rim.y - root * .7),
        rim.clone().addScaledVector(side, .29 + l * .29).setY(rim.y + crown * .53),
        rim.clone().addScaledVector(side, .09).setY(rim.y + crown),
        rim.clone().addScaledVector(side, -.28).setY(rim.y + crown * .84),
        rim.clone().addScaledVector(side, -.40).setY(rim.y + .17),
      ];
    });
    solid(spine, rows, sign === 1 ? 'edge' : 'clay', 'Tapered perimeter spine');
    const interior = group(parent, 'Bridge envelope');
    const deckLevel = (q, side, t, high) => {
      const offset = width(t) * (high ? .45 : .475);
      return q.clone().addScaledVector(side, offset).setY(q.y + (high ? 2.95 : 1.05));
    };
    if (mode === 'rigid') {
      for (let i = 3; i < points.length - 5; i += 5) {
        const a = i / (points.length - 1);
        const b = (i + 5) / (points.length - 1);
        beam(interior, deckLevel(points[i], lateral(points, i).multiplyScalar(sign), a, i % 2 === 0),
          deckLevel(points[i + 5], lateral(points, i + 5).multiplyScalar(sign), b, i % 2 !== 0),
          .18, 'shade', 'Diagonal spine brace');
      }
    } else {
      const rails = points.slice(2, -2).map((q, i) => {
        const side = lateral(points, i + 2).multiplyScalar(sign);
        const t = (i + 2) / (points.length - 1);
        return [deckLevel(q, side, t, false), deckLevel(q, side, t, true)];
      });
      skin(interior, rails, 'glass', 'Continuous enclosure');
    }
  }

  if (mode !== 'rigid') {
    const crown = settings.crown;
    const panels = group(parent, 'Swept enclosure');
    const tension = settings.tension / 100;
    const pressure = settings.pressure / 100;
    const sag = settings.sag / 100;
    const count = style === 'folded' || mode === 'shell' ? 9 : 15;
    const rows = points.map((q, i) => {
      const t = i / (points.length - 1);
      const side = lateral(points, i);
      const section = Math.sin(Math.PI * t) ** 1.25;
      const arch = mode === 'shell' ? crown * .26 : crown * (.17 + pressure * .24 * (1 - tension * .55));
      return Array.from({ length: count }, (_, j) => {
        const across = j / (count - 1) * 2 - 1;
        const rise = (1 - across ** 2) * arch * section;
        const eccentric = across * Math.sin(Math.PI * t) * flair * .43;
        return q.clone().addScaledVector(side, across * width(t) * .51)
          .setY(q.y + 2.96 + rise + eccentric - section * sag * (1 - tension) * .31);
      });
    });
    const lining = rows.map((row, i) => row.map((q, j) => {
      const t = i / (rows.length - 1);
      const across = j / (row.length - 1);
      const thickness = mode === 'bubble' ? .1 + .58 * pressure * Math.sin(Math.PI * t) * Math.sin(Math.PI * across) : .11;
      return q.clone().setY(q.y - thickness);
    }));
    skin(panels, rows, mode === 'fabric' || mode === 'bubble' ? 'sail' : 'edge', 'Upper ruled surface');
    skin(panels, lining, 'edge', 'Canopy soffit');
    for (const j of [0, count - 1]) {
      skin(panels, rows.map((row, i) => [row[j], lining[i][j]]), 'edge', 'Closed eave');
    }
    for (const i of [0, rows.length - 1]) {
      skin(panels, [rows[i], lining[i]], 'edge', 'Landing edge closure');
    }
    if (detail) {
      const seams = group(panels, 'Panel seams');
      for (let i = 4; i < rows.length - 1; i += 5) {
        for (let j = 0; j < count - 1; j += 1) {
          beam(seams, rows[i][j], rows[i][j + 1], .045, 'shade', 'Formwork seam', 4);
        }
      }
    }
  }
}

export function buildGallery(parent, gallery, settings, style, detail) {
  structureSection(parent, gallery, settings, style, detail);
  const connections = group(parent, 'Perimeter arrivals');
  for (const port of [gallery.start, gallery.end]) {
    const inward = port.point.clone().addScaledVector(port.normal, -2.15);
    const side = port.tangent;
    const curve = cubic(inward.clone().addScaledVector(side, -gallery.width * .34),
      inward.clone().addScaledVector(side, -gallery.width * .11),
      port.point.clone().addScaledVector(port.normal, -.67), port.point, 10);
    deck(connections, curve, (t) => gallery.width * (1 + .26 * smooth(t)), .40, 'path', 'Flared floor landing');
    beam(connections, port.point.clone().addScaledVector(side, -gallery.width * .53).setY(port.point.y - .27),
      port.point.clone().addScaledVector(side, gallery.width * .53).setY(port.point.y - .27),
      .49, 'shade', 'Transfer into shared floor');
  }
}
