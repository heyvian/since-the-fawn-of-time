import { coreLayouts, floorLayouts, programmeTypes } from './floor-study.js';
import { metres } from './design/floor-sections.js';

const number = (value) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);

function field(label, id, control) {
  const wrapper = document.createElement('label');
  wrapper.className = 'form-field';
  wrapper.textContent = label;
  control.id = id;
  wrapper.append(control);
  return wrapper;
}

function choose(label, key, options, selected, update) {
  const control = document.createElement('select');
  for (const [value, text] of Object.entries(options)) control.add(new Option(text, value));
  control.value = selected;
  control.onchange = () => update(key, control.value);
  return field(label, 'floor-' + key, control);
}

function numeric(label, key, value, min, max, step, update) {
  const input = document.createElement('input');
  input.type = 'number';
  Object.assign(input, { min, max, step, value });
  input.onchange = () => {
    if (input.validity.valid && input.value !== '') update(key, Object.is(input.valueAsNumber, -0) ? 0 : input.valueAsNumber);
    else {
      input.reportValidity();
      input.value = value;
    }
  };
  return field(label, 'floor-' + key, input);
}

function button(text, click) {
  const control = document.createElement('button');
  control.className = 'button button-outline';
  control.type = 'button';
  control.textContent = text;
  control.onclick = click;
  return control;
}

export function renderFloorControls(host, settings, mode, report, update) {
  host.replaceChildren();
  const form = document.createElement('div');
  form.className = 'floor-settings';
  const height = numeric('Floor-to-floor height (m)', 'height', settings.height || report?.height || 3.6, 2, 12, .05, update);
  // Detected dimensions can be more precise than the field step.
  height.querySelector('input').step = 'any';
  const automatic = button('Use automatic height', () => update('height', 0));
  automatic.disabled = settings.height === 0;
  const status = document.createElement('p');
  status.className = 'inspector-help';
  status.textContent = report ? `${report.method} · ${number(report.height)} m` : 'Reading building geometry…';
  form.append(height, automatic, status,
    numeric('First floor offset (m)', 'datum', settings.datum, -8, 8, .05, update),
    choose('Plate layout', 'layout', floorLayouts, settings.layout, update),
    numeric('Perimeter setback (m)', 'setback', settings.setback, 0, 4, .05, update),
    choose('Core layout', 'cores', coreLayouts, settings.cores, update),
    numeric('Option', 'variant', settings.variant, 1, 1000, 1, update),
    choose('3D display', 'display', { stack: 'All floors', level: 'Selected floor' }, settings.display, update),
    choose('Source massing', 'shell', { ghost: 'Ghosted', hidden: 'Hidden' }, settings.shell, update));
  if (mode === 'programme') form.append(
    choose('Building programme', 'programme', programmeTypes, settings.programme, update),
    numeric('Programme density (%)', 'density', settings.density, 0, 100, 1, update));
  const readout = document.createElement('section');
  readout.id = 'floor-readout';
  readout.className = 'floor-readout';
  host.append(readout, form);
  renderFloorReadout(readout, report, update);
}

