import { clamp, mix } from './geometry.js';

function column(ring, index) {
  const i = Math.floor(index);
  const at = (n) => ring[(n % ring.length + ring.length) % ring.length];
  return at(i).clone().lerp(at(i + 1), index - i);
}

export function fitPortal(body, port, floor, width) {
  const row = body.rings[floor];
  const next = body.rings[floor + 1];
  const head = Math.min(3.0, body.pitch - .08);
  const reach = Math.max(4, Math.ceil(row.length / 6));
  function jamb(sign) {
    let last = 0;
    for (let step = 1; step <= reach; step += 1) {
      const q = column(row, port.index + step * sign);
      const distance = q.sub(port.point).dot(port.tangent) * sign;
      if (distance >= width / 2) {
        return port.index + sign * (step - 1 + (width / 2 - last) / (distance - last));
      }
      if (distance < last) return port.index + sign * (step - 1);
      last = distance;
    }
    return port.index + sign * reach;
  }
  const lo = jamb(-1), hi = jamb(1);
  return {
    column: port.index, datum: port.point.y, normal: port.normal, width,
    row, next, previous: body.rings[floor - 1], head, lo, hi,
  };
}

export function portalSpan(portal, columnIndex) {
  const count = portal.row.length;
  const index = columnIndex + Math.round((portal.column - columnIndex) / count) * count;
  const a = clamp(portal.lo - index, 0, 1);
  const b = clamp(portal.hi - index, 0, 1);
  return b - a > 1e-6 ? [a, b] : null;
}

export function portalFraction(portal, columnIndex) {
  const count = portal.row.length;
  const index = columnIndex + Math.round((portal.column - columnIndex) / count) * count;
  return (index - portal.lo) / (portal.hi - portal.lo);
}

export function portalHeadAt(portal, t) {
  return portal.head - (portal.archRise ?? 0) * (2 * t - 1) ** 2;
}

export function portalBreaks(portal, reverse = false) {
  const breaks = [];
  for (let i = Math.floor(portal.lo) + 1; i < portal.hi; i += 1) {
    const t = (i - portal.lo) / (portal.hi - portal.lo);
    breaks.push(reverse ? 1 - t : t);
  }
  return breaks;
}

export function portalPoint(portal, t, height, inset = 0) {
  const index = mix(portal.lo, portal.hi, t);
  const q = column(portal.row, index);
  const adjacent = height >= 0 ? portal.next : portal.previous;
  if (adjacent) {
    const other = column(adjacent, index);
    q.lerp(other, Math.abs(height / (other.y - q.y)));
  }
  return q.setY(portal.datum + height).addScaledVector(portal.normal, -inset);
}
