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
  rs_plog_qp_milestone: 'Próg QP',
  rs_plog_npc_kill_count: 'Boss',
  rs_plog_item_drop: 'Drop',
  rs_plog_special_event: 'Zdarzenie',
};
const eventTranslations = new Map([
  ['Completed a tetracompass.', 'Ukończono tetracompass.'],
]);
// Jagex writes the adventurer's log in English; known phrasings get a Polish line.
const eventPatterns = [
  [/^I levelled my (.+?) skill, I am now level (\d+)\.$/, (_, skill, level) => `${skill} osiąga poziom ${level}.`, 'details'],
  [/^I killed (\d+) (.+?)\.?$/, (_, count, npc) => `Pokonano: ${npc} ×${count}.`],
  [/^I found (?:an? |some |the )?(.+?)\.?$/, (_, item) => `Zdobyto przedmiot: ${item}.`],
  [/^(\d+) Quest Points obtained\.?$/, (_, points) => `Zdobyto ${points} punktów questowych.`],
  [/^Quest complete: (.+)$/, (_, quest) => `Ukończono quest: ${quest}.`],
  [/^(\d+)XP in (.+?)\.?$/, (_, xp, skill) => `${formatXP(Number(xp))} XP w umiejętności ${skill}.`],
];

function describeEvent(event) {
  for (const [pattern, format, field = 'text'] of eventPatterns) {
    const match = event[field]?.match(pattern);
    if (match) return format(...match);
  }
  return eventTranslations.get(event.text) ?? event.text;
}
const number = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 });
const compactNumber = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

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
  // Units below 1k are whole numbers; scaled ones always keep one decimal (2,0m, 18,6m).
  return (unit < 0 ? number.format(scaled) : compactNumber.format(scaled)) + (units[unit] ?? '');
}
const date = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const shortDate = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short' });
const alphabet = new Intl.Collator('en', { sensitivity: 'base' });
const get = id => document.getElementById(id);
let latestSnapshot = null;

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
  label.append(element('span', name, 'skill-name'));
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

let profileSkills = [];
let skillSort = { key: 'xp', direction: -1 };
const isMaxed = skill => finite(skill.level) && skill.level >= (skill.name === 'Invention' ? 120 : 99);

function renderSkills(skills) {
  profileSkills = skills;
  const { key: sort, direction } = skillSort;
  const value = skill => sort === 'progress' ? (levelProgress(skill.name, skill.xp)?.fraction ?? -1) : skill[sort];
  const ordered = [...skills].sort((a, b) => {
    if (sort === 'name') return direction * alphabet.compare(a.name, b.name);
    const left = finite(value(a)) ? value(a) : -1;
    const right = finite(value(b)) ? value(b) : -1;
    if (left === -1 || right === -1) return right - left || alphabet.compare(a.name, b.name);
    return direction * (left - right) || alphabet.compare(a.name, b.name);
  });
  const maxed = skills.filter(isMaxed).length;
  get('skill-count').textContent = `${skills.length} umiejętności · ${maxed} na 99+`;
  get('skill-list').replaceChildren(...ordered.map(skillCard));
}

function skillCard(skill) {
  const card = element('li', undefined, 'skill-card');
  const head = element('div', undefined, 'skill-card-head');
  const level = element('span', finite(skill.level) ? number.format(skill.level) : '—', 'skill-level');
  if (isMaxed(skill)) card.dataset.maxed = '';
  head.append(skillLabel(skill.name), level);
  const xp = element('div', finite(skill.xp) ? formatXP(skill.xp) + ' XP' : 'Brak danych XP', 'skill-xp');
  card.append(head, xp);
  const progress = finite(skill.xp) ? levelProgress(skill.name, skill.xp) : null;
  // One summary for hover and for a tap on touch screens, so the compact tiles lose nothing.
  card.title = [
    skill.name,
    finite(skill.level) ? `Poziom ${skill.level}` : 'Brak danych o poziomie',
    finite(skill.xp) ? number.format(Math.floor(skill.xp)) + ' XP' : 'Brak danych XP',
    progress?.next ? `${number.format(Math.ceil(progress.remaining))} XP do poziomu ${progress.next}` : progress ? 'Maks. poziom wirtualny' : '',
  ].filter(Boolean).join('\n');
  if (progress) {
    const bar = meter(progress.fraction, 'meter skill-meter');
    if (!progress.next) bar.dataset.full = '';
    const text = progress.next
      ? `${formatXP(progress.remaining)} do ${progress.next} · ${Math.floor(progress.fraction * 100)}%`
      : 'Maks. poziom wirtualny';
    card.append(bar, element('div', text, 'progress-text'));
  }
  return card;
}

