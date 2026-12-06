import { approachSettings, courtyardPrograms, linkForms, linkLabels, routeForms, routePatterns, shapeSettings,
  showShapeSetting, sites, skySettings, tiers, towerPrograms } from './connections.js';

function selectField(id, name, choices, value, onChange) {
  const row = document.createElement('div');
  row.className = 'parameter ground-select';
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = name;
  const input = document.createElement('select');
  input.id = id;
  for (const [key, text] of Object.entries(choices)) input.add(new Option(text, key));
  input.value = value;
  input.onchange = () => onChange(input.value);
  row.append(label, input);
  return row;
}

function inspector(prefix, title, detail, color) {
  const panel = document.createElement('details');
  panel.className = 'inspector-item';
  panel.dataset.inspector = prefix;
  const summary = document.createElement('summary');
  if (color) {
    const swatch = document.createElement('span');
    swatch.className = 'tier-swatch';
    swatch.style.background = color;
    summary.append(swatch);
  }
  summary.append(title);
  const caption = document.createElement('p');
  caption.className = 'inspector-help';
  caption.textContent = detail;
  const fields = document.createElement('div');
  panel.append(summary, caption, fields);
  caption.hidden = !detail;
  return { panel, fields, caption };
}

function replacePanels(host, panels) {
  const open = new Set([...host.querySelectorAll('details[open]')].map((panel) => panel.dataset.inspector));
  host.replaceChildren(...panels);
  for (const panel of panels) panel.open = open.has(panel.dataset.inspector);
}

export function renderConnectionControls(iteration, slider, changed) {
  const tower = document.querySelector('#tower-connections');
  const towerHost = document.querySelector('#tower-controls');
  tower.hidden = iteration.preset !== 'tower';
  if (!tower.hidden) {
    const panels = Object.entries(iteration.connections).map(([key, settings]) => {
      const { panel, fields, caption } = inspector(key, linkLabels[key]);
      function populate() {
        const form = selectField(`${key}-form`, 'Structural form', linkForms, settings.mode, (value) => {
          settings.mode = value;
          populate();
          fields.firstElementChild.querySelector('select').focus();
          changed(true);
        });
        fields.replaceChildren(form);
        caption.textContent = settings.mode === 'shell' ? 'A curved section extruded along straight rulings.'
          : ['fabric', 'bubble'].includes(settings.mode) ? 'Anchored membrane relaxed under an adjustable pressure load.' : '';
        caption.hidden = !caption.textContent;
        if (settings.mode === 'off') return;
        const controls = key === 'sky' ? [...skySettings, ...shapeSettings] : shapeSettings;
        for (const spec of controls) {
          const [property] = spec;
          if (property === 'spacing' && settings.count < 2) continue;
          if (!showShapeSetting(settings.mode, property)) continue;
          fields.append(slider(key, spec, settings, (field) => {
            if (property === 'count') {
              field.onchange = () => {
                populate();
                fields.querySelector(`#${key}-count`).focus();
              };
            }
            changed(false);
          }));
        }
      }
      populate();
      return panel;
    });
    const courtyard = inspector('courtyard', 'Seasonal courtyard');
    const programme = iteration.courtyard;
    courtyard.fields.append(
      selectField('courtyard-use', 'Courtyard use', courtyardPrograms, programme.use, (use) => {
        programme.use = use;
        changed(true);
      }),
      slider('courtyard', ['area', 'Activity area', 25, 100, '%'], programme, () => changed(false)),
    );
    panels.push(courtyard.panel);
    replacePanels(towerHost, panels);
  } else {
    towerHost.replaceChildren();
  }

  const site = sites[iteration.site];
  document.querySelector('#site-name').textContent = site.name;
  const panels = Object.entries(iteration.routes).map(([key, settings]) => {
    const { panel, fields } = inspector(`route-${key}`, `${tiers[key].label} network`, `${site.traces[key].label} · Fixed site-network tie-in`, tiers[key].color);
    const prefix = `route-${key}`;
    function select(property, label, choices) {
      const id = `${prefix}-${property}`;
      return selectField(id, label, choices, settings[property], (value) => {
        settings[property] = value;
        populate();
        fields.querySelector(`#${id}`).focus();
        changed(true);
      });
    }
    function populate() {
      fields.replaceChildren(select('mode', 'Connection form', routeForms));
      if (settings.mode === 'off') return;
      fields.append(select('pattern', 'Path shape', routePatterns));
      if (iteration.preset === 'tower') fields.append(select('program', 'Destination', towerPrograms));
      const controls = settings.mode === 'fabric' ? [...approachSettings, ...shapeSettings.slice(2)] : approachSettings;
      for (const spec of controls) {
        if (spec[0] === 'turn' && !['wrap', 'spiral'].includes(settings.pattern)) continue;
        fields.append(slider(prefix, spec, settings, () => changed(false)));
      }
    }
    populate();
    return panel;
  });
  replacePanels(document.querySelector('#route-controls'), panels);
}

