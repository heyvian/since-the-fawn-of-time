import { surveyedSites } from './site-survey.js';

export function surveyFor(preset) {
  return surveyedSites[preset];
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
