import { approachSettings, bridgeLayouts, bridgePlans, courtyardPrograms, entranceForms, entranceOptions, linkForms, linkLabels,
  networkColour, routeForms, routeLandings, routePatterns, routeUseFor, routeUses, shapeSettings,
  showShapeSetting, sites, skySettings, terraceDoorTypes, tiers, towerPrograms } from './connections.js';
import { surveyedSites } from './site-survey.js';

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
        caption.textContent = settings.mode === 'off' ? ''
          : 'The deck and roof align with the tower floor plates. The structural form shapes the soffit and edge framing.';
        caption.hidden = !caption.textContent;
        if (settings.mode === 'off') return;
        fields.append(selectField(`${key}-plan`, 'Span in plan', bridgePlans, settings.plan ?? 'bow', (value) => {
          settings.plan = value;
          populate();
          fields.querySelector(`#${key}-plan`).focus();
          changed(true);
        }));
        if (key === 'sky') fields.append(selectField('sky-layout', 'Bridge layout', bridgeLayouts, settings.layout, (value) => {
          settings.layout = value;
          changed(true);
        }));
        const controls = key === 'sky' ? [...skySettings, ...shapeSettings] : shapeSettings;
        for (const spec of controls) {
          const [property] = spec;
          if (property === 'sweep' && settings.plan === 'straight') continue;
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
    const wrapFit = document.createElement('p');
    wrapFit.id = 'courtyard-wrap-fit';
    wrapFit.className = 'inspector-help';
    wrapFit.hidden = true;
    courtyard.fields.append(
      selectField('courtyard-use', 'Courtyard use', courtyardPrograms, programme.use, (use) => {
        programme.use = use;
        changed(true);
      }),
      slider('courtyard', ['area', 'Activity area', 25, 100, '%'], programme, () => changed(false)),
      slider('courtyard', ['atriumOpening', 'Atrium opening at the lowest terrace', 0, 100, '%'], iteration.params, () => changed(false)),
      slider('courtyard', ['atriumSpread', 'Widen the opening on upper terraces', 0, 100, '%'], iteration.params, () => changed(false)),
      slider('courtyard', ['podiumCut', 'Open the podium wrap', 0, 65, '%'], iteration.params, () => changed(false)),
      slider('courtyard', ['cutBearing', 'Opening direction', -180, 180, '°'], iteration.params, () => changed(false)),
      wrapFit,
      selectField('terrace-door', 'Tower entrances from terraces', terraceDoorTypes, iteration.params.terraceDoor, (value) => {
        iteration.params.terraceDoor = value;
        changed(true);
      }),
    );
    panels.push(courtyard.panel);
    replacePanels(towerHost, panels);
  } else {
    towerHost.replaceChildren();
  }

  const site = sites[iteration.site];
  document.querySelector('#site-name').textContent = site.name;
  const panels = Object.entries(iteration.routes).map(([key, settings]) => {
    const { panel, fields } = inspector(`route-${key}`, `${tiers[key].label} network`, `${site.traces[key].label} · Fixed site-network tie-in`,
      networkColour(iteration.form.palette, key));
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
      fields.append(select('landing', 'Where it meets', iteration.preset === 'imported'
        ? { auto: routeLandings.auto, interior: routeLandings.interior, ground: routeLandings.ground } : routeLandings));
      fields.append(select('use', 'Path use', routeUses));
      const compatible = entranceOptions(settings.landing, routeUseFor(iteration.preset, key, settings), settings.width);
      const shown = Object.fromEntries(['auto', ...compatible, 'plain'].map((family) => [family, entranceForms[family]]));
      if (!Object.hasOwn(shown, settings.entrance)) shown[settings.entrance] = entranceForms[settings.entrance] + ' · fit dependent';
      fields.append(select('entrance', 'Entrance form', shown));
      if (settings.entrance !== 'plain') fields.append(slider(prefix, ['variation', 'Entrance variation', 0, 12, ''], settings, () => changed(false)));
      fields.append(slider(prefix, ['furnishings', 'Terraces and furnishings', 0, 100, '%'], settings, () => changed(false)));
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

  const survey = surveyedSites[plan.district];
  if (survey) paintDeckPlan(context, survey, plan.palette, pixel);
  if (plan.courtyard) {
    const { x, z, width, depth, use, ring } = plan.courtyard;
    const fills = { terrace: '#d9c8af', pool: '#84b8c0', rink: '#c4e0e6', garden: '#9eaa8d', maze: '#9eaa8d' };
    context.fillStyle = fills[use];
    context.beginPath();
    if (ring) {
      ring.forEach((q, i) => i ? context.lineTo(...pixel(q)) : context.moveTo(...pixel(q)));
      context.closePath();
    } else context.ellipse(...pixel([x, z]), width * scale / 2, depth * scale / 2, 0, 0, Math.PI * 2);
    context.fill();
  }
  for (const { tier, points, mode, landing, pavement } of plan.paths) {
    const colour = networkColour(plan.palette, tier);
    context.strokeStyle = colour;
    context.fillStyle = colour;
    context.globalAlpha = mode === 'off' ? .45 : 1;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.lineWidth = { high: 7, moderate: 5, low: 3.5 }[tier];
    context.setLineDash(mode === 'off' ? [5, 5] : []);
    context.beginPath();
    if (pavement?.length) {
      for (const piece of pavement) {
        for (const ring of piece) {
          ring.forEach((q, i) => i ? context.lineTo(...pixel(q)) : context.moveTo(...pixel(q)));
          context.closePath();
        }
      }
      context.fill('evenodd');
    } else {
      points.forEach((q, i) => i ? context.lineTo(...pixel(q)) : context.moveTo(...pixel(q)));
      context.stroke();
    }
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

export function paintDeckPlan(context, survey, palette, project, shift = [0, 0]) {
  for (const tier of ['low', 'moderate', 'high']) {
    const { positions, indices } = survey.tiers[tier].mesh;
    context.fillStyle = networkColour(palette, tier);
    context.beginPath();
    for (let i = 0; i < indices.length; i += 3) {
      for (let j = 0; j < 3; j += 1) {
        const k = indices[i + j] * 3;
        const p = project([positions[k] + shift[0], positions[k + 2] + shift[1]]);
        if (j === 0) context.moveTo(...p);
        else context.lineTo(...p);
      }
      context.closePath();
    }
    context.fill();
  }
}
