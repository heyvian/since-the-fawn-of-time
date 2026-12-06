import { precedents } from './precedents.js';
import { towerStudyDefaults } from '../connections.js';
import { shellDefaults } from '../shell-study.js';

const originals = { ...shellDefaults, fluidity: 78, ground: 32, lean: 57, twist: 52, lobe: 48, flare: 52, fabrication: 45 };
export const presets = {
  tower: {
    name: 'Mixed-Use High-Rise', caption: 'Adaptation / Flow', icon: 'tower', ground: 'landform',
    note: 'Two chamfered blades rise from the layered public podium. Upper approaches join occupied terraces, and the lower route reaches the courtyard and separate residential address. Studio III sheets 5 and 17.',
    defaults: { ...originals, ...towerStudyDefaults, width: 82, depth: 60, height: 106, gesture: 56, towerPitch: 37, podiumLevels: 2,
      language: 'ribbon', scenario: 'market', sanctuary: 'sheltered', gap: 46, asymmetry: 46, rooms: 5, recess: 42 },
  },
  casino: {
    name: 'Cultural Centre / Casino', caption: 'Encounter / Extend', icon: 'casino', ground: 'through',
    note: 'Stacked cultural rings face a low casino bowl across the lower public passage. An enclosed gallery and a separate roof walk extend the two envelopes. Studio III sheets 6 and 16.',
    defaults: { ...originals, width: 124, depth: 70, height: 31, gesture: 73, civicPitch: 42,
      language: 'porous', scenario: 'exhibition', sanctuary: 'sheltered', gap: 55, asymmetry: 70, overlook: 62, recess: 53 },
  },
  arena: {
    name: 'Stadium / Arena', caption: 'Threshold / Carve', icon: 'arena', ground: 'cut',
    note: 'The saddle rim follows the Studio III arena model. An arched, perforated skirt marks the public underpass and multiple entrances. Studio III sheets 7 and 15.',
    defaults: { ...originals, width: 129, depth: 106, height: 27, gesture: 57, aperture: 57, rows: 14, rowPitch: 82,
      language: 'ribbon', scenario: 'event', sanctuary: 'vented', meeting: 70, recess: 64, passage: 5 },
  },
};
export const customForm = {
  name: 'Custom massing', caption: 'Other', icon: 'cube', ground: 'landform',
  defaults: { ...originals, width: 68, depth: 50, height: 32, gesture: 40, language: 'ribbon', sanctuary: 'sheltered', scenario: 'open' },
};
export const formDetails = (type) => type === 'custom' ? customForm : presets[type];
export const importedDefaults = { width: 100, depth: 100, height: 100, gesture: 0, ground: 32, lean: 0, fabrication: 45 };
const shaping = [
  ['lean', 'Directional lean / shear', 0, 100, '%'],
  ['twist', 'Rotation through height', 0, 100, '%'],
  ['lobe', 'Curvature and lobes', 0, 100, '%'],
  ['flare', 'Envelope to ground flare', 0, 100, '%'],
  ['fabrication', 'Panel module width', 0, 100, '%'],
];

