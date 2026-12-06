import { surveyedSites } from './site-survey.js';

export function surveyFor(preset) {
  return surveyedSites[preset];
}

function inside(point, polygon, setback) {
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const distance = (dx * (point[1] - a[1]) - dz * (point[0] - a[0])) / Math.hypot(dx, dz);
    if (distance < setback) return false;
  }
  return true;
}

export function fitParcel(preset, width, depth) {
  const survey = surveyedSites[preset];
  if (!survey) return { width, depth, angle: 0, limiting: false };
  const angle = survey.angle;
  const radius = preset === 'arena' ? 1.02 : preset === 'tower' ? 1.045 : 1.10;
  const samples = Array.from({ length: 48 }, (_, i) => {
    const theta = i / 48 * Math.PI * 2;
    const x = Math.cos(theta) * width * .5 * radius;
    const z = Math.sin(theta) * depth * .5 * radius;
    return [x * Math.cos(angle) - z * Math.sin(angle), x * Math.sin(angle) + z * Math.cos(angle)];
  });
  let lo = 0;
  let hi = 1;
  const setback = preset === 'arena' ? 3 : 2.5;
  for (let i = 0; i < 19; i += 1) {
    const scale = (lo + hi) * .5;
    if (samples.every(([x, z]) => inside([x * scale, z * scale], survey.polygon, setback))) lo = scale;
    else hi = scale;
  }
  const scale = lo > .999 ? 1 : lo;
  return { width: width * scale, depth: depth * scale, angle, limiting: scale < 1, setback, parcel: survey.gross };
}

export function surveyedGrade(survey, x, z) {
  if (!survey) return -.75;
  const { extent, n, levels } = survey.terrain;
  const clamp = (index) => Math.min(n - 1.00001, Math.max(0, index));
  const a = clamp((x / extent + 1) * (n - 1) / 2);
  const b = clamp((z / extent + 1) * (n - 1) / 2);
  const i = Math.floor(a);
  const j = Math.floor(b);
  const u = a - i;
  const v = b - j;
  return (levels[i * n + j] * (1 - v) + levels[i * n + j + 1] * v) * (1 - u) +
    (levels[(i + 1) * n + j] * (1 - v) + levels[(i + 1) * n + j + 1] * v) * u;
}
