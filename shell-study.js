export const shellProfiles = {
  follow: 'Follow the form language', vault: 'Continuous vault', fold: 'Folded plate', rib: 'Ribbed shell',
};

export const shellDefaults = { shellProfile: 'follow', shellRise: 50, shellGauge: 24 };
export const shellSliders = [
  ['shellRise', 'Shell curvature and folds', 0, 100, '%'],
  ['shellGauge', 'Shell skin thickness', 12, 64, 'cm'],
];
export const shellDescriptions = {
  tower: 'Podium shells thicken over their bearings. The curved gallery edges transfer into adjacent floors. The tower keeps level slabs under its folded envelope.',
  casino: 'The stacked rings carry an annular roof shell. The enclosed gallery tapers toward its bearings and leaves the lower passage open.',
  arena: 'The saddle roof meets the scalloped skirt. The arch springs land between the carved public passages.',
  custom: 'The façade meets a shell plinth scribed to the site. The solid floor plates carry the glazed and opaque skin.',
};

export function shellFor(params) {
  const { shellProfile, shellRise, shellGauge, language } = { ...shellDefaults, ...params };
  const profile = shellProfile === 'follow' ? { folded: 'fold', porous: 'rib' }[language] ?? 'vault' : shellProfile;
  return { profile, rise: .42 + shellRise / 100 * 1.16, gauge: shellGauge / 100 };
}

export function shellArch(shell, offset) {
  const across = Math.abs(offset);
  if (shell.profile === 'fold') return 1 - across;
  const vault = 1 - across * across;
  return shell.profile === 'rib' ? vault * (.88 + .12 * Math.cos(across * Math.PI * 6)) : vault;
}
