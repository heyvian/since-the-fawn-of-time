import { horizontalDistance, lateral, tau } from './geometry.js';
import { hull } from './routes.js';
import { shellArch } from '../shell-study.js';
import { sectionHeight } from './deck-junctions.js';

const tolerance = .055;
const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);

function boundsOf(ring) {
  return [Math.min(...ring.map((q) => q.x)), Math.min(...ring.map((q) => q.z)),
    Math.max(...ring.map((q) => q.x)), Math.max(...ring.map((q) => q.z))];
}

function overlaps([x, z, a, b], [u, v, c, d]) {
  return x <= c && u <= a && z <= d && v <= b;
}

function intersection(a, b) {
  return b.reduce((polygon, p, i) => {
    const q = b[(i + 1) % b.length];
    return polygon.flatMap((v, j) => {
      const w = polygon[(j + 1) % polygon.length];
      const from = cross(p, q, v), to = cross(p, q, w);
      const crossing = (from >= 0) === (to >= 0) ? [] : [v.clone().lerp(w, from / (from - to))];
      return from >= 0 ? [v, ...crossing] : crossing;
    });
  }, a);
}

function heightAt(triangle, q) {
  const [a, b, c] = triangle;
  const area = cross(a, b, c);
  return a.y + ((b.y - a.y) * cross(a, q, c) + (c.y - a.y) * cross(a, b, q)) / area;
}

export function terraceUnderside(ring, ctx) {
  const thickness = ctx.detail ? ctx.detail.depth / 100 : .52;
  return ring.map((q, i) => q.clone().setY(q.y - thickness - ctx.shell.gauge
    - .37 * ctx.shell.rise * shellArch(ctx.shell, Math.sin(i / ring.length * tau))));
}

export function terraceClearance(terraces, ctx) {
  const headroom = ctx.detail ? ctx.detail.headroom / 10 : 2.6;
  const depth = (ctx.detail?.depth ?? 31) / 100 + ctx.shell.gauge * .40;
  const volumes = terraces.map((deck) => {
    const outer = terraceUnderside(deck.outer, ctx), inner = terraceUnderside(deck.inner, ctx);
    const soffits = outer.flatMap((q, i) => {
      if (deck.cut.includes(i)) return [];
      const j = (i + 1) % outer.length;
      return [[inner[i], q, inner[j]], [inner[j], q, outer[j]]].flatMap((triangle) => {
        const ring = hull(triangle);
        return ring.length === 3 ? [{ ring, bounds: boundsOf(ring), base: Math.min(...ring.map((v) => v.y)) }] : [];
      });
    });
    return { deck, soffits, floor: deck.outer[0].y, polygon: hull(deck.outer), bounds: boundsOf(deck.outer) };
  });

  function evaluate(points, widthAt, landing) {
    const sections = points.map((q, i) => {
      const side = lateral(points, i);
      const half = widthAt(i / Math.max(1, points.length - 1)) / 2 + .045;
      return [q.clone().addScaledVector(side, -half), q.clone().addScaledVector(side, half)];
    });
    const limits = points.map(() => ({ low: -Infinity, high: Infinity }));
    const conflicts = new Set();
    let minimum = Infinity;
    for (let i = 1; i < points.length; i += 1) {
      const [a, b] = sections[i - 1], [d, c] = sections[i];
      const footprint = hull([a, b, c, d]);
      if (footprint.length < 3) continue;
      const box = boundsOf(footprint);
      const reference = (a.y + c.y) / 2;
      const path = sectionHeight(a, b, c, d);
      for (const volume of volumes) {
        const { deck, floor } = volume;
        if (!overlaps(box, volume.bounds)) continue;
        const atLanding = landing && Math.abs(landing.point.y - floor) < .012
          && (landing.deck === deck || !landing.deck) && horizontalDistance(points[i], landing.point) < 8;
        if (atLanding && Math.abs(a.y - floor) < .012 && Math.abs(c.y - floor) < .012) continue;
        for (const { ring, bounds, base } of volume.soffits) {
          if (!overlaps(box, bounds)) continue;
          const shared = intersection(footprint, ring);
          if (shared.length < 3 || hull(shared).length < 3) continue;
          if (atLanding) {
            conflicts.add(volume);
            for (const index of [i - 1, i]) {
              limits[index].low = Math.max(limits[index].low, floor);
              limits[index].high = Math.min(limits[index].high, floor);
            }
            continue;
          }
          // Clear space above and below the slab is protected across the whole paved strip.
          const under = reference < floor - .02;
          const clearance = Math.min(...shared.map((q) => under ? heightAt(ring, q) - path(q.x, q.z)
            : path(q.x, q.z) - floor - depth));
          if (under) minimum = Math.min(minimum, clearance);
          const target = under ? headroom : .10;
          if (clearance >= target + tolerance) continue;
          conflicts.add(volume);
          for (const index of [i - 1, i]) {
            if (under) limits[index].high = Math.min(limits[index].high, base - target - tolerance - .035);
            else limits[index].low = Math.max(limits[index].low, floor + depth + target + tolerance + .035);
          }
        }
      }
    }
    return { minimum, limits, avoid: [...conflicts].map(({ polygon, deck }) => ({ key: `terrace-${deck.level}`, polygon })) };
  }

  function structureClears(points, from, to) {
    return volumes.every(({ bounds, soffits, floor }) => floor <= from + .035 ||
      points.every((q) => !overlaps(boundsOf([q]), bounds) || soffits.every(({ ring, bounds }) => !overlaps(boundsOf([q]), bounds)
        || ring.some((a, i) => cross(a, ring[(i + 1) % ring.length], q) < -.04)
        || heightAt(ring, q) >= to + .10)));
  }

  const platform = (elevation) => volumes.find(({ floor }) => Math.abs(elevation - floor) < .012)?.deck;
  return { evaluate, structureClears, headroom, platform };
}

