'use strict';

const labels = {
  COMPLETED: 'Ukończony',
  STARTED: 'Rozpoczęty',
  NOT_STARTED: 'Nierozpoczęty',
};
const eventLabels = {
  rs_plog_levelup_count: 'Poziom',
  rs_plog_xp_milestone: 'Próg XP',
  rs_plog_quest: 'Quest',
  rs_plog_special_event: 'Zdarzenie',
};
const eventTranslations = new Map([
  ['Completed a tetracompass.', 'Ukończono tetracompass.'],
]);
const number = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const alphabet = new Intl.Collator('en', { sensitivity: 'base' });
const get = id => document.getElementById(id);
const pageSize = 12;
let currentPage = 0;
let latestSnapshot = null;
let quests = [];

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function skillName(key) {
  const names = { hitpoints: 'Constitution', runecraft: 'Runecrafting' };
  return names[key] ?? key[0].toUpperCase() + key.slice(1);
}

function renderSkills(skills) {
  const strongest = skills.slice(0, 5);
  const scale = strongest[0]?.xp || 1;
  get('skill-count').textContent = `${skills.length} umiejętności`;
  get('skill-chart').replaceChildren(...strongest.map(skill => {
    const item = element('div', undefined, 'skill');
    const meta = element('div', undefined, 'skill-meta');
    meta.append(element('span', skill.name),
      element('span', `Poz. ${skill.level} · ${number.format(skill.xp)} XP`, 'numbers'));
    const track = element('div', undefined, 'track');
    track.setAttribute('aria-hidden', 'true');
    track.style.setProperty('--bar-width', `${skill.xp / scale * 100}%`);
    track.append(element('span'));
    item.append(meta, track);
    return item;
  }));
  get('skill-list').replaceChildren(...skills.map(skill => {
    const row = element('tr');
    row.append(element('td', skill.name), element('td', number.format(skill.level)),
      element('td', number.format(skill.xp)));
    return row;
  }));
}

function renderEvents(events) {
  function itemFor(event) {
    const item = element('li');
    const time = element('time', date.format(new Date(event.date)));
    time.dateTime = event.date;
    const type = element('span', eventLabels[event.type] ?? 'Zdarzenie', 'event-type');
    const level = event.details?.match(/^I levelled my (.+?) skill, I am now level (\d+)\.$/);
    const description = level
      ? `${level[1]} osiąga poziom ${level[2]}.`
      : (eventTranslations.get(event.text) ?? event.text);
    item.append(time, type, element('p', description));
    return item;
  }
  get('event-count').textContent = number.format(events.length);
  get('recent-events').replaceChildren(...events.slice(0, 6).map(itemFor));
  get('past-events').replaceChildren(...events.slice(6).map(itemFor));
  get('more-events').hidden = events.length <= 6;
  if (events.length === 0) get('recent-events').append(element('li', 'Brak publicznych zdarzeń w odczycie.'));
}

function readyToStart(quest) {
  return quest.status === 'NOT_STARTED' && quest.eligible;
}

function renderQuestStats() {
  const completed = quests.filter(quest => quest.status === 'COMPLETED').length;
  const started = quests.filter(quest => quest.status === 'STARTED').length;
  const ready = quests.filter(readyToStart).length;
  get('completed').textContent = number.format(completed);
  get('quest-count').textContent = `${number.format(quests.length)} pozycji z API`;
  get('quest-strip').replaceChildren(...[
    [completed, 'ukończone'], [started, 'rozpoczęte'], [ready, 'gotowe do rozpoczęcia'],
  ].map(([count, label]) => {
    const item = element('span');
    item.append(element('b', number.format(count)), document.createTextNode(` ${label}`));
    return item;
  }));
}

function searchKey(text) {
  return text.toLocaleLowerCase('en').replace(/[’‘]/g, "'").trim();
}

