import { climateAt, climateDefaults } from '../climate.js';
import { beam, box, clamp, group, mix, point, skin } from './geometry.js';

export function environmentFor(values, angle, form) {
  const settings = { ...climateDefaults, ...values };
  const climate = climateAt(settings);
  const sun = point(...climate.sun);
  const wind = point(...climate.wind);
  const horizontal = sun.clone().setY(0).normalize();
  const local = (q) => point(q.x * Math.cos(angle) + q.z * Math.sin(angle), q.y, -q.x * Math.sin(angle) + q.z * Math.cos(angle));
  const windLocal = local(wind);
  const sunLocal = local(horizontal);
  const windWeight = (.19 + settings.wind / 100 * .81) * clamp(climate.windSpeed / 17, .35, 1.25);
  const alignment = Math.atan2(windLocal.z, windLocal.x);
  const windYaw = Math.sin(alignment * 2) * windWeight * (form.sanctuary === 'vented' ? .28 : -.19);
  const enclosure = settings.enclosure / 100 * clamp((15 - climate.temperature) / 24, 0, 1);
  const desired = horizontal.clone().multiplyScalar(settings.sunRoute / 100)
    .addScaledVector(wind, -settings.windRoute / 100);
  return { settings, climate, sun, horizontal, wind, windLocal, sunLocal, windWeight, windYaw, enclosure,
    preference: { direction: desired.clone().normalize(), amount: Math.min(1, desired.length()) } };
}

export function climateProfile(q, environment, amount) {
  const direction = q.clone().setY(0).normalize();
  const { settings, windLocal, sunLocal, sun, enclosure } = environment;
  const sunlight = sun.y > .04 ? Math.max(0, direction.dot(sunLocal)) : 0;
  const gust = direction.dot(windLocal);
  const shade = settings.shade / 100 * sunlight;
  const lee = settings.wind / 100 * Math.max(0, -gust);
  const windward = settings.wind / 100 * Math.max(0, gust);
  const edge = amount * (shade * .78 + lee * .47 - windward * .31 + enclosure * .16);
  return q.clone().addScaledVector(direction, edge);
}

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function sector(vector) {
  return compass[(Math.round(Math.atan2(vector.x, -vector.z) / (Math.PI / 4)) + 8) % 8];
}

