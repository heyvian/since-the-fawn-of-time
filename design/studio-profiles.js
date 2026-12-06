import { CatmullRomCurve3 } from '../vendor/three.js';
import { clamp, mix, point, smooth, tau } from './geometry.js';
import { languages } from './precedents.js';

// The three profiles retain the massing operations on sheets 5–7 and 15–17.
export function bladeRing(p, side, t, y, wind, shelter, windYaw) {
  const transition = (1 - smooth(clamp(t / .49, 0, 1))) ** mix(1.3, 2.3, p.gesture / 100);
  const interval = p.width * mix(.30, .37, p.gap / 100);
  const settle = (p.towerSlump ?? 0) / 100;
  const bulge = Math.sin(Math.PI * t) ** 1.7;
  const spiral = (p.towerSpiral ?? 0) / 180 * Math.PI * smooth(t);
  const shaft = p.width * mix(.121, .160, p.lobe / 100) * mix(1, .78, t) * (1 + settle * .22 * bulge);
  const toe = p.width * mix(.09, .19, p.flare / 100) * transition;
  const breadth = p.depth * mix(.28, .44, p.lobe / 100) * (1 - t * .24 + transition * .33 + settle * .26 * bulge);
  const dx = side * (interval + p.width * (.027 + p.lean * .00041) * t - toe / 2)
    + wind.x * shelter * transition * p.width * .07 + side * p.width * .027 * Math.sin(spiral);
  const dz = side * p.depth * (.046 + .035 * t) + wind.z * shelter * transition * p.depth * .15
    + p.depth * (.085 * Math.sin(spiral) + settle * (.27 * bulge + .11 * t * t));
  const angle = side * ((p.twist - 48) * .0025 * t - .075 + spiral) + windYaw * transition * .30 + side * settle * .13 * bulge;
  const bevel = mix(.12, .32, p.fluidity / 100) * (p.language === 'folded' ? .68 : 1);
  const x = (shaft + toe) / 2;
  const z = breadth / 2;
  const outline = [[1, 1 - bevel], [1 - bevel, 1], [-1 + bevel, 1], [-1, 1 - bevel],
    [-1, -1 + bevel], [-1 + bevel, -1], [1 - bevel, -1], [1, -1 + bevel]];
  // Long straight faces keep the shoulders and crown legible. Subdivision gives
  // the façade and gallery portals real edges between the chamfered corners.
  return outline.flatMap(([u, v], i) => {
    const [a, b] = outline[(i + 1) % outline.length];
    return [0, .25, .50, .75].map((f) => {
      const px = mix(u, a, f) * x + side * mix(v, b, f) * x * .17;
      const pz = mix(v, b, f) * z;
      return point(px * Math.cos(angle) - pz * Math.sin(angle) + dx, y,
        px * Math.sin(angle) + pz * Math.cos(angle) + dz);
    });
  });
}

export function terraceRing(p, factor, y) {
  const n = 48;
  const exponent = mix(.48, .69, p.fluidity / 100);
  return Array.from({ length: n }, (_, i) => {
    const a = i * tau / n;
    const c = Math.cos(a), s = Math.sin(a);
    const lobe = 1 + (.024 + p.lobe * .0008) * Math.cos(3 * a - .44)
      + (p.contextEcho ?? 0) * .00063 * Math.cos(2 * a - .51);
    return point(Math.sign(c) * Math.abs(c) ** exponent * p.width * .49 * factor * lobe,
      y, Math.sign(s) * Math.abs(s) ** exponent * p.depth * .49 * factor * lobe);
  });
}

export function venueSection(p, index, t, band, y) {
  const n = languages[p.language]?.faceting > .6 ? 24 : 48;
  const lower = index === 1;
  const fullness = mix(.76, 1.09, Math.sin(Math.PI * clamp(band, 0, 1)) ** .88)
    + (.11 + p.flare * .001) * (1 - t) * (lower ? .9 : 1);
  const split = lower ? .30 : .34;
  const width = p.width * (lower ? .74 : .56);
  const depth = p.depth * (lower ? .83 : .73);
  const angle = (lower ? -1 : 1) * (.10 + p.twist * .0022) * (t - .35);
  const exponent = mix(.79, .99, p.fluidity / 100);
  return Array.from({ length: n }, (_, i) => {
    const a = i * tau / n;
    const c = Math.cos(a), s = Math.sin(a);
    const bias = 1 + (.034 + p.lobe * .001) * Math.cos(3 * a - .42 + index) + .04 * Math.sin(2 * a);
    const x = Math.sign(c) * Math.abs(c) ** exponent * width * fullness * .5 * bias;
    const z = Math.sign(s) * Math.abs(s) ** exponent * depth * fullness * .5 * bias;
    return point(x * Math.cos(angle) - z * Math.sin(angle) + width * p.lean * .002 * t,
      y, x * Math.sin(angle) + z * Math.cos(angle) + (lower ? 1 : -1) * depth * split * (p.gap / 100 - .5));
  });
}

// Normalized outer RoofRim11 anchors, measured from Studio III data/arena.obj.
// Horizontal axes are oriented with the source's long axis along studio X.
const arenaRim = new CatmullRomCurve3([
  [1, 0, 0], [.932, .353, .499], [.420, .715, 1], [0, 1, 1],
  [-.420, .715, 1], [-.932, .353, .499], [-1, 0, 0],
  [-.932, .353, -.499], [-.420, .715, -1], [0, 1, -1],
  [.420, .715, -1], [.932, .353, -.499],
].map((xyz) => point(...xyz)), true, 'centripetal');

export function arenaSection(p, fraction, y, saddle = 0) {
  const angle = (p.twist - 50) / 294;
  const count = p.language === 'folded' ? 48 : 72;
  return Array.from({ length: count }, (_, i) => {
    const q = arenaRim.getPoint(i / count);
    const x = q.x * p.width * .5 * fraction;
    const z = q.z * p.depth * .5 * fraction;
    const skew = (p.lean - 50) * .0031 * z;
    return point(x * Math.cos(angle) - z * Math.sin(angle) + skew,
      y + q.y * saddle, x * Math.sin(angle) + z * Math.cos(angle));
  });
}
