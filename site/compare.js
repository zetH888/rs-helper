'use strict';

const compareInputs = [get('nick-1'), get('nick-2'), get('nick-3')];
const precise = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
let slots = [];
let comparisonRequest;
let prefillFocus = false;

function navigate() {
  const comparing = location.hash === '#compare';
  document.body.classList.toggle('comparing', comparing);
  get('compare').hidden = !comparing;
  if (comparing) {
    (prefillFocus ? compareInputs[1] : get('compare-title')).focus();
    prefillFocus = false;
  } else if (location.hash === '#lookup') {
    openPlayerLookup();
  } else if (!get('profile').hidden) {
    historyView.render();
  }
}
window.addEventListener('hashchange', navigate);
get('profile-compare').addEventListener('click', () => {
  compareInputs[0].value = get('player').textContent;
  prefillFocus = true;
  location.hash = 'compare';
});
navigate();

function playerChoices(id, values, selected) {
  const options = values.map(([name, index]) => {
    const label = element('label');
    const input = element('input');
    input.type = 'radio';
    input.name = id;
    input.value = String(index);
    input.checked = index === selected;
    label.append(input, element('span', name));
    return label;
  });
  const group = get(id);
  (group.querySelector('.choice-items') ?? group).replaceChildren(...options);
}

function updateRival() {
  const reference = Number(choice('reference'));
  const previous = Number(choice('rival'));
  const rivals = slots.map((slot, index) => [slot.name, index]).filter(([, index]) => index !== reference);
  playerChoices('rival', rivals, rivals.some(([, index]) => index === previous) ? previous : rivals[0][1]);
  get('rival-control').hidden = slots.length < 3;
}

function makeTable(target, title, rows) {
  const reference = Number(choice('reference'));
  const rival = Number(choice('rival'));
  const columnClass = index => index === reference ? 'reference-column' :
    index === rival ? 'rival-column' : 'extra-column';
  const table = element('table', undefined, 'compare-table');
  table.setAttribute('aria-label', title);
  const header = table.createTHead().insertRow();
  header.append(element('th', title));
  slots.forEach((slot, index) => {
    const th = element('th', slot.name, columnClass(index));
    th.scope = 'col';
    if (index === reference) th.append(element('small', 'Punkt odniesienia', 'reference-label'));
    header.append(th);
  });
  header.firstElementChild.scope = 'col';
  const body = table.createTBody();
  for (const [label, columns] of rows) {
    const tr = body.insertRow();
    const th = element('th');
    th.scope = 'row';
    th.append(label);
    tr.append(th);
    columns.forEach((value, i) => {
      const td = tr.insertCell();
      td.className = columnClass(i);
      td.append(value);
    });
  }
  target.replaceChildren(table);
}

function signed(value) {
  return (value > 0 ? '+' : value < 0 ? '−' : '') + precise.format(Math.abs(value));
}

function measurement(slot, metric, name, view) {
  if (slot.loading) return { message: 'Pobieranie…' };
  if (!slot.player) return { message: view.days ? 'Brak danych historycznych' : 'Brak danych' };
  const end = measure(slot.player.current, metric, name, view.virtual);
  if (!view.days) return finite(end) ? { value: end } : { message: 'Brak danych' };
  if (finite(end)) {
    for (const row of slot.baselines) {
      const start = measure(row, metric, name, view.virtual);
      if (finite(start)) {
        slot.usedDates.add(row.at);
        return { value: Math.round((end - start) * 10) / 10, at: row.at };
      }
    }
  }
  return { message: 'Brak danych historycznych' };
}

function metricCells(metric, name, unit, view, bars = false) {
  const values = slots.map(slot => measurement(slot, metric, name, view));
  const baseline = values[view.reference].value;
  // Bars compare players within one row: the leader fills the bar, the rest scale to it.
  const best = Math.max(0, ...values.map(({ value }) => Number.isFinite(value) ? value : 0));
  return values.map(({ value, at, message }, i) => {
    const line = element('span', undefined, 'metric');
    if (message) {
      const placeholder = element('span', unit ? `${unit} —` : '—');
      placeholder.setAttribute('aria-hidden', 'true');
      line.title = message;
      line.append(placeholder, element('span', unit ? `${unit} · ${message}` : message, 'visually-hidden'));
      return line;
    }
    const amount = view.days ? signed(value) : precise.format(value);
    line.append(document.createTextNode(unit ? `${amount} ${unit}` : amount));
    const delta = Math.round((value - baseline) * 10) / 10;
    if (i !== view.reference && Number.isFinite(delta)) {
      const detail = delta === 0 ? '0 · remis' : signed(delta);
      const difference = element('small', detail, 'delta');
      difference.classList.add(delta > 0 ? 'positive' : delta < 0 ? 'negative' : 'tie');
      line.append(difference);
    }
    if (at) line.title = date.format(Date.parse(at)) + ' → ' + date.format(Date.parse(slots[i].player.current.at));
    if (bars && best > 0) {
      const bar = meter(Math.max(0, value) / best, 'meter compare-meter');
      if (value === best) bar.dataset.leader = '';
      line.append(bar);
    }
    return line;
  });
}