export const parameterSpecs = {
  arena: [
    ['width', 'Target width', 70, 175, 'm'], ['depth', 'Target depth', 55, 145, 'm'],
    ['height', 'Canopy height', 14, 51, 'm'], ['gesture', 'Crest sweep', 0, 100, '%'],
    ['aperture', 'Facade openness', 0, 100, '%'], ['rows', 'Requested seating rows', 6, 27, ''],
    ['rowPitch', 'Seating row depth', 68, 110, 'cm'], ...shaping,
  ],
  casino: [
    ['width', 'Target district frontage', 65, 174, 'm'], ['depth', 'Target venue depth', 42, 114, 'm'],
    ['height', 'Highest roof', 18, 61, 'm'], ['gesture', 'Gallery perimeter sweep', 0, 100, '%'],
    ['gap', 'Public street breadth', 0, 100, '%'], ['asymmetry', 'Venue size contrast', 0, 100, '%'],
    ['civicPitch', 'Venue floor-to-floor', 36, 55, 'dm'], ...shaping,
  ],
  tower: [
    ['width', 'Target width', 40, 125, 'm'], ['depth', 'Target depth', 31, 88, 'm'],
    ['height', 'Tallest tower', 52, 192, 'm'], ['gesture', 'Façade seam travel', 0, 100, '%'],
    ['gap', 'Courtyard separation', 0, 100, '%'], ['asymmetry', 'Tower height contrast', 0, 100, '%'],
    ['towerPitch', 'Floor-to-floor', 31, 48, 'dm'], ['podiumLevels', 'Elevated terrace level', 1, 4, ''],
    ['towerLean', 'Tower lean · apart ↔ together', -12, 12, '°'],
    ['towerSpiral', 'Counter-rotation through height', -120, 120, '°'],
    ['towerSlump', 'Slump and lower-body spread', 0, 100, '%'],
    ['contextEcho', 'Echoes of the arena and casino', 0, 100, '%'], ...shaping,
  ],
  custom: [
    ['width', 'Target width', 20, 125, 'm'], ['depth', 'Target depth', 15, 88, 'm'],
    ['height', 'Overall height', 9, 118, 'm'], ['gesture', 'Facade seam travel', 0, 100, '%'], ...shaping,
  ],
  imported: [
    ['width', 'Width scale', 35, 200, '%'], ['depth', 'Depth scale', 35, 200, '%'],
    ['height', 'Height scale', 35, 240, '%'], ['gesture', 'Rotation', -180, 180, '°'],
  ],
};

export const critique = {
  tower: {
    heading: 'What can occupants change over time?',
    choices: { market: 'Market day', workshop: 'Open workshops', closed: 'Closed rooms, open terrace' },
    settings: [['rooms', 'Reconfigurable bays', 2, 8, ''], ['recess', 'Lobby setback', 0, 100, '%']],
    source: 'leeza',
  },
  casino: {
    heading: 'What makes a passerby choose to join?',
    choices: { exhibition: 'Public exhibition', festival: 'Cultural event', quiet: 'Everyday crossing' },
    settings: [['overlook', 'Exhibition overlook width', 0, 100, '%'], ['recess', 'Controlled door setback', 0, 100, '%']],
    source: 'opera',
  },
  arena: {
    heading: 'How far am I welcome to go?',
    choices: { event: 'Sold-out event', everyday: 'Quiet weekday' },
    settings: [['meeting', 'Sheltered meeting space', 0, 100, '%'], ['recess', 'Ticket threshold setback', 0, 100, '%'],
      ['passage', 'Clear public passage', 3, 9, 'm']],
    source: 'stadium',
  },
};

export const grounding = {
  arena: { landform: 'Level forecourt', cut: 'Recessed programme entry', lift: 'Raised event threshold', through: 'Continuous public edge' },
  casino: { landform: 'Level public court', cut: 'Recessed exhibition approach', lift: 'Raised exhibition landing', through: 'Public street between halls' },
  tower: { landform: 'Terrace from site grade', cut: 'Sheltered lower court', lift: 'Elevated public address', through: 'Open passage at the base' },
  custom: { landform: 'Level apron', cut: 'Recessed court', lift: 'Raised platform', through: 'Open forecourt' },
  imported: { landform: 'Level apron', cut: 'Recessed court', lift: 'Raised platform', through: 'Open forecourt' },
};

export const entryView = {
  arena: ['At the public / ticket split', 'The cleared route, waiting place and ticket door remain distinct.'],
  casino: ['At the exhibition overlook', 'A visitor sees the installation, the stair and the separate casino threshold.'],
  tower: ['On the elevated public terrace', 'Adaptable bays, the onward walk and the residential lobby remain legible.'],
};
export const critiqueSources = [
  { name: 'Alicia Nahmad Vazquez · UCalgary profile', url: 'https://profiles.ucalgary.ca/alicia-nahmad-vazquez' },
  { name: 'Alicia Nahmad Vazquez · Avenue Calgary', url: 'https://www.avenuecalgary.com/top-40-under-40/2021/alicia-nahmad-vazquez/' },
  precedents.chengdu,
  precedents.eight,
];