export function drawSitePlan(plan, canvas = document.querySelector('#site-plan'), annotated = false) {
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  if (!plan) return;
  const extents = plan.paths.flatMap(({ points }) => points);
  const scale = Math.min(
    (width - 52) / (2 * Math.max(plan.width * .59, ...extents.map(([x]) => Math.abs(x)))),
    (height - 43) / (2 * Math.max(plan.depth * .59, ...extents.map(([, z]) => Math.abs(z)))),
  );
  const pixel = ([x, z]) => [width / 2 + x * scale, height / 2 + z * scale];
  context.save();
  context.translate(width / 2, height / 2);
  context.fillStyle = '#e5ded1';
  context.strokeStyle = '#a99e90';
  context.setLineDash([6, 5]);
  const w = plan.width * scale * .80;
  const d = plan.depth * scale * .74;
  context.lineWidth = 1.75;
  context.beginPath();
  if (plan.parcels?.length) {
    for (const ring of plan.parcels) {
      for (const [i, [x, z]] of ring.entries()) {
        if (i === 0) context.moveTo(x * scale, z * scale);
        else context.lineTo(x * scale, z * scale);
      }
      context.closePath();
    }
  } else context.roundRect(-w / 2, -d / 2, w, d, Math.min(w, d) * .25);
  context.fill();
  context.stroke();
  context.restore();

  if (plan.courtyard) {
    const { x, z, width, depth, use } = plan.courtyard;
    const fills = { terrace: '#d9c8af', pool: '#84b8c0', rink: '#c4e0e6', garden: '#9eaa8d' };
    context.fillStyle = fills[use];
    context.beginPath();
    context.ellipse(...pixel([x, z]), width * scale / 2, depth * scale / 2, 0, 0, Math.PI * 2);
    context.fill();
  }
  for (const { tier, points, mode, landing } of plan.paths) {
    context.strokeStyle = tiers[tier].color;
    context.fillStyle = tiers[tier].color;
    context.globalAlpha = mode === 'off' ? .45 : 1;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.lineWidth = { high: 7, moderate: 5, low: 3.5 }[tier];
    context.setLineDash(mode === 'off' ? [5, 5] : []);
    context.beginPath();
    for (const [i, point] of points.entries()) {
      if (i === 0) context.moveTo(...pixel(point));
      else context.lineTo(...pixel(point));
    }
    context.stroke();
    if (mode === 'off' || !landing || !points.length) continue;
    context.beginPath();
    context.arc(...pixel(landing), context.lineWidth + 1.5, 0, 2 * Math.PI);
    context.fill();
    if (annotated) {
      context.fillStyle = '#1c292b';
      context.font = 'bold 15px sans-serif';
      const [x, y] = pixel(points[0]);
      context.fillText({ high: 'H', moderate: 'M', low: 'L' }[tier], x + 8, y - 7);
    }
  }
  context.globalAlpha = 1;
}
