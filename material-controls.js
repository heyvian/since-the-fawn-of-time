import { currentMaterialStudy, defaultMaterialStudy, finishCatalog, finishesFor, palettes, zones } from './materials.js';

function choice(labelText, name, choices, value, changed) {
  const wrapper = document.createElement('label');
  wrapper.className = 'form-field';
  wrapper.append(labelText);
  const select = document.createElement('select');
  select.id = name;
  for (const [key, label] of choices) select.add(new Option(label, key));
  select.value = value;
  select.onchange = () => changed(select.value);
  wrapper.append(select);
  return wrapper;
}

export function renderMaterialControls(host, iteration, slider, update, newId) {
  const study = currentMaterialStudy(iteration);
  host.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = 'FINISH SCHEMES';
  host.append(heading, choice('Current study', 'material-study', iteration.materialStudies.map(({ id, name }) => [id, name]), study.id, (value) => {
    iteration.activeMaterial = value;
    update();
    host.querySelector('#material-study').focus();
  }));

  const actions = document.createElement('div');
  actions.className = 'finish-actions';
  const add = document.createElement('button');
  add.className = 'button button-outline';
  add.type = 'button';
  add.textContent = 'New study';
  add.disabled = iteration.materialStudies.length >= 12;
  add.onclick = () => {
    const next = { ...structuredClone(study), id: newId(), name: `Finish study ${iteration.materialStudies.length + 1}` };
    iteration.materialStudies.push(next);
    iteration.activeMaterial = next.id;
    update();
    host.querySelector('#material-study-name').select();
  };
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'text-button';
  reset.textContent = 'Reset finishes';
  reset.onclick = () => {
    const fresh = defaultMaterialStudy(iteration.preset);
    study.zones = { ...palettes[study.palette].zones };
    study.weathering = fresh.weathering;
    study.grain = fresh.grain;
    update();
    host.querySelector('#material-study-name').focus();
  };
  actions.append(add, reset);
  host.append(actions);
  const rename = document.createElement('label');
  rename.className = 'form-field';
  rename.append('Study name');
  const nameInput = document.createElement('input');
  nameInput.id = 'material-study-name';
  nameInput.value = study.name;
  nameInput.maxLength = 60;
  rename.append(nameInput);
  nameInput.addEventListener('change', () => {
    study.name = nameInput.value.trim() || study.name;
    nameInput.value = study.name;
    host.querySelector('#material-study').selectedOptions[0].textContent = study.name;
    update(false);
  });
  host.append(rename, choice('Research palette', 'material-palette', Object.entries(palettes).map(([key, { label }]) => [key, label]), study.palette, (value) => {
    study.palette = value;
    study.zones = { ...palettes[value].zones };
    update();
    host.querySelector('#material-palette').focus();
  }));
  const note = document.createElement('p');
  note.className = 'inspector-help';
  note.textContent = palettes[study.palette].note;
  host.append(note);
  for (const [key, label] of Object.entries(zones)) {
    const row = choice(label, `finish-${key}`, Object.entries(finishesFor(key)).map(([id, finish]) => [id, finish.label]), study.zones[key], (value) => {
      study.zones[key] = value;
      swatch.style.background = finishCatalog[value].color;
      update(false);
    });
    row.classList.add('finish-row');
    const swatch = document.createElement('span');
    swatch.className = 'finish-chip';
    swatch.style.background = finishCatalog[study.zones[key]].color;
    swatch.setAttribute('aria-hidden', 'true');
    row.insertBefore(swatch, row.querySelector('select'));
    host.append(row);
  }
  host.append(
    slider('finish', ['weathering', 'Weathering and contact wear', 0, 100, '%'], study, () => update(false)),
    slider('finish', ['grain', 'Surface texture', 0, 100, '%'], study, () => update(false)),
  );
}