export function renderFloorReadout(host, report, update) {
  host.replaceChildren();
  if (!report) return;
  const { plans, focus, source } = report;
  const status = document.createElement('p');
  status.className = 'inspector-help';
  status.setAttribute('role', 'status');
  if (!focus) {
    status.textContent = 'No usable closed plate was found. Check the model’s up axis, units, first floor offset, and perimeter setback.';
    host.append(status);
    return;
  }
  const level = document.createElement('select');
  for (const plan of plans) level.add(new Option(
    `Level ${plan.index + 1} · ${number(plan.y - report.origin)} m${plan.transfer ? ' · Transfer' : ''}`, plan.index));
  level.value = focus.index;
  level.onchange = () => update('level', Number(level.value));
  host.append(field('Explore a floor', 'floor-level', level));
  status.textContent = `${plans.length} floors · ${report.largest} ${report.largest === 1 ? 'wing' : 'wings'} at widest split · ${plans.filter(({ transfer }) => transfer).length} possible transfer levels`;
  host.append(status);
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 328;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Concept floor plan for level ${focus.index + 1}`);
  host.append(canvas);
  drawPlan(canvas, focus);
  const description = document.createElement('p');
  description.className = 'inspector-help';
  description.textContent = `${number(focus.area)} m² · ${focus.cores.length} ${focus.cores.length === 1 ? 'core' : 'cores'}${focus.programme ? ` · ${focus.programme.name}` : ''}`;
  host.append(description);
  if (focus.programme?.objects.length) {
    const items = Object.entries(focus.programme.objects.reduce((counts, { name }) => {
      counts[name] = (counts[name] ?? 0) + 1;
      return counts;
    }, {}));
    const list = document.createElement('p');
    list.className = 'inspector-help';
    list.textContent = items.map(([label, count]) => `${count} × ${label}`).join(' · ');
    host.append(list);
  }
  if (source.length) {
    const named = document.createElement('details');
    named.className = 'inspector-item';
    const title = document.createElement('summary');
    title.textContent = 'OBJ object and group cues';
    const entries = document.createElement('ul');
    const labels = [...new Set(source.map(({ labels, role }) => `${labels.join(' / ')} · ${role}`))];
    for (const label of labels.slice(0, 14)) {
      const item = document.createElement('li');
      item.textContent = label;
      entries.append(item);
    }
    named.append(title, entries);
    host.append(named);
  }
  if (report.open || report.limited) {
    const note = document.createElement('p');
    note.className = 'inspector-help';
    note.textContent = [report.open ? 'Open section edges were skipped.' : '', report.limited ? 'Displaying the first 120 storeys.' : ''].filter(Boolean).join(' ');
    host.append(note);
  }
}

function drawPlan(canvas, floor) {
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  const [minX, minZ, maxX, maxZ] = floor.plates.flatMap(({ outer }) => outer.map(metres)).reduce(
    ([a, b, c, d], [x, z]) => [Math.min(a, x), Math.min(b, z), Math.max(c, x), Math.max(d, z)],
    [Infinity, Infinity, -Infinity, -Infinity]);
  const scale = Math.min((width - 50) / (maxX - minX), (height - 58) / (maxZ - minZ));
  const x = (value) => width / 2 + (value - (minX + maxX) / 2) * scale;
  const z = (value) => height / 2 + (value - (minZ + maxZ) / 2) * scale - 8;
  context.fillStyle = '#f6f2e8';
  context.fillRect(0, 0, width, height);
  for (const { outer, holes } of floor.plates) {
    context.beginPath();
    for (const ring of [outer, ...holes]) {
      for (const [i, [u, v]] of ring.map(metres).entries()) context[i ? 'lineTo' : 'moveTo'](x(u), z(v));
      context.closePath();
    }
    context.fillStyle = '#dfd2b9';
    context.strokeStyle = '#625548';
    context.lineWidth = 1.3;
    context.fill('evenodd');
    context.stroke();
  }
  const blocks = (items, color) => {
    for (const item of items) {
      context.fillStyle = color ?? ({ path: '#ae9777', green: '#8a9a7e', shade: '#8a9998' }[item.finish] ?? '#777');
      context.fillRect(x(item.x - item.w / 2), z(item.z - item.d / 2), item.w * scale, item.d * scale);
    }
  };
  blocks(floor.programme?.objects ?? []);
  blocks(floor.cores, '#723c4b');
  const length = [1, 2, 5, 10, 20, 50, 100].find((length) => length * scale > 40) ?? 100;
  context.fillStyle = '#55483a';
  context.fillRect(20, height - 27, length * scale, 2);
  context.font = '16px system-ui';
  context.fillText(length + ' m', 20, height - 11);
  context.fillStyle = '#723c4b';
  context.fillRect(width - 78, height - 29, 12, 12);
  context.fillText('Core', width - 59, height - 18);
}
