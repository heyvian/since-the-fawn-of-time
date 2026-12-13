export const floorLayouts = {
  envelope: 'Follow the envelope', terraces: 'Alternating terrace setbacks',
  atrium: 'Internal atrium', courts: 'Open-sided courts',
};
export const coreLayouts = { auto: 'One per wing', central: 'Central', edge: 'Along an edge', paired: 'Paired cores', none: 'No cores' };
export const programmeTypes = {
  auto: 'From building type or layer names', mixed: 'Mixed-use tower', residential: 'Residential',
  casino: 'Casino', arena: 'Arena', culture: 'Cultural centre',
};
export const sourceAxes = { auto: 'As exported', y: 'Y up', z: 'Z up' };
export const sourceUnits = { m: 'Metres', cm: 'Centimetres', mm: 'Millimetres', ft: 'Feet', in: 'Inches' };
export const metresPerUnit = { m: 1, cm: .01, mm: .001, ft: .3048, in: .0254 };
export const floorDefaults = () => ({
  height: 0, datum: 0, setback: .25, layout: 'envelope', cores: 'auto', variant: 1,
  display: 'stack', level: 0, shell: 'ghost', programme: 'auto', density: 55,
});