function renderMetrics() {
  const view = { days: Number(choice('period')), virtual: choice('level-mode') === 'virtual',
    reference: Number(choice('reference')) };
  get('period-note').hidden = !view.days;
  for (const slot of slots) {
    slot.baselines = view.days && slot.player ? periodReadings(slot.player, view.days) : [];
    slot.usedDates = new Set();
  }
  const levelTitle = view.virtual ? 'Poziom wirtualny' : 'Poziom rzeczywisty';
  const summary = [['Poziom całkowity', 'level'], ['Łączne XP', 'xp'], ['Ukończone questy', 'quest']];
  makeTable(get('compare-summary'), view.days ? 'Przyrost' : 'Stan obecny', summary.map(([title, metric]) =>
    [title, metricCells(metric, null, '', view, true)]));
  makeTable(get('compare-skills'), levelTitle + ' i XP', skillNames.map(name => {
    const levels = metricCells('level', name, 'poz.', view);
    const xp = metricCells('xp', name, 'XP', view, true);
    return [skillLabel(name), levels.map((level, i) => {
      const cell = element('div');
      cell.append(level, xp[i]);
      return cell;
    })];
  }));
  renderVerdict(view);
  for (const slot of slots) {
    if (!slot.player) continue;
    const end = date.format(Date.parse(slot.player.current.at));
    const starts = [...slot.usedDates].map(at => date.format(Date.parse(at)));
    slot.dates.textContent = starts.length ? `Od ${[...new Set(starts)].join(' / ')} do ${end}` : `Odczyt: ${end}`;
    if (view.days && !starts.length) slot.dates.append(' · Brak danych historycznych');
  }
}

// Plain-language result of each player against the reference player.
function renderVerdict(view) {
  const reference = slots[view.reference];
  const cards = [];
  const xpOf = (slot, name) => measurement({ ...slot, usedDates: new Set() }, 'xp', name, view).value;
  slots.forEach((slot, index) => {
    if (index === view.reference || !slot.player || !reference?.player) return;
    let ahead = 0, behind = 0, tied = 0;
    let best = null, worst = null;
    for (const name of skillNames) {
      const mine = xpOf(slot, name);
      const theirs = xpOf(reference, name);
      if (!Number.isFinite(mine) || !Number.isFinite(theirs)) continue;
      const gap = mine - theirs;
      if (gap > 0) ahead++; else if (gap < 0) behind++; else tied++;
      if (gap > 0 && (!best || gap > best.gap)) best = { name, gap };
      if (gap < 0 && (!worst || gap < worst.gap)) worst = { name, gap };
    }
    const counted = ahead + behind + tied;
    const card = element('article', undefined, 'verdict');
    const heading = element('h3');
    heading.append(element('strong', slot.name), document.createTextNode(` vs ${reference.name}`));
    const score = element('p', undefined, 'verdict-score');
    score.append(element('b', number.format(ahead)), document.createTextNode(` z ${number.format(counted)} umiejętności ${view.days ? 'z większym przyrostem XP' : 'z przewagą XP'}`));
    const split = element('div', undefined, 'verdict-split');
    split.setAttribute('aria-hidden', 'true');
    for (const [count, state] of [[ahead, 'ahead'], [tied, 'tied'], [behind, 'behind']]) {
      const part = element('span');
      part.dataset.state = state;
      part.style.flexGrow = count;
      split.append(part);
    }
    const facts = [];
    const total = xpOf(slot, null) - xpOf(reference, null);
    if (Number.isFinite(total)) facts.push([view.days ? 'Przyrost łącznego XP' : 'Łączne XP', `${total > 0 ? '+' : total < 0 ? '−' : ''}${formatXP(Math.abs(total))} XP`, total]);
    if (best) facts.push(['Największa przewaga', `${best.name} +${formatXP(best.gap)} XP`, 1]);
    if (worst) facts.push(['Największa strata', `${worst.name} −${formatXP(-worst.gap)} XP`, -1]);
    const [doneMine, doneTheirs] = [slot, reference].map(player => measure(player.player.current, 'quest'));
    const quests = finite(doneMine) && finite(doneTheirs) ? doneMine - doneTheirs : NaN;
    if (!view.days && Number.isFinite(quests)) facts.push(['Ukończone questy', quests ? signed(quests) : 'remis', quests]);
    const list = element('dl', undefined, 'verdict-facts');
    for (const [label, value, sign] of facts) {
      const dd = element('dd', value);
      if (sign) dd.className = sign > 0 ? 'positive' : 'negative';
      list.append(element('dt', label), dd);
    }
    card.append(heading, score, split, list);
    cards.push(card);
  });
  get('compare-verdict').replaceChildren(...cards);
}

