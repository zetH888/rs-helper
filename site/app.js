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
const compactNumber = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });

function formatXP(value) {
  const units = ['k', 'm', 'b', 't'];
  let scaled = Math.floor(value);
  let unit = -1;
  while (Math.abs(scaled) >= 1000 && unit < units.length - 1) {
    scaled /= 1000;
    unit++;
  }
  if (Math.round(Math.abs(scaled) * 10) >= 10000 && unit < units.length - 1) {
    scaled /= 1000;
    unit++;
  }
  return compactNumber.format(scaled) + (units[unit] ?? '');
}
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

function skillLabel(name) {
  const label = element('span', undefined, 'skill-label');
  const index = skillNames.indexOf(name);
  if (index >= 0) {
    const icon = element('img');
    icon.alt = '';
    icon.width = icon.height = 24;
    icon.src = './skill-icons.png';
    icon.style.objectPosition = `-${index * 24}px 0px`;
    icon.addEventListener('error', () => { icon.hidden = true; }, { once: true });
    label.append(icon);
  }
  label.append(document.createTextNode(name));
  return label;
}

function choice(id) {
  return get(id).querySelector('input:checked')?.value;
}

function setChoice(id, value) {
  for (const input of get(id).querySelectorAll('input[type=radio]')) {
    if (input.value === value) input.checked = true;
  }
}

const historyDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short' });
const historyTime = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', timeStyle: 'short' });
let historySkill = '';
let historyNames = [];
let historyStart = '';
function chooseHistorySkill(name) {
  historySkill = name;
  get('history-total').setAttribute('aria-pressed', String(!name));
  const pick = get('history-pick');
  pick.textContent = name || 'Umiejętności';
  pick.setAttribute('aria-label', name ? 'Zmień umiejętność: ' + name : 'Wybierz umiejętność');
  renderHistory();
}

function renderHistorySkills() {
  const query = searchKey(get('history-skill-search').value);
  const names = historyNames.filter(name => searchKey(name).includes(query));
  get('history-skill-empty').hidden = names.length > 0;
  get('history-skill-results').replaceChildren(...names.map(name => {
    const button = element('button');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(name === historySkill));
    button.append(skillLabel(name));
    button.addEventListener('click', () => {
      chooseHistorySkill(name);
      get('history-skills').close();
    });
    return button;
  }));
}