function meter(fraction, className = 'meter') {
  const bar = element('span', undefined, className);
  const fill = element('span');
  fill.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
  bar.append(fill);
  return bar;
}

function setMeter(id, value, max) {
  const bar = get(id);
  bar.hidden = !(Number.isFinite(value) && Number.isFinite(max) && max > 0);
  if (!bar.hidden) bar.firstElementChild.style.width = `${Math.min(1, value / max) * 100}%`;
}

// Total XP gain over the last seven days, from the readings the chart also uses.
function renderTrend(player) {
  const trend = get('xp-trend');
  const now = Date.parse(player.current.at);
  const base = player.readings.find(row => finite(row.total) && Date.parse(row.at) >= now - 7 * dayMs);
  trend.hidden = !base || !finite(player.current.total) || Date.parse(base.at) >= now;
  if (trend.hidden) return;
  const gain = Math.floor(player.current.total) - Math.floor(base.total);
  const full = Date.parse(base.at) <= now - 6 * dayMs;
  trend.textContent = `${gain > 0 ? '+' : ''}${formatXP(gain)} XP ${full ? 'w 7 dni' : 'od ' + shortDate.format(Date.parse(base.at))}`;
  trend.title = `${number.format(gain)} XP od ${date.format(Date.parse(base.at))}`;
  trend.dataset.direction = gain > 0 ? 'up' : 'flat';
}

// Repeated kill counts of one boss collapse into a single entry, kept at the newest position.
function groupEvents(events) {
  const groups = [];
  const kills = new Map();
  for (const event of events) {
    const kill = event.type === 'rs_plog_npc_kill_count' && event.text?.match(/^I killed (\d+) (.+?)\.?$/);
    if (!kill) {
      groups.push({ event, entries: [event] });
      continue;
    }
    const key = kill[2].toLowerCase();
    const group = kills.get(key);
    if (group) {
      group.entries.push(event);
      group.count += Number(kill[1]);
    } else {
      const created = { event, entries: [event], count: Number(kill[1]), npc: kill[2] };
      kills.set(key, created);
      groups.push(created);
    }
  }
  return groups;
}

function renderEvents(events) {
  function itemFor({ event, entries, count, npc }) {
    const item = element('li');
    const time = element('time', date.format(new Date(event.date)));
    time.dateTime = event.date;
    const type = element('span', eventLabels[event.type] ?? 'Zdarzenie', 'event-type');
    type.dataset.type = event.type in eventLabels ? event.type.replace('rs_plog_', '') : 'other';
    const grouped = entries.length > 1;
    item.append(time, type, element('p', grouped ? `Pokonano: ${npc} ×${number.format(count)}.` : describeEvent(event)));
    if (grouped) {
      const oldest = new Date(entries.at(-1).date);
      const note = element('small', `${entries.length} wpisów od ${shortDate.format(oldest)}`, 'event-group');
      note.title = entries.map(entry => `${date.format(new Date(entry.date))} · ${describeEvent(entry)}`).join('\n');
      item.append(note);
    }
    return item;
  }
  const groups = groupEvents(events);
  get('event-count').textContent = number.format(events.length);
  get('event-count').title = groups.length < events.length ? `${number.format(groups.length)} pozycji po zgrupowaniu` : '';
  get('recent-events').replaceChildren(...groups.slice(0, 6).map(itemFor));
  get('past-events').replaceChildren(...groups.slice(6).map(itemFor));
  get('more-events').hidden = groups.length <= 6;
  if (events.length === 0) get('recent-events').append(element('li', 'Brak publicznych zdarzeń w odczycie.'));
}

