import { tiers } from './connections.js';

export const crossingTypes = { original: 'As designed', elevated: 'Elevated deck', tunnel: 'Recessed tunnel' };
export const structuralSystems = {
  frame: 'Shell and perimeter bearings', core: 'Shell with cores and perimeter bearings', off: 'Hide supplemental building frame',
};
export const buildDefaults = () => ({
  span: 12, depth: 70, headroom: 32, cover: 13, system: 'frame', column: 90,
  crossings: Object.fromEntries(Object.keys(tiers).map((key) => [key, 'original'])),
});
