import { Color, MeshPhysicalMaterial, MeshStandardMaterial, ShaderChunk } from './vendor/three.js';

export const zones = {
  envelope: 'Envelope',
  structure: 'Structure',
  glazing: 'Glazing',
  canopy: 'Roofs and membranes',
  ground: 'Public ground',
  circulation: 'Bridges and paths',
  patina: 'Contact surfaces',
};

const finishes = {
  limestone: ['Honed limestone', '#dbcea9', .79, .03, 'stone'],
  concrete: ['Board-formed concrete', '#c4bbb0', .84, .02, 'boards'],
  terracotta: ['Fired terracotta', '#ac563c', .83, .02, 'ribs'],
  timber: ['Oiled cedar', '#9c633c', .66, .02, 'boards'],
  bronze: ['Oxidized bronze', '#55776e', .48, .51, 'stone'],
  weathering: ['Weathering steel', '#8f4a31', .76, .38, 'stone'],
  aluminum: ['Brushed aluminum', '#a8b7bc', .43, .58, 'ribs'],
  canvas: ['Woven membrane', '#e8d7be', .82, .01, 'weave'],
  asphalt: ['Dark aggregate', '#575453', .96, .01, 'stone'],
  pavers: ['Sandstone pavers', '#c49d73', .83, .01, 'pavers'],
  precast: ['Light precast', '#e5ded0', .65, .02, 'stone'],
};
const solidFinishes = Object.fromEntries(Object.entries(finishes).map(([key, value]) => [key, {
  label: value[0], color: value[1], roughness: value[2], metalness: value[3], pattern: value[4],
}]));
const glazingFinishes = {
  lowIron: { label: 'Low-iron clear glass', color: '#edf6f7', roughness: .09, transmission: .95 },
  clear: { label: 'Blue-grey tinted glass', color: '#91adbf', roughness: .14, transmission: .78 },
  smokeGlass: { label: 'Neutral grey tinted glass', color: '#899092', roughness: .16, transmission: .62 },
  bronzeGlass: { label: 'Bronze tinted glass', color: '#b5a08a', roughness: .16, transmission: .68 },
  frost: { label: 'Acid-etched translucent glass', color: '#dce5e3', roughness: .47, transmission: .76 },
  frit: { label: 'Ceramic dot-frit glass', color: '#bed0d1', roughness: .22, transmission: .84, dots: true },
};
export const finishCatalog = { ...solidFinishes, ...glazingFinishes };
export const finishesFor = (zone) => zone === 'glazing' ? glazingFinishes : solidFinishes;
export const massingGlazing = { opaque: 'Opaque study glazing', clear: 'Clear glass' };

export const palettes = {
  threshold: {
    label: 'Threshold · stone and bronze',
    note: 'A pale envelope frames darker entrances. Bronze and paving register repeated contact at the threshold.',
    zones: { envelope: 'limestone', structure: 'bronze', glazing: 'clear', canopy: 'canvas', ground: 'pavers', circulation: 'weathering', patina: 'bronze' },
  },
  encounter: {
    label: 'Encounter · terracotta and timber',
    note: 'Terracotta marks public rooms. Timber identifies shared links and gathering places.',
    zones: { envelope: 'terracotta', structure: 'weathering', glazing: 'frit', canopy: 'canvas', ground: 'pavers', circulation: 'timber', patina: 'weathering' },
  },
  adaptation: {
    label: 'Adaptation · precast and aluminum',
    note: 'Light precast and aluminum follow the changing envelope. A warm circulation finish marks the public terraces.',
    zones: { envelope: 'precast', structure: 'aluminum', glazing: 'clear', canopy: 'aluminum', ground: 'concrete', circulation: 'timber', patina: 'bronze' },
  },
};

export function defaultMaterialStudy(preset) {
  const palette = preset === 'arena' ? 'threshold' : preset === 'casino' ? 'encounter' : 'adaptation';
  return {
    id: 'base', name: palettes[palette].label.split(' · ')[0], palette,
    zones: { ...palettes[palette].zones }, weathering: 22, grain: 55,
  };
}

export function currentMaterialStudy(iteration) {
  return iteration.materialStudies?.find(({ id }) => id === iteration.activeMaterial) ?? iteration.materialStudies?.[0];
}

export function resolveMaterialStudy(study, preset) {
  const defaults = defaultMaterialStudy(preset);
  const palette = palettes[study.palette] ?? palettes[defaults.palette];
  const resolved = Object.fromEntries(Object.keys(zones).map((zone) => {
    const finish = study.zones?.[zone];
    const fallback = zone === 'glazing' && finish === 'bronze' ? 'bronzeGlass' : palette.zones[zone];
    return [zone, Object.hasOwn(finishesFor(zone), finish) ? finish : fallback];
  }));
  return { ...defaults, ...study, zones: resolved };
}