function searchKey(text) {
  return text.toLocaleLowerCase('en').replace(/[’‘]/g, "'").trim();
}

function display(snapshot) {
  const { playerData, playerEvents } = snapshot;
  const player = preparePlayer(snapshot);
  const { current } = player;
  const skills = skillNames.filter(name => finite(current.skills[name]) || finite(current.levels[name]))
    .map(name => ({ name, xp: current.skills[name], level: current.levels[name] }))
    .sort((a, b) => (b.xp ?? -1) - (a.xp ?? -1) || alphabet.compare(a.name, b.name));
  const events = (Array.isArray(playerEvents?.events) ? playerEvents.events : []).filter(e => Number.isFinite(Date.parse(e?.date)))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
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
  setMeter('qp-meter', playerData.qp, playerData.qp_max);
  renderTrend(player);
  renderSkills(skills);
  renderInsights(player, skills);
  historyView.update(player, skills);
  renderEvents(events);
  questView.update(player);
}

async function refresh() {
  if (activeName || pendingSearch || demoSuspended) return;
  const notice = get('load-error');
  try {
    const [response, archiveHistory] = await Promise.all([
      fetch('./vicky_y.json', { cache: 'no-cache' }), fetchArchivedHistory('Vicky_y'),
    ]);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const snapshot = await response.json();
    if (activeName || pendingSearch || demoSuspended) return;
    if (!snapshot.playerData?.skills || !snapshot.playerData?.quests ||
      !Array.isArray(snapshot.playerEvents?.events) || !Number.isFinite(Date.parse(snapshot.updatedAtUtc))) {
      throw new Error('Nieprawidłowy format danych');
    }
    if (latestSnapshot !== snapshot.updatedAtUtc) {
      display({ ...snapshot, archiveHistory });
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
      questView.reset();
      historyView.reset();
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
    for (const other of sortButtons) {
      other.setAttribute('aria-pressed', String(other === button));
      delete other.dataset.direction;
    }
    button.dataset.direction = direction > 0 ? 'ascending' : 'descending';
    renderSkills(profileSkills);
  });
}
// Compact tiles fit all skills on about two phone screens less; the choice is remembered.
const viewButtons = document.querySelectorAll('[data-skill-view]');
function applySkillView(view) {
  get('skill-list').dataset.view = view;
  for (const button of viewButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.skillView === view));
  }
}
let savedSkillView;
try { savedSkillView = localStorage.getItem('rs-helper:skill-view'); } catch {}
applySkillView(['compact', 'cards'].includes(savedSkillView) ? savedSkillView
  : matchMedia('(max-width: 600px)').matches ? 'compact' : 'cards');
for (const button of viewButtons) {
  button.addEventListener('click', () => {
    applySkillView(button.dataset.skillView);
    try { localStorage.setItem('rs-helper:skill-view', button.dataset.skillView); } catch {}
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
    if (!get('profile').hidden) historyView.render();
  });
}
// Touch screens have no hover, so a tap shows the same detail that a mouse finds in title.
const touchTip = element('div', undefined, 'touch-tip');
touchTip.setAttribute('role', 'status');
touchTip.hidden = true;
document.body.append(touchTip);
let touchTipSource = null;
function hideTouchTip() {
  touchTip.hidden = true;
  touchTipSource = null;
}
document.addEventListener('click', event => {
  if (!matchMedia('(hover: none)').matches) return;
  const source = event.target.closest?.('[title]');
  if (!source?.title || source.closest('button, a, input, label, summary') || source === touchTipSource) {
    hideTouchTip();
    return;
  }
  touchTipSource = source;
  touchTip.textContent = source.title;
  touchTip.hidden = false;
  const box = source.getBoundingClientRect();
  const left = Math.min(Math.max(8, box.left + box.width / 2 - touchTip.offsetWidth / 2), innerWidth - touchTip.offsetWidth - 8);
  const above = box.top - touchTip.offsetHeight - 8;
  touchTip.style.left = `${left + scrollX}px`;
  touchTip.style.top = `${(above > 8 ? above : box.bottom + 8) + scrollY}px`;
});
window.addEventListener('resize', hideTouchTip);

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
const historyView = createHistoryView();
const questView = createQuestView();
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