function renderQuestList() {
  const query = searchKey(get('quest-search').value);
  const status = get('quest-status').value;
  const onlyReady = get('quest-eligible').checked;
  const matches = quests.filter(quest =>
    searchKey(quest.title).includes(query) &&
    (status === 'all' || quest.status === status) &&
    (!onlyReady || readyToStart(quest))
  );
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  currentPage = Math.min(currentPage, lastPage);
  const start = pageSize * currentPage;
  const rows = matches.slice(start, start + pageSize).map(quest => {
    const row = element('tr');
    const state = element('span', labels[quest.status] ?? quest.status, 'status');
    state.dataset.status = quest.status;
    const statusCell = element('td');
    statusCell.append(state);
    row.append(element('td', quest.title), statusCell,
      element('td', quest.eligible ? 'Spełnione' : 'Niespełnione'),
      element('td', number.format(quest.qp)), element('td', quest.members ? 'Members' : 'Free-to-play'));
    return row;
  });
  if (rows.length === 0) {
    const row = element('tr');
    const cell = element('td', 'Brak questów pasujących do filtrów.');
    cell.colSpan = 5;
    row.append(cell);
    rows.push(row);
  }
  get('quest-list').replaceChildren(...rows);
  get('result-count').textContent = matches.length
    ? `${number.format(start + 1)}–${number.format(Math.min(start + pageSize, matches.length))} z ${number.format(matches.length)}`
    : (latestSnapshot ? '0 wyników' : '');
  get('previous').disabled = currentPage === 0;
  get('next').disabled = currentPage === lastPage;
}

function display(snapshot) {
  const { playerData, playerEvents } = snapshot;
  const skills = Object.entries(playerData.skills).map(([key, skill]) => ({
    name: skillName(key), level: skill.level, xp: skill.fine_xp / 10,
  })).sort((a, b) => b.xp - a.xp || alphabet.compare(a.name, b.name));
  quests = Object.values(playerData.quests).sort((a, b) => alphabet.compare(a.title, b.title));
  const events = [...playerEvents.events].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  get('player').textContent = playerData.name;
  const time = element('time', date.format(new Date(snapshot.updatedAtUtc)));
  time.dateTime = snapshot.updatedAtUtc;
  get('snapshot').replaceChildren(document.createTextNode('Odczyt Jagex · '), time,
    document.createTextNode(' (czas polski)'));
  get('total-level').textContent = number.format(skills.reduce((sum, skill) => sum + skill.level, 0));
  get('total-xp').textContent = number.format(skills.reduce((sum, skill) => sum + skill.xp, 0));
  get('quest-points').textContent = number.format(playerData.qp);
  get('quest-max').textContent = ` / ${number.format(playerData.qp_max)}`;
  renderSkills(skills);
  renderEvents(events);
  renderQuestStats();
  renderQuestList();
}

async function refresh() {
  const notice = get('load-error');
  try {
    const response = await fetch('./vicky_y.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const snapshot = await response.json();
    if (!snapshot.playerData?.skills || !snapshot.playerData?.quests ||
      !Array.isArray(snapshot.playerEvents?.events) || !Number.isFinite(Date.parse(snapshot.updatedAtUtc))) {
      throw new Error('Nieprawidłowy format danych');
    }
    if (latestSnapshot !== snapshot.updatedAtUtc) {
      display(snapshot);
      latestSnapshot = snapshot.updatedAtUtc;
    }
    notice.hidden = true;
  } catch {
    notice.textContent = latestSnapshot
      ? 'Nie udało się odczytać nowego pliku. Nadal wyświetlam ostatni udany odczyt.'
      : 'Nie udało się wczytać danych postaci. Spróbuj odświeżyć stronę za chwilę.';
    if (!latestSnapshot) get('snapshot').textContent = 'Dane chwilowo niedostępne';
    notice.hidden = false;
  }
}

get('quest-filters').addEventListener('submit', event => event.preventDefault());
for (const [id, event] of [['quest-search', 'input'], ['quest-status', 'change'], ['quest-eligible', 'change']]) {
  get(id).addEventListener(event, () => {
    if (id === 'quest-status' && !['all', 'NOT_STARTED'].includes(get(id).value)) {
      get('quest-eligible').checked = false;
    } else if (id === 'quest-eligible' && get(id).checked) {
      get('quest-status').value = 'NOT_STARTED';
    }
    currentPage = 0;
    renderQuestList();
  });
}
for (const [id, direction] of [['previous', -1], ['next', 1]]) {
  get(id).addEventListener('click', () => {
    currentPage += direction;
    renderQuestList();
    const button = get(id);
    if (button.disabled) get(direction < 0 ? 'next' : 'previous').focus();
  });
}
refresh();
window.setInterval(refresh, 60_000);