let history = [];
function recordHistory(player, skills) {
  const { snapshot, current } = player;
  const shared = Array.isArray(snapshot.history);
  const all = [...player.readings, current];
  const unique = new Map();
  for (const point of all) {
    const key = Date.parse(point.at);
    if (key > Date.parse(current.at)) continue;
    const previous = unique.get(key);
    unique.set(key, { ...point, skills: { ...previous?.skills, ...point.skills },
      total: point.total ?? previous?.total });
  }
  history = [...unique.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (!shared && nickKey(snapshot.playerData.name) === 'vicky y') {
    try {
      localStorage.setItem('rs-helper:vicky-y:xp-history', JSON.stringify(history.slice(-180)));
    } catch { /* The chart still works without persistent storage. */ }
  }
  get('history-source').textContent = shared
    ? 'Wspólne odczyty Jagex zapisywane od rozpoczęcia śledzenia.'
    : 'Odczyty z tego profilu są zapisywane w przeglądarce podczas wizyt.';
  historyNames = skills.map(skill => skill.name).sort(alphabet.compare);
  get('history-pick').disabled = historyNames.length === 0;
  chooseHistorySkill(historyNames.includes(historySkill) ? historySkill : '');
}

function renderHistory() {
  const skill = historySkill;
  const available = history.map(point => ({
    at: Date.parse(point.at), xp: skill ? point.skills[skill] : point.total,
  })).filter(point => Number.isFinite(point.xp));
  const start = get('history-from');
  start.disabled = !available.length;
  start.min = available.length ? historyDay.format(available[0].at) : '';
  start.max = available.length ? historyDay.format(available.at(-1).at) : '';
  const effectiveStart = available.length && historyStart ? (historyStart < start.min ? start.min : historyStart > start.max ? start.max : historyStart) : start.min;
  start.value = effectiveStart;
  get('history-all').disabled = !available.length || !historyStart;
  const points = available.filter(point => historyDay.format(point.at) >= effectiveStart);
  const canvas = get('history-chart');
  const plot = get('history-plot');
  const summary = get('history-summary');
  plot.hidden = canvas.hidden = points.length < 2;
  if (canvas.hidden) {
    summary.removeAttribute('title');
    summary.textContent = points.length
      ? 'Jeden odczyt w tym zakresie · ' + date.format(points[0].at)
      : 'Brak odczytów dla tej serii.';
    return;
  }
  const first = points[0];
  const last = points.at(-1);
  const gain = Math.floor(last.xp) - Math.floor(first.xp);
  const signed = gain > 0 ? '+' + formatXP(gain) : formatXP(gain);
  summary.textContent = `${signed} XP · ${date.format(first.at)} – ${date.format(last.at)} · ${points.length} odczytów`;
  summary.title = `${number.format(gain)} XP`;
  canvas.setAttribute('aria-label', `Wykres ${skill || 'łącznego XP'}. ${summary.textContent}`);
  const min = Math.min(...points.map(point => point.xp));
  const max = Math.max(...points.map(point => point.xp));
  const range = max - min;
  const axisDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeZone: 'Europe/Warsaw' });
  const ticks = range ? [max, Math.round((max + min) / 2), min] : [min];
  const compact = ticks.map(formatXP);
  const tickLabels = new Set(compact).size === ticks.length ? compact : [...new Set(ticks)].map(xp => number.format(xp));
  get('history-scale').replaceChildren(...tickLabels.map(label => element('span', label + ' XP')));
  get('history-dates').replaceChildren(...[first.at, last.at].map(at => element('span', (historyDay.format(first.at) === historyDay.format(last.at) ? historyTime : axisDate).format(at))));
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 24 || height < 24) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(ratio, ratio);
  ctx.beginPath();
  points.forEach((point, index) => {
    const x = 12 + (width - 24) * (point.at - first.at) / (last.at - first.at || 1);
    const y = range ? height - 12 - (height - 24) * (point.xp - min) / range : height / 2;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--chart').trim();
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

let profileSkills = [];
let skillSort = { key: 'xp', direction: -1 };
function renderSkills(skills) {
  profileSkills = skills;
  const { key: sort, direction } = skillSort;
  const ordered = [...skills].sort((a, b) => {
    if (sort === 'name') return direction * alphabet.compare(a.name, b.name);
    const left = finite(a[sort]) ? a[sort] : -1;
    const right = finite(b[sort]) ? b[sort] : -1;
    if (left === -1 || right === -1) return right - left || alphabet.compare(a.name, b.name);
    return direction * (left - right) || alphabet.compare(a.name, b.name);
  });
  get('skill-count').textContent = `${skills.length} umiejętności`;
  get('skill-list').replaceChildren(...ordered.map(skill => {
    const row = element('tr');
    const label = element('td');
    label.append(skillLabel(skill.name));
    const amount = element('td', finite(skill.xp) ? formatXP(skill.xp) : 'Brak danych');
    amount.title = finite(skill.xp) ? number.format(Math.floor(skill.xp)) : '';
    row.append(label, element('td', finite(skill.level) ? number.format(skill.level) : 'Brak danych'), amount);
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

function questRequirementBadge(eligible) {
  const state = eligible === true ? 'met' : eligible === false ? 'unmet' : 'unknown';
  const [icon, label] = {
    met: ['✓', 'Spełnione'],
    unmet: ['!', 'Niespełnione'],
    unknown: ['?', 'Brak danych'],
  }[state];
  const badge = element('span', undefined, 'quest-requirement');
  badge.dataset.requirement = state;
  const marker = element('span', icon, 'quest-requirement-icon');
  marker.setAttribute('aria-hidden', 'true');
  badge.append(marker, document.createTextNode(label));
  return badge;
}

function renderQuestList() {
  const query = searchKey(get('quest-search').value);
  const status = choice('quest-status');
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
    const state = element('span', labels[quest.status] ?? 'Brak danych', 'status');
    state.dataset.status = quest.status;
    const statusCell = element('td');
    statusCell.append(state);
    const nameCell = element('td', quest.title);
    const details = element('details', undefined, 'quest-details');
    const fields = [
      ['QP', finite(quest.qp) ? number.format(quest.qp) : 'Brak danych'],
      ['Dostęp', quest.members == null ? 'Brak danych' : quest.members ? 'Subskrypcja' : 'Darmowy'],
    ];
    details.append(element('summary', 'Szczegóły'));
    const facts = element('dl');
    const requirementDetail = element('dd');
    requirementDetail.append(questRequirementBadge(quest.eligible));
    facts.append(element('dt', 'Wymagania'), requirementDetail);
    for (const [label, value] of fields) facts.append(element('dt', label), element('dd', value));
    details.append(facts);
    nameCell.append(details);
    const requirementCell = element('td');
    requirementCell.append(questRequirementBadge(quest.eligible));
    row.append(nameCell, statusCell, requirementCell, ...fields.map(([, value]) => element('td', value)));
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
  const player = preparePlayer(snapshot);
  const { current } = player;
  const skills = skillNames.filter(name => finite(current.skills[name]) || finite(current.levels[name]))
    .map(name => ({ name, xp: current.skills[name], level: current.levels[name] }))
    .sort((a, b) => (b.xp ?? -1) - (a.xp ?? -1) || alphabet.compare(a.name, b.name));
  quests = [...player.quests.values()].sort((a, b) => alphabet.compare(a.title, b.title));
  const events = (Array.isArray(playerEvents?.events) ? playerEvents.events : []).filter(e => Number.isFinite(Date.parse(e?.date)))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  get('quests').hidden = !quests.length;
  get('activity').hidden = !Array.isArray(playerEvents?.events);
  get('player').textContent = playerData.name;
  const time = element('time', date.format(new Date(snapshot.updatedAtUtc)));
  time.dateTime = snapshot.updatedAtUtc;
  get('snapshot').replaceChildren(document.createTextNode('Odczyt Jagex · '), time,
    document.createTextNode(' (czas polski)'));
  const level = completeTotal(current.levels);
  get('total-level').textContent = finite(level) ? number.format(level) : 'Brak danych';
  get('total-xp').textContent = finite(current.total) ? formatXP(current.total) : 'Brak danych';
  get('total-xp').title = finite(current.total) ? number.format(current.total) : '';
  get('quest-points').textContent = Number.isFinite(playerData.qp) ? number.format(playerData.qp) : '—';
  get('quest-max').textContent = Number.isFinite(playerData.qp_max) ? ` / ${number.format(playerData.qp_max)}` : '';
  renderSkills(skills);
  recordHistory(player, skills);
  renderEvents(events);
  if (playerData.quests) renderQuestStats();
  if (!finite(current.completed)) get('completed').textContent = 'Brak danych';
  renderQuestList();
}

async function refresh() {
  if (activeName || pendingSearch || demoSuspended) return;
  const notice = get('load-error');
  try {
    const response = await fetch('./vicky_y.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const snapshot = await response.json();
    if (activeName || pendingSearch || demoSuspended) return;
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
    if (activeName || pendingSearch || demoSuspended) return;
    notice.textContent = latestSnapshot
      ? 'Nie udało się odczytać nowego pliku. Nadal wyświetlam ostatni udany odczyt.'
      : 'Nie udało się wczytać danych postaci. Spróbuj odświeżyć stronę za chwilę.';
    if (!latestSnapshot) get('snapshot').textContent = 'Dane chwilowo niedostępne';
    notice.hidden = false;
  }
}

const api = document.querySelector('meta[name="rs-helper-api"]').content.trim();
const params = new URLSearchParams(location.search);
const demo = params.get('demo') === '1';
const isDemoName = name => /^vicky[ _-]y$/i.test(name);

function showProfile() {
  get('profile').hidden = false;
  get('profile-nav').hidden = false;
}

function openLookup(name) {
  if (!validNick(name)) {
    get('search-status').textContent = 'Wpisz poprawny nick RuneScape, maksymalnie 12 znaków.';
    return;
  }
  if (api) {
    searchPlayer(name);
  } else if (isDemoName(name)) {
    location.assign('?demo=1#profile');
  } else {
    location.assign('https://rs.runescape.com/hiscores/player/' +
      encodeURIComponent(name.replace(/_/g, ' ').replace(/ +/g, ' ')));
  }
}
let activeName = '';
let pendingSearch;
let demoSuspended = false;

async function searchPlayer(name, background = false) {
  pendingSearch?.abort();
  const request = new AbortController();
  pendingSearch = request;
  demoSuspended = true;
  const status = get('search-status');
  if (!background) {
    get('lookup').hidden = false;
    status.textContent = `Pobieram profil ${name}…`;
    get('lookup-loading').hidden = false;
    get('profile').hidden = get('profile-nav').hidden = true;
  }
  const slow = setTimeout(() => {
    if (!background && pendingSearch === request) status.textContent = `Nadal czekam na dane gracza ${name}…`;
  }, 4000);
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(45000)]);
    const snapshot = await fetchSnapshot(name, signal);
    if (request.signal.aborted) return;
    if (activeName.toLowerCase() !== name.toLowerCase()) {
      currentPage = 0;
      get('quest-filters').reset();
      historyStart = '';
      historySkill = '';
    }
    activeName = name;
    latestSnapshot = snapshot.updatedAtUtc;
    if (!background) get('lookup').hidden = true;
    showProfile();
    display(snapshot);
    const message = profileStatus(snapshot);
    const notice = get('load-error');
    notice.textContent = message;
    notice.hidden = !message.includes('Dane częściowe.');
    if (!background) get('player').focus();
    status.textContent = message;
    const page = new URL(location.href);
    page.searchParams.delete('demo');
    page.searchParams.set('nick', name);
    window.history.replaceState(null, '', page);
  } catch (error) {
    if (!request.signal.aborted && !background) {
      activeName = '';
      status.textContent = requestError(error);
    }
  } finally {
    clearTimeout(slow);
    if (pendingSearch === request) {
      pendingSearch = undefined;
      get('lookup-loading').hidden = true;
    }
  }
}

get('quest-filters').addEventListener('submit', event => event.preventDefault());
for (const [id, event] of [['quest-search', 'input'], ['quest-status', 'change'], ['quest-eligible', 'change']]) {
  get(id).addEventListener(event, () => {
    if (id === 'quest-status' && !['all', 'NOT_STARTED'].includes(choice(id))) {
      get('quest-eligible').checked = false;
    } else if (id === 'quest-eligible' && get(id).checked) {
      setChoice('quest-status', 'NOT_STARTED');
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
function openPlayerLookup() {
  get('lookup').hidden = false;
  get('player-name').focus();
}
get('change-player').addEventListener('click', openPlayerLookup);
const sortButtons = document.querySelectorAll('[data-sort-skill]');
for (const button of sortButtons) {
  button.addEventListener('click', () => {
    const key = button.dataset.sortSkill;
    const direction = key === skillSort.key ? -skillSort.direction : key === 'name' ? 1 : -1;
    skillSort = { key, direction };
    for (const other of sortButtons) other.parentElement.removeAttribute('aria-sort');
    button.parentElement.setAttribute('aria-sort', direction > 0 ? 'ascending' : 'descending');
    renderSkills(profileSkills);
  });
}
const themeButtons = document.querySelectorAll('[data-theme-option]');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  for (const button of themeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.themeOption === theme));
  }
}
let savedTheme;
try { savedTheme = localStorage.getItem('rs-helper:theme'); } catch {}
applyTheme(savedTheme === 'astral' ? 'astral' : 'gielinor');
for (const button of themeButtons) {
  button.addEventListener('click', () => {
    const theme = button.dataset.themeOption;
    applyTheme(theme);
    try { localStorage.setItem('rs-helper:theme', theme); } catch {}
    if (!get('profile').hidden) renderHistory();
  });
}
get('history-from').addEventListener('change', event => {
  historyStart = event.target.value;
  renderHistory();
});
get('history-all').addEventListener('click', () => {
  historyStart = '';
  renderHistory();
});
get('history-total').addEventListener('click', () => chooseHistorySkill(''));
get('history-pick').addEventListener('click', () => {
  get('history-skill-search').value = '';
  renderHistorySkills();
  get('history-skills').showModal();
});
get('history-skill-search').addEventListener('input', renderHistorySkills);
window.addEventListener('resize', renderHistory);
get('fortune').addEventListener('click', () => {
  const message = get('fortune-text');
  message.textContent = message.textContent ? '' : 'Bank standing też się liczy. Tylko nie do XP.';
});
get('player-search').addEventListener('submit', event => {
  event.preventDefault();
  openLookup(get('player-name').value.trim());
});
if (api) {
  get('lookup-submit').textContent = 'Sprawdź profil';
  get('lookup-source').textContent = 'Wyszukaj gracza w publicznych danych RuneScape.';
}
const initialName = params.get('nick')?.trim();
if (initialName && !demo) {
  get('player-name').value = initialName;
  openLookup(initialName);
}
if (demo) {
  get('lookup').hidden = location.hash !== '#lookup';
  showProfile();
  refresh();
  window.setInterval(refresh, 60_000);
}
window.setInterval(() => {
  if (activeName && !pendingSearch && !document.hidden) searchPlayer(activeName, true);
}, 300_000);