export function renderEnvironment(parent, panels, routes, ctx) {
  const e = ctx.environment;
  const settings = e.settings;
  const roof = group(parent, 'Directional environmental assemblies');
  const louvers = group(roof, 'Sun-facing façade shading');
  const suns = new Set();
  const winds = new Set();
  const shade = settings.glazing / 100;
  let shaded = 0;
  let visors = 0;
  let warmScreens = 0;
  let windowProjection = 0;
  if (shade && e.sun.y > .04) {
    for (const panel of panels) {
      const incident = panel.normal.dot(e.horizontal);
      if (incident < .37 || panel.phase % (settings.glazing > 66 ? 2 : 3) !== 0) continue;
      const [a, b, c, d] = panel.corners;
      const t = mix(.4, .74, shade);
      const left = a.clone().lerp(b, t);
      const right = d.clone().lerp(c, t);
      const projection = .23 + shade * incident * mix(.49, 1.8, 1 - e.sun.y);
      const out = panel.normal.clone().multiplyScalar(projection);
      if (ctx.envelopeAllowance && ![left, right].every((q) => ctx.envelopeAllowance(q.clone().add(out)))) continue;
      const tipL = left.clone().add(out).setY(left.y + projection * .13);
      const tipR = right.clone().add(out).setY(right.y + projection * .13);
      skin(louvers, [[left, right], [tipL, tipR]], 'edge', 'Seasonal external shade');
      suns.add(sector(panel.normal));
      shaded += 1;
      windowProjection = Math.max(windowProjection, projection);
    }
  }

  for (const route of routes) {
    if (route.points.length < 5 || !route.entry) continue;
    const gate = route.entry;
    const apron = route.landingShape ?? route.branch?.landingShape;
    const formed = apron || ['shell', 'lobby', 'colonnade'].includes(route.entrance);
    if (!formed && settings.shade && gate.normal.dot(e.horizontal) > .28 && e.sun.y > 0) {
      const publicShade = group(roof, 'Sunward arrival canopy');
      const depth = mix(.9, 4.2, settings.shade / 100);
      const half = route.width * .51;
      const rim = [-1, 1].map((sign) => gate.point.clone().addScaledVector(gate.tangent, sign * half).setY(gate.point.y + 3.1));
      const leading = rim.map((q, i) => q.clone().addScaledVector(gate.normal, depth * (i ? .93 : 1.09)).setY(q.y + depth * .085));
      if (!ctx.envelopeAllowance || leading.every(ctx.envelopeAllowance)) {
        skin(publicShade, [rim, leading], 'sail', 'Solar-facing threshold visor');
        suns.add(sector(gate.normal));
        visors += 1;
      }
    }
    if (!formed && settings.wind && gate.normal.dot(e.wind) > .25) {
      const weather = group(roof, 'Windward sheltered threshold');
      const side = gate.tangent.clone().multiplyScalar(e.wind.dot(gate.tangent) < 0 ? -1 : 1);
      const n = Math.max(2, Math.round((3 + e.windWeight * 8) * (1 - settings.porosity / 115)));
      for (let i = 0; i < n; i += 1) {
        const t = i / Math.max(1, n - 1);
        const width = route.width + .85;
        const clear = gate.point.clone().addScaledVector(side, (width / 2) + 1.0 + t * 1.35);
        clear.addScaledVector(gate.normal, .55 + t * 2.11);
        clear.y = ctx.groundAt(clear.x, clear.z) + .12;
        if (ctx.groundAllowance && !ctx.groundAllowance(clear)) continue;
        const rise = mix(1.65, 2.75, e.windWeight) + e.enclosure * .35;
        beam(weather, clear, clear.clone().setY(clear.y + rise), .14 + e.windWeight * .32, 'shade', 'Porous wind deflector', 4);
        winds.add(sector(gate.normal));
      }
    }
    if ((!formed || apron) && e.enclosure > .025 && gate.owner) {
      const weather = group(roof, apron ? 'Wind screens rooted in the arrival shell' : 'Seasonal threshold vestibule');
      const length = .55 + e.enclosure * 2.0;
      for (const sign of [-1, 1]) {
        const a = gate.point.clone().addScaledVector(gate.tangent, sign * (apron ? gate.width * .48 : gate.width * .5 + .38));
        const b = a.clone().addScaledVector(gate.normal, length);
        if (!ctx.envelopeAllowance(b)) continue;
        const height = apron ? 1.27 + .66 * e.enclosure : 2.42;
        if (ctx.terraceClearance && !ctx.terraceClearance.structureClears([a, a.clone().lerp(b, .5), b], a.y, a.y + height)) continue;
        skin(weather, [[a, b], [a.clone().setY(a.y + height), b.clone().setY(b.y + height * .86)]],
          'glass', 'Removable cold-weather screen');
        warmScreens += 1;
      }
    }
  }

  if (ctx.params.sanctuary === 'sheltered' && settings.wind > 0 && e.windWeight > .16 && ctx.courtPoint) {
    const court = ctx.courtPoint;
    const screen = group(roof, 'Staggered courtyard wind baffles');
    const across = point(e.wind.z, 0, -e.wind.x);
    const openings = routes.flatMap((route) => route.points.map((q) => [q, route.width / 2 + .75]));
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i += 1) {
        const f = i / 8;
        const q = court.clone().addScaledVector(e.wind, side === -1 ? 5.3 : 7.2)
          .addScaledVector(across, side * (1.9 + f * 3.5));
        q.y = ctx.groundAt(q.x, q.z) + .08;
        if (ctx.groundAllowance && !ctx.groundAllowance(q)) continue;
        if (openings.some(([p, width]) => Math.hypot(p.x - q.x, p.z - q.z) < width)) continue;
        const height = 1 + e.windWeight * .95 + e.enclosure * .4;
        const panel = box(screen, q.clone().setY(q.y + height * .5), .31, height, .14, 'shade', 'Staggered sheltered-court blade');
        panel.rotation.y = Math.atan2(e.wind.x, e.wind.z) + side * .26;
        winds.add(sector(e.wind));
      }
    }
  }
  return { sunSides: [...suns], windSides: [...winds], shaded, visors, warmScreens, windowProjection,
    wind: e.climate.windLabel, sanctuary: ctx.params.sanctuary, altitude: e.climate.altitude,
    temperature: e.climate.temperature, windYaw: e.windYaw };
}