function glassMaterial(finish) {
  const material = new MeshPhysicalMaterial({ color: finish.color, roughness: finish.roughness, side: 2,
    transmission: finish.transmission, ior: 1.48, thickness: .026, attenuationDistance: .18, attenuationColor: finish.color });
  if (finish.dots) {
    material.onBeforeCompile = (shader) => {
      const texture = ShaderChunk.transmission_fragment.replace('material.transmission = transmission;', `
        vec3 surfaceNormal = normalize(cross(dFdx(vWorldPosition), dFdy(vWorldPosition)));
        vec2 tangent = normalize(vec2(surfaceNormal.z, -surfaceNormal.x) + vec2(0.0001, 0.0));
        vec2 pattern = vec2(dot(vWorldPosition.xz, tangent), vWorldPosition.y) * 12.0;
        float radius = length(fract(pattern) - 0.5);
        float aa = clamp(length(fwidth(pattern)) * 0.5, 0.005, 0.22);
        float dotMask = (1.0 - smoothstep(0.23 - aa, 0.23 + aa, radius));
        dotMask = mix(dotMask, 0.166, smoothstep(0.22, 0.75, length(fwidth(pattern))));
        material.transmission = transmission * (1.0 - 0.96 * dotMask);
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <transmission_fragment>', texture);
    };
    material.customProgramCacheKey = () => 'studio-ceramic-dot-frit';
  }
  return material;
}

let clearMassingGlass;
export function applyMassingGlass(model) {
  clearMassingGlass ??= glassMaterial(glazingFinishes.lowIron);
  model.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.previewContext) return;
    const finishes = mesh.userData.finishes;
    if (finishes?.includes('glass')) mesh.material = mesh.material.map((mat, i) =>
      finishes[i] === 'glass' ? clearMassingGlass : mat);
    else if (mesh.userData.finish === 'glass') mesh.material = clearMassingGlass;
  });
}

function meshZone(mesh, finish) {
  if (finish === 'glass') return 'glazing';
  if (finish === 'patina') return 'patina';
  if (finish === 'sail') return 'canopy';
  if (mesh.userData.finishes) return finish === 'edge' ? 'canopy' : 'circulation';
  if (['water', 'poolBlue', 'laneBlue', 'rinkRed', 'ice', 'green'].includes(finish)) return null;
  const ancestry = [];
  for (let item = mesh; item; item = item.parent) ancestry.push(item.name);
  const names = ancestry.join('/');
  if (/Canopy|Crown|Roof|membrane/i.test(names) && !/Rib|Windward screen|Anchor frames/i.test(names)) return 'canopy';
  if (/truss|mullion|fins|Ribs|pier|Support|Assembly|Anchor frames|Windward screen|glazing (panel|doorway) frame/i.test(names)) return 'structure';
  if (/Site network|Skybridge|Roof-to-roof|Promenade|Interior link|Arrival platform|Public walk|Ramp/i.test(names)) return 'circulation';
  if (/Ground connection|Courtyard|Terrace arrive/i.test(names)) return 'ground';
  return 'envelope';
}

const patternNumber = { plain: 0, stone: 1, boards: 2, ribs: 3, weave: 4, pavers: 5 };

function surface(finish, zone, study) {
  if (zone === 'glazing') return glassMaterial(finish);
  const exposed = { envelope: .65, structure: .74, canopy: .52, ground: .87, circulation: .86, patina: 1.35 };
  const wear = Math.min(1, study.weathering / 100 * exposed[zone]);
  const color = new Color(finish.color).lerp(new Color('#756451'), wear * .23);
  const material = new MeshStandardMaterial({
    color, side: 2, metalness: finish.metalness, roughness: Math.min(1, finish.roughness + wear * .13),
  });
  const detail = study.grain / 100;
  const pattern = patternNumber[finish.pattern];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.studioWear = { value: wear };
    shader.uniforms.studioDetail = { value: detail };
    shader.uniforms.studioPattern = { value: pattern };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 studioPoint;')
      .replace('#include <project_vertex>', 'studioPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 studioPoint;
      uniform float studioWear;
      uniform float studioDetail;
      uniform float studioPattern;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 world = studioPoint;
        vec3 cell = floor(world * 13.0);
        float grain = fract(sin(dot(cell, vec3(51.7, 13.1, 78.2))) * 43758.5453) - 0.5;
        float rows = sin(world.y * 16.0 + 0.4 * sin(world.x * 3.0 + world.z * 2.0));
        float stripes = sin((world.x + world.z) * 13.0);
        float textureTone = grain;
        if (studioPattern < 0.5) textureTone = 0.0;
        else if (studioPattern > 4.5) textureTone = min(sin(world.x * 10.0), sin(world.z * 12.0)) * 0.32 + grain * 0.22;
        else if (studioPattern > 3.5) textureTone = (rows * stripes) * 0.26;
        else if (studioPattern > 2.5) textureTone = stripes * 0.32 + grain * 0.24;
        else if (studioPattern > 1.5) textureTone = rows * 0.39 + grain * 0.19;
        float patina = sin(world.y * 0.56 + sin(world.x * 0.62) + sin(world.z * 0.83)) * 0.08;
        diffuseColor.rgb *= 1.0 + textureTone * studioDetail * 0.26 + patina * studioWear;`);
  };
  // All finishes use the same shader source. Per-material values are uniforms.
  material.customProgramCacheKey = () => 'studio-finish';
  return material;
}

const assignments = new WeakMap();

export function applyMaterialStudy(model, study) {
  clearMaterialStudy(model);
  if (!study) return;
  const originals = new Map();
  const materials = new Map();
  model.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.previewContext || mesh.userData.networkColour || mesh.userData.keepMaterial) return;
    function apply(key, original) {
      if (original?.isMeshBasicMaterial) return original;
      const zone = meshZone(mesh, key);
      const finish = zone && finishesFor(zone)[study.zones[zone]];
      if (!finish) return original;
      if (!materials.has(zone)) materials.set(zone, surface(finish, zone, study));
      return materials.get(zone);
    }
    const original = mesh.material;
    const finishes = mesh.userData.finishes;
    const styled = finishes ? finishes.map((key, i) => apply(key, original[i])) : apply(mesh.userData.finish, original);
    if (styled === original) return;
    originals.set(mesh, original);
    mesh.material = styled;
  });
  assignments.set(model, { originals, materials });
}

export function clearMaterialStudy(model) {
  const assignment = assignments.get(model);
  if (!assignment) return;
  for (const [mesh, material] of assignment.originals) mesh.material = material;
  for (const material of assignment.materials.values()) material.dispose();
  assignments.delete(model);
}
