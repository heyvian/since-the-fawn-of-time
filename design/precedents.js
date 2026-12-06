export const precedents = {
  peak: {
    name: 'The Peak and Vitra Fire Station',
    credit: 'Zaha Hadid · early work',
    url: 'https://www.pritzkerprize.com/laureates/2004',
    study: 'Projected lines, oblique cuts and pieces read as forces extending through the site. The folded studies use planted blades and interrupted edges.',
  },
  oneNorth: {
    name: 'One North masterplan',
    credit: 'Zaha Hadid Architects · 2001',
    url: 'https://www.zaha-hadid.com/masterplans/one-north-masterplan/',
    study: 'The same direction informs movement and built edges. The approach solves against parcel and structure instead of applying an independent graphic curve.',
  },
  heydar: {
    name: 'Heydar Aliyev Centre',
    credit: 'Zaha Hadid Architects · 2012',
    url: 'https://www.zaha-hadid.com/architecture/heydar-aliyev-centre/',
    study: 'Plaza, threshold and envelope are understood as related surfaces. The ground ribbons peel up toward occupied levels.',
  },
  bridge: {
    name: 'Sheikh Zayed Bridge',
    credit: 'Zaha Hadid Architects · 2010',
    url: 'https://www.zaha-hadid.com/architecture/sheikh-zayed-bridge/',
    study: 'A structural spine changes its position and depth along the crossing. The walking grade and sculptural section have separate jobs.',
  },
  leeza: {
    name: 'Leeza SOHO',
    credit: 'Zaha Hadid Architects · 2019',
    url: 'https://www.zaha-hadid.com/architecture/leeza-soho/',
    study: 'The void, floor levels and crossing positions are solved together. Sky galleries start as widened tower perimeters and turn across the void.',
  },
  opera: {
    name: 'Guangzhou Opera House',
    credit: 'Zaha Hadid Architects · 2010',
    url: 'https://www.zaha-hadid.com/architecture/guangzhou-opera-house/',
    study: 'Different volumes flank a shared public cut. The cultural centre and gaming hall keep distinct shapes and share a sheltered street.',
  },
  stadium: {
    name: 'Al Janoub Stadium',
    credit: 'Zaha Hadid Architects · 2019',
    url: 'https://www.zaha-hadid.com/architecture/al-wakrah-stadium/',
    study: 'Pleats, rim geometry and environmental enclosure contribute to one canopy. The arena studies couple roof sweep to field opening and concourse height.',
  },
  chengdu: {
    name: 'Chengdu Science Fiction Museum',
    credit: 'Zaha Hadid Architects · 2023',
    url: 'https://www.zaha-hadid.com/architecture/chengdu-science-fiction-museum/',
    study: 'Several routes converge through a recognizable system of covered and open thresholds. Roof lobes mark distinct programme nodes.',
  },
  antwerp: {
    name: 'Port House',
    credit: 'Zaha Hadid Architects · 2016',
    url: 'https://www.zaha-hadid.com/architecture/port-house/',
    study: 'Facets can express a specific trajectory, with a clear old-to-new transition and supports that have distinct positions.',
  },
  eight: {
    name: '8 House',
    credit: 'BIG · 2010',
    url: 'https://www.archdaily.com/83307/8-house-big',
    study: 'An inhabited route links different programmes as it rises. The tower uses the principle in its public balconies and market terrace.',
  },
};

export const languages = {
  folded: { label: 'Oblique plates', note: 'Sheared plans, folded cuts and deliberately visible seams.', sources: ['peak', 'antwerp'], exponent: .43, faceting: 1, fold: 1 },
  ribbon: { label: 'Continuous ribbons', note: 'The ground, shell and crossings follow continuous curves.', sources: ['heydar', 'bridge', 'leeza'], exponent: .83, faceting: 0, fold: .35 },
  porous: { label: 'Porous shell', note: 'Connected surfaces open selectively around programme, daylight and movement.', sources: ['oneNorth', 'chengdu', 'opera'], exponent: .72, faceting: .18, fold: .65 },
};