function renderComparisonQuests() {
  const mode = choice('quest-view');
  const query = searchKey(get('compare-quest-search').value);
  const titles = new Map();
  for (const slot of slots) {
    for (const [id, quest] of slot.player?.quests ?? []) {
      if (!titles.has(id)) titles.set(id, quest.title);
    }
  }
  const rows = [];
  for (const [id, title] of [...titles].sort((a, b) => alphabet.compare(a[1], b[1]))) {
    if (!searchKey(title).includes(query)) continue;
    const states = slots.map(slot => slot.player?.quests.get(id)?.status);
    const unfinished = status => status === 'NOT_STARTED' || status === 'STARTED';
    if (mode === 'diff' && !(states.includes('COMPLETED') && states.some(unfinished))) continue;
    if (mode === 'todo' && !states.every(unfinished)) continue;
    rows.push([title, states.map((status, i) => {
      const node = element('span', slots[i].loading ? 'Pobieranie…' : labels[status] ?? 'Brak danych', 'status');
      node.dataset.status = status ?? '';
      return node;
    })]);
  }
  const target = get('compare-quests');
  get('compare-quest-count').textContent = `Liczba wyników: ${number.format(rows.length)}`;
  if (rows.length) makeTable(target, 'Quest', rows);
  else target.replaceChildren(element('p', slots.some(slot => slot.loading)
    ? 'Oczekiwanie na statusy questów…' : 'Brak potwierdzonych pozycji w tym widoku.'));
}

async function loadSlot(slot, controller) {
  const slow = setTimeout(() => {
    if (!controller.signal.aborted) slot.status.textContent = 'Nadal czekam na odpowiedź serwera…';
  }, 4000);
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]);
    const snapshot = await fetchSnapshot(slot.name, signal);
    if (controller.signal.aborted) return;
    slot.player = preparePlayer(snapshot);
    slot.status.textContent = profileStatus(snapshot);
  } catch (error) {
    if (!controller.signal.aborted) {
      const { message, hint } = requestError(error);
      slot.status.textContent = hint ? `${message} ${hint}` : message;
    }
  } finally {
    clearTimeout(slow);
    if (!controller.signal.aborted) {
      slot.loading = false;
      slot.skeleton.remove();
      renderMetrics();
      renderComparisonQuests();
    }
  }
}

function newSlot(name) {
  const card = element('div', undefined, 'player-state');
  const status = element('p');
  status.setAttribute('role', 'status');
  const skeleton = element('div', undefined, 'skeleton');
  skeleton.setAttribute('aria-hidden', 'true');
  const dates = element('p');
  card.append(element('strong', name), status, dates, skeleton);
  get('player-states').append(card);
  status.textContent = `Pobieram profil ${name}…`;
  return { name, status, dates, skeleton, loading: true };
}

get('compare-form').addEventListener('submit', event => {
  event.preventDefault();
  const names = compareInputs.map(input => input.value.trim());
  if (!names[2]) names.pop();
  const invalid = names.findIndex((name, i) => !validNick(name) || names.slice(0, i).some(n => nickKey(n) === nickKey(name)));
  const status = get('compare-status');
  if (invalid >= 0) {
    status.textContent = validNick(names[invalid]) ? 'Podaj różne nicki graczy.' : 'Wpisz poprawny nick RuneScape, maksymalnie 12 znaków.';
    compareInputs[invalid].focus();
    return;
  }
  comparisonRequest?.abort();
  comparisonRequest = new AbortController();
  status.textContent = '';
  get('compare-results').hidden = false;
  get('player-states').replaceChildren();
  slots = names.map(newSlot);
  playerChoices('reference', names.map((name, index) => [name, index]), 0);
  updateRival();
  renderMetrics();
  renderComparisonQuests();
  for (const slot of slots) loadSlot(slot, comparisonRequest);
});
for (const id of ['period', 'level-mode']) get(id).addEventListener('change', renderMetrics);
get('quest-view').addEventListener('change', renderComparisonQuests);

get('reference').addEventListener('change', () => {
  updateRival();
  renderMetrics();
  renderComparisonQuests();
});
get('rival').addEventListener('change', () => {
  renderMetrics();
  renderComparisonQuests();
});
get('compare-quest-search').addEventListener('input', renderComparisonQuests);
