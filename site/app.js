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
  ['I killed a boss monster in Daemonheim.', 'Pokonano bossa w Daemonheim.'],
]);

// Jagex podaje jedno zabójstwo bez liczby („I killed  Nex.”), a kilka w liczbie mnogiej („I killed 4 Nexes.”).
// Zwracamy zawsze nazwę bossa z gry, żeby oba zapisy trafiły do jednej grupy.
const pluralBosses = new Map([
  ['nexes', 'Nex'], ["croesus's", 'Croesus'], ['lords & ladies ghrazi', 'Lord & Lady Ghrazi'],
  ['zemouregals & vorkaths', 'Zemouregal & Vorkath'],
  // Te nazwy kończą się na „s” także w grze.
  ['dagannoth kings', 'Dagannoth Kings'], ['gate of elidinis', 'Gate of Elidinis'], ['croesus', 'Croesus'],
  ['twin furies', 'Twin Furies'], ['barrows brothers', 'Barrows Brothers'],
]);
function parseKill(text) {
  if (eventTranslations.has(text)) return null;
  const match = text?.match(/^I killed\s+(?:(\d+|many)\s+)?(?:(?:an?|the)\s+)?(.+?)\.?$/i);
  if (!match) return null;
  const [, amount, raw] = match;
  const count = amount === 'many' ? null : Number(amount ?? 1);
  if (/^boss monsters in Daemonheim$/i.test(raw)) return { count, npc: 'bossy w Daemonheim' };
  const hard = /^\(Hard mode\)\s+/i.test(raw);
  let npc = raw.replace(/^\(Hard mode\)\s+/i, '');
  npc = pluralBosses.get(npc.toLowerCase()) ?? (amount ? npc.replace(/s$/, '') : npc);
  // Tytuł po przecinku pojawia się tylko przy jednym zabójstwie: „Kerapac, the bound”, ale „4 Kerapacs”.
  npc = npc.replace(/, .+$/, '');
  return { count, npc: hard ? `${npc} (hard mode)` : npc };
}
const killText = ({ count, npc }) => count === null ? `Pokonano wiele razy: ${npc}.`
  : `Pokonano: ${npc}${count > 1 ? ` ×${number.format(count)}` : ''}.`;
// Jagex writes the adventurer's log in English; known phrasings get a Polish line.
const eventPatterns = [
  [/^I levelled my (.+?) skill, I am now level (\d+)\.$/, (_, skill, level) => `${skill} osiąga poziom ${level}.`, 'details'],
  [/^I found (?:an? |some |the )?(.+?)\.?$/, (_, item) => `Zdobyto przedmiot: ${item}.`],
  [/^(\d+) Quest Points obtained\.?$/, (_, points) => `Zdobyto ${points} punktów questowych.`],
  [/^Quest complete: (.+?)\.*$/, (_, quest) => `Ukończono quest: ${quest}.`],
  [/^(\d+)XP in (.+?)\.?$/, (_, xp, skill) => `${formatXP(Number(xp))} XP w umiejętności ${skill}.`],
];

function describeEvent(event) {
  const kill = parseKill(event.text);
  if (kill) return killText(kill);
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
const chatDate = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
const pluralRules = new Intl.PluralRules('pl-PL');
function plural(count, forms) {
  // forms: [1, 2–4, 5+], np. ['wpis', 'wpisy', 'wpisów'].
  const rule = pluralRules.select(count);
  return `${number.format(count)} ${rule === 'one' ? forms[0] : rule === 'few' ? forms[1] : forms[2]}`;
}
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
// Kolejność z zakładki statystyk w grze: trzy kolumny czytane wierszami.
const gameSkillOrder = [
  'Attack', 'Constitution', 'Mining', 'Strength', 'Agility', 'Smithing', 'Defence', 'Herblore', 'Fishing',
  'Ranged', 'Thieving', 'Cooking', 'Prayer', 'Crafting', 'Firemaking', 'Magic', 'Fletching', 'Woodcutting',
  'Runecrafting', 'Slayer', 'Farming', 'Construction', 'Hunter', 'Summoning', 'Dungeoneering', 'Divination',
  'Invention', 'Archaeology', 'Necromancy',
];
const skillView = () => get('skill-list').dataset.view;
// hasCape: 99, czyli skillcape. isMaxed: prawdziwy limit umiejętności, powyżej są już tylko poziomy wirtualne.
const hasCape = skill => finite(skill.level) && skill.level >= capeLevel;
const isMaxed = skill => finite(skill.level) && skill.level >= skillCap(skill.name);

function renderSkills(skills) {
  profileSkills = skills;
  const { key: sort, direction } = skillSort;
  const value = skill => sort === 'progress' ? (levelProgress(skill.name, skill.xp)?.fraction ?? -1) : skill[sort];
  const ordered = [...skills].sort((a, b) => {
    if (skillView() === 'classic') return gameSkillOrder.indexOf(a.name) - gameSkillOrder.indexOf(b.name);
    if (sort === 'name') return direction * alphabet.compare(a.name, b.name);
    const left = finite(value(a)) ? value(a) : -1;
    const right = finite(value(b)) ? value(b) : -1;
    if (left === -1 || right === -1) return right - left || alphabet.compare(a.name, b.name);
    return direction * (left - right) || alphabet.compare(a.name, b.name);
  });
  get('skill-count').textContent = `99+: ${skills.filter(hasCape).length} z ${skills.length}`;
  get('skill-count').title = 'Max Cape wymaga 99 w każdej umiejętności. Prawdziwy limit to 99, 110 albo 120, zależnie od umiejętności.';
  get('skill-list').replaceChildren(...ordered.map(skillCard));
}

function skillCard(skill) {
  const card = element('li', undefined, 'skill-card');
  const head = element('div', undefined, 'skill-card-head');
  const level = element('span', finite(skill.level) ? number.format(skill.level) : '—', 'skill-level');
  // Styl Old School pokazuje poziom jak dawna zakładka: aktualny / bazowy (API podaje tylko bazowy).
  if (finite(skill.level)) level.append(element('small', `/${number.format(skill.level)}`, 'skill-base'));
  if (hasCape(skill)) card.dataset.cape = '';
  if (isMaxed(skill)) card.dataset.maxed = '';
  head.append(skillLabel(skill.name), level);
  const xp = element('div', finite(skill.xp) ? formatXP(skill.xp) + ' XP' : 'Brak danych XP', 'skill-xp');
  card.append(head, xp);
  const progress = finite(skill.xp) ? levelProgress(skill.name, skill.xp) : null;
  const cap = skillCap(skill.name);
  const virtual = isMaxed(skill);
  const top = progress && !progress.next ? `Najwyższy poziom wirtualny (${progress.level})` : '';
  // Jeden opis dla najechania, fokusu i dotknięcia, więc zakładka statystyk niczego nie traci.
  card.dataset.tip = [
    skill.name,
    finite(skill.xp) ? `XP: ${number.format(Math.floor(skill.xp))}` : 'Brak danych XP',
    virtual ? `Prawdziwy limit: ${cap}` : hasCape(skill) ? `Poziom ${skill.level} z ${cap}` : '',
    virtual && progress?.next && progress.level > cap ? `Poziom wirtualny: ${progress.level}` : '',
    progress?.next
      ? `Następny poziom${virtual ? ' wirtualny' : ''} (${progress.next}): ${number.format(Math.ceil(skill.xp + progress.remaining))}`
      : top,
    progress?.next ? `Brakuje: ${number.format(Math.ceil(progress.remaining))}` : '',
    skill.rank ? `Ranga: #${number.format(skill.rank)}` : '',
  ].filter(Boolean).join('\n');
  card.tabIndex = 0;
  if (progress) {
    const bar = meter(progress.fraction, 'meter skill-meter');
    if (!progress.next) bar.dataset.full = '';
    const text = progress.next
      ? `${formatXP(progress.remaining)} do ${virtual ? 'wirt. ' : ''}${progress.next} · ${Math.floor(progress.fraction * 100)}%`
      : top;
    card.append(bar, element('div', text, 'progress-text'));
  }
  if (skill.rank) {
    const rank = element('div', `Ranga #${number.format(skill.rank)}`, 'skill-rank');
    card.append(rank);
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
  const gain = xpGain(player.current, base);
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
    const kill = event.type === 'rs_plog_npc_kill_count' && parseKill(event.text);
    if (!kill || kill.count === null) {
      groups.push({ event, entries: [event] });
      continue;
    }
    const key = kill.npc.toLowerCase();
    const group = kills.get(key);
    if (group) {
      group.entries.push(event);
      group.count += kill.count;
    } else {
      const created = { event, entries: [event], count: kill.count, npc: kill.npc };
      kills.set(key, created);
      groups.push(created);
    }
  }
  return groups;
}

const eventFilters = {
  all: () => true,
  levels: event => ['rs_plog_levelup_count', 'rs_plog_xp_milestone'].includes(event.type),
  quests: event => ['rs_plog_quest', 'rs_plog_qp_milestone'].includes(event.type),
  other: event => !eventFilters.levels(event) && !eventFilters.quests(event),
};
let eventFilter = 'all';
let profileEvents = [];
let profilePlayer;

// Linia czatu: awans z nazwą umiejętności na czerwono, reszta zwykłym tekstem.
function chatText(event) {
  const line = element('p');
  const level = event.type === 'rs_plog_levelup_count' && event.details?.match(eventPatterns[0][0]);
  if (level) {
    line.append('Awans! ', element('b', level[1]), ` osiąga poziom ${level[2]}.`);
  } else {
    line.textContent = describeEvent(event);
  }
  return line;
}

function renderLevelBanner(events) {
  const banner = get('level-banner');
  const latest = events.find(event => event.type === 'rs_plog_levelup_count' && event.details?.match(eventPatterns[0][0]));
  const [, name, gained] = latest?.details.match(eventPatterns[0][0]) ?? [];
  const skill = skillAliases.get(name?.toLowerCase());
  banner.hidden = !skill;
  if (!skill) return;
  const xp = profilePlayer?.current.skills[skill];
  const level = profilePlayer?.current.levels[skill];
  const progress = finite(xp) ? levelProgress(skill, xp) : null;
  const now = finite(level) && level > Number(gained) ? level : Number(gained);
  get('level-banner-level').textContent = number.format(now);
  get('level-banner-text').textContent = `${shortDate.format(new Date(latest.date))}: Twój poziom ${skill} wynosi teraz ${now}.` +
    (progress?.next ? ` Do ${progress.next} brakuje ${formatXP(progress.remaining)} XP.` : '');
}

function renderEvents(events = profileEvents) {
  profileEvents = events;
  function itemFor({ event, entries, count, npc }) {
    const item = element('li');
    const time = element('time', chatDate.format(new Date(event.date)));
    time.dateTime = event.date;
    time.title = date.format(new Date(event.date));
    const type = element('span', eventLabels[event.type] ?? 'Zdarzenie', 'event-type visually-hidden');
    item.dataset.type = type.dataset.type = event.type in eventLabels ? event.type.replace('rs_plog_', '') : 'other';
    const grouped = entries.length > 1;
    item.append(time, type, grouped ? element('p', killText({ count, npc })) : chatText(event));
    if (grouped) {
      const oldest = new Date(entries.at(-1).date);
      const note = element('small', `${entries.length} wpisów od ${shortDate.format(oldest)}`, 'event-group');
      note.title = entries.map(entry => `${date.format(new Date(entry.date))} · ${describeEvent(entry)}`).join('\n');
      item.append(note);
    }
    return item;
  }
  const shown = events.filter(eventFilters[eventFilter]);
  const groups = groupEvents(shown);
  get('event-count').textContent = plural(events.length, ['wpis', 'wpisy', 'wpisów']);
  get('event-count').title = groups.length < events.length ? `${number.format(groups.length)} pozycji po zgrupowaniu` : '';
  get('recent-events').replaceChildren(...groups.slice(0, 6).map(itemFor));
  get('past-events').replaceChildren(...groups.slice(6).map(itemFor));
  get('more-events').hidden = groups.length <= 6;
  if (shown.length === 0) {
    get('recent-events').append(element('li', events.length ? 'Brak wpisów tego rodzaju.' : 'Brak publicznych zdarzeń w odczycie.', 'chat-empty'));
  }
  renderLevelBanner(events);
}

for (const button of document.querySelectorAll('[data-event-filter]')) {
  button.addEventListener('click', () => {
    eventFilter = button.dataset.eventFilter;
    for (const other of document.querySelectorAll('[data-event-filter]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    renderEvents();
  });
}

function searchKey(text) {
  return text.toLocaleLowerCase('en').replace(/[’‘]/g, "'").trim();
}

function display(snapshot) {
  const { playerData, playerEvents } = snapshot;
  const player = preparePlayer(snapshot);
  const { current } = player;
  const skills = skillNames.filter(name => finite(current.skills[name]) || finite(current.levels[name]))
    .map(name => ({ name, xp: current.skills[name], level: current.levels[name], rank: current.ranks[name] }))
    .sort((a, b) => (b.xp ?? -1) - (a.xp ?? -1) || alphabet.compare(a.name, b.name));
  const events = (Array.isArray(playerEvents?.events) ? playerEvents.events : []).filter(e => Number.isFinite(Date.parse(e?.date)))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  get('activity').hidden = !Array.isArray(playerEvents?.events);
  get('player').textContent = playerData.name;
  document.title = `${playerData.name} · RS Helper`;
  get('chat-welcome').textContent = `Witaj w RS Helper. Oto najnowsze wieści o postaci ${playerData.name}.`;
  get('crest-letter').textContent = playerData.name.trim().charAt(0).toUpperCase();
  const time = element('time', date.format(new Date(snapshot.updatedAtUtc)));
  time.dateTime = snapshot.updatedAtUtc;
  get('snapshot').replaceChildren(document.createTextNode('Odczyt Jagex · '), time,
    document.createTextNode(' (czas polski)'));
  const level = completeTotal(current.levels);
  get('total-level').textContent = finite(level) ? number.format(level) : 'Brak danych';
  renderHeroBadges(current);
  get('skill-total').textContent = finite(level) ? number.format(level) : '—';
  get('total-xp').textContent = finite(current.total) ? formatXP(current.total) : 'Brak danych';
  get('total-xp').title = finite(current.total) ? number.format(current.total) : '';
  get('quest-points').textContent = Number.isFinite(playerData.qp) ? number.format(playerData.qp) : '—';
  get('quest-max').textContent = Number.isFinite(playerData.qp_max) ? ` / ${number.format(playerData.qp_max)}` : '';
  setMeter('qp-meter', playerData.qp, playerData.qp_max);
  renderTrend(player);
  profilePlayer = player;
  renderSkills(skills);
  updatePlanner(player, skills);
  historyView.update(player, skills);
  renderEvents(events);
  questView.update(player);
  renderMinigames(current);
}

// Poziom bojowy (liczony z poziomów) i ranga ogólna (gdy Worker ją podał) obok nicku, jak nad głową w grze.
function renderHeroBadges(current) {
  const badges = [];
  const badge = (icon, label, value, tip) => {
    const item = element('li', undefined, 'hero-badge');
    item.append(gameIcon(icon, 18), element('span', label), element('b', value));
    if (tip) item.title = tip;
    badges.push(item);
  };
  if (finite(current.combat)) badge('swords', 'Poziom bojowy', number.format(current.combat), 'Wzór z RS3: najwyższy styl walki, obrona, zdrowie, połowa modlitwy i przywołania. Maksimum to 152.');
  const rank = current.hiscores?.overall?.rank;
  if (rank) badge('trophy', 'Ranga', '#' + number.format(rank), 'Miejsce w ogólnym rankingu HiScores (poziom całkowity, potem XP).');
  get('hero-badges').replaceChildren(...badges);
  get('hero-badges').hidden = !badges.length;
}

function showDemoProfile() {
  get('lookup-loading').hidden = true;
  showProfile();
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
    const firstView = get('profile').hidden;
    if (firstView) showDemoProfile();
    if (latestSnapshot !== snapshot.updatedAtUtc) {
      display({ ...snapshot, archiveHistory });
      latestSnapshot = snapshot.updatedAtUtc;
    }
    if (firstView) scrollToLinkedSection();
    notice.hidden = true;
  } catch {
    if (activeName || pendingSearch || demoSuspended) return;
    showDemoProfile();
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
const pageTitle = document.title;
const isDemoName = name => /^vicky[ _-]y$/i.test(name);

// Gdy sekcje mają własny rząd, przyklejony zostaje tylko on: nagłówek przesuwa się o wysokość pierwszego rzędu.
function measureNavOffset() {
  const nav = get('profile-nav');
  const header = document.querySelector('header.top');
  const offset = nav.hidden ? 0 : Math.max(0, nav.getBoundingClientRect().top - header.getBoundingClientRect().top - 6);
  const root = document.documentElement.style;
  root.setProperty('--nav-offset', `${Math.round(offset)}px`);
  root.setProperty('--sticky-height', nav.hidden ? '0px' : `${Math.round(header.offsetHeight - offset)}px`);
}
window.addEventListener('resize', measureNavOffset, { passive: true });

function showProfile() {
  get('profile').hidden = false;
  get('profile-nav').hidden = false;
  requestAnimationFrame(() => {
    markCurrentSection();
    measureNavOffset();
  });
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
// Co jest teraz na ekranie: 'demo', 'nick:…' albo '' (sama wyszukiwarka). Porównujemy to z adresem przy „Wstecz”.
let shownKey = '';
const playerKey = name => 'nick:' + nickKey(name);
function urlKey() {
  const query = new URLSearchParams(location.search);
  if (query.get('demo') === '1') return 'demo';
  const name = query.get('nick')?.trim();
  return name ? playerKey(name) : '';
}
// Odczyty z tej wizyty: „Wstecz” do poprzedniego gracza pokazuje go od razu, bez czekania na serwer.
const visited = new Map();
function rememberSnapshot(name, snapshot) {
  const key = playerKey(name);
  visited.delete(key);
  visited.set(key, snapshot);
  if (visited.size > 10) visited.delete(visited.keys().next().value);
}

// Każdy wyszukany gracz dostaje własny wpis w historii przeglądarki; po błędzie następna próba go zastępuje.
function setPlayerUrl(name) {
  if (location.hash === '#compare') return;
  const page = new URL(location.href);
  const replace = urlKey() === playerKey(name) || get('search-status').dataset.failed !== undefined;
  page.searchParams.delete('demo');
  page.searchParams.set('nick', name);
  if (urlKey() !== playerKey(name)) page.hash = '';
  window.history[replace ? 'replaceState' : 'pushState'](null, '', page);
}

function showPlayer(name, snapshot, background = false) {
  if (activeName.toLowerCase() !== name.toLowerCase()) {
    questView.reset();
    historyView.reset();
  }
  const firstView = !activeName;
  activeName = name;
  shownKey = playerKey(name);
  latestSnapshot = snapshot.updatedAtUtc;
  if (!background) get('lookup').hidden = true;
  showProfile();
  display(snapshot);
  const message = profileStatus(snapshot);
  const notice = get('load-error');
  notice.textContent = message;
  notice.hidden = !message.includes('Dane częściowe.');
  get('search-status').textContent = message;
  if (!background) {
    get('player').focus({ preventScroll: true });
    if (!(firstView && scrollToLinkedSection())) window.scrollTo(0, 0);
  }
}

// Link z sekcją (np. ?nick=…#quests) działa dopiero po wczytaniu danych, bo wcześniej sekcji nie ma na ekranie.
function scrollToLinkedSection() {
  const link = navLinks.find(item => item.hash === location.hash && item.hash !== '#profile');
  const section = link && navTarget(link);
  if (!section?.offsetHeight) return false;
  measureNavOffset();
  section.scrollIntoView();
  return true;
}

// „Wstecz” i „Dalej”: pokazujemy to, co mówi adres.
function restoreFromUrl() {
  const target = urlKey();
  if (target === shownKey) return;
  if (target === 'demo') {
    location.reload();
    return;
  }
  pendingSearch?.abort();
  pendingSearch = undefined;
  get('lookup-loading').hidden = true;
  get('search-help').hidden = true;
  const status = get('search-status');
  delete status.dataset.state;
  delete status.dataset.failed;
  const name = new URLSearchParams(location.search).get('nick')?.trim() ?? '';
  get('player-name').value = name;
  if (target && visited.has(target)) {
    showPlayer(name, visited.get(target));
  } else if (target) {
    searchPlayer(name);
  } else {
    activeName = shownKey = '';
    status.textContent = '';
    get('profile').hidden = get('profile-nav').hidden = true;
    get('lookup').hidden = false;
  }
}
let demoSuspended = false;

function showSearchError(name, { message, hint, retry }) {
  get('search-status').textContent = message;
  const help = get('search-help');
  const actions = element('div', undefined, 'search-actions');
  if (retry) {
    const again = element('button', 'Spróbuj ponownie');
    again.type = 'button';
    again.addEventListener('click', () => searchPlayer(name));
    actions.append(again);
  }
  help.replaceChildren(...(hint ? [element('p', hint)] : []), ...(retry ? [actions] : []));
  help.hidden = !hint && !retry;
  get('search-status').dataset.state = 'error';
}

async function searchPlayer(name, background = false) {
  pendingSearch?.abort();
  const request = new AbortController();
  pendingSearch = request;
  demoSuspended = true;
  const status = get('search-status');
  if (!background) {
    get('search-help').hidden = true;
    delete get('search-status').dataset.state;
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
    rememberSnapshot(name, snapshot);
    if (!background) setPlayerUrl(name);
    delete status.dataset.failed;
    showPlayer(name, snapshot, background);
  } catch (error) {
    if (!request.signal.aborted && !background) {
      // Adres i tytuł nie mogą dalej wskazywać poprzedniego gracza; „Wstecz” do niego wraca.
      setPlayerUrl(name);
      activeName = '';
      shownKey = playerKey(name);
      status.dataset.failed = '';
      if (location.hash !== '#compare') document.title = pageTitle;
      showSearchError(name, requestError(error));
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
get('profile-share').addEventListener('click', () => {
  if (profilePlayer) openShare(profileShare(profilePlayer, profileSkills));
});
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
// Zakładka statystyk jak w grze jest domyślna, a karty z paskami to drugi widok; wybór jest zapamiętany.
const viewButtons = document.querySelectorAll('[data-skill-view]');
function applySkillView(view) {
  get('skill-list').dataset.view = view;
  get('skill-gains').hidden = view !== 'gains';
  for (const button of viewButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.skillView === view));
  }
  if (profileSkills.length) renderSkills(profileSkills);
}
let savedSkillView;
try { savedSkillView = localStorage.getItem('rs-helper:skill-view'); } catch {}
applySkillView(['cards', 'gains'].includes(savedSkillView) ? savedSkillView : 'classic');
for (const button of viewButtons) {
  button.addEventListener('click', () => {
    applySkillView(button.dataset.skillView);
    try { localStorage.setItem('rs-helper:skill-view', button.dataset.skillView); } catch {}
  });
}
// Dwa style (RuneScape 3 i Old School), każdy z motywem podstawowym i Astral; oba wybory są zapamiętane.
const themeColors = {
  rs3: { gielinor: '#14120f', astral: '#0c1720' },
  classic: { gielinor: '#4e321a', astral: '#1b2140' },
};
const themeButtons = document.querySelectorAll('[data-theme-option]');
const styleButtons = document.querySelectorAll('[data-style-option]');
function paintChrome() {
  const { style, theme } = document.documentElement.dataset;
  document.querySelector('meta[name="theme-color"]').content = themeColors[style]?.[theme] ?? themeColors.rs3.gielinor;
}
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  for (const button of themeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.themeOption === theme));
  }
  paintChrome();
}
function applyStyle(style) {
  document.documentElement.dataset.style = style;
  get('skin-rs3').media = style === 'rs3' ? 'all' : 'not all';
  get('skin-classic').media = style === 'classic' ? 'all' : 'not all';
  for (const button of styleButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.styleOption === style));
  }
  paintChrome();
}
let savedStyle;
try { savedStyle = localStorage.getItem('rs-helper:style'); } catch {}
applyStyle(savedStyle === 'classic' ? 'classic' : 'rs3');
for (const button of styleButtons) {
  button.addEventListener('click', () => {
    const style = button.dataset.styleOption;
    applyStyle(style);
    try { localStorage.setItem('rs-helper:style', style); } catch {}
    hideTouchTip();
    // Wykres czyta kolory ze stylu, więc rysujemy go od nowa, gdy nowy arkusz już działa.
    if (!get('profile').hidden) requestAnimationFrame(() => { historyView.render(); measureNavOffset(); });
  });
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
// Bladożółty dymek jak w grze. Elementy z data-tip pokazują go po najechaniu, fokusie
// i dotknięciu; elementy z title dostają go po dotknięciu, bo ekrany dotykowe nie mają kursora.
const touchTip = element('div', undefined, 'touch-tip');
touchTip.setAttribute('role', 'status');
touchTip.hidden = true;
document.body.append(touchTip);
let touchTipSource = null;
function hideTouchTip() {
  touchTip.hidden = true;
  touchTipSource = null;
}
function showTip(source, text) {
  touchTipSource = source;
  touchTip.textContent = text;
  touchTip.hidden = false;
  const box = source.getBoundingClientRect();
  const left = Math.min(Math.max(8, box.left + box.width / 2 - touchTip.offsetWidth / 2), innerWidth - touchTip.offsetWidth - 8);
  const above = box.top - touchTip.offsetHeight - 8;
  touchTip.style.left = `${left + scrollX}px`;
  touchTip.style.top = `${(above > 8 ? above : box.bottom + 8) + scrollY}px`;
}
document.addEventListener('click', event => {
  if (!matchMedia('(hover: none)').matches) return;
  const tipped = event.target.closest?.('[data-tip]');
  const source = tipped ?? event.target.closest?.('[title]');
  const text = tipped ? tipped.dataset.tip : source?.title;
  if (!text || (!tipped && source.closest('button, a, input, label, summary')) || source === touchTipSource) {
    hideTouchTip();
    return;
  }
  showTip(source, text);
});
// Dotknięcie najpierw daje fokus, a potem kliknięcie. Dymek otwiera wtedy samo kliknięcie, inaczej od razu by go zamknęło.
let touching = false;
document.addEventListener('pointerdown', event => {
  touching = event.pointerType !== 'mouse' && matchMedia('(hover: none)').matches;
}, true);
document.addEventListener('keydown', () => { touching = false; }, true);
for (const [type, show] of [['pointerover', true], ['focusin', true], ['pointerout', false], ['focusout', false]]) {
  document.addEventListener(type, event => {
    if (type.startsWith('pointer') && event.pointerType !== 'mouse') return;
    if (type === 'focusin' && touching) return;
    const source = event.target.closest?.('[data-tip]');
    if (!source) return;
    if (show) showTip(source, source.dataset.tip);
    else if (!source.contains(event.relatedTarget)) hideTouchTip();
  });
}
window.addEventListener('resize', hideTouchTip);

// Zakładka sekcji, którą właśnie czytasz, świeci się jak wybrana zakładka w grze.
const navLinks = [...document.querySelectorAll('#profile-nav a')];
const navTarget = link => get(link.hash === '#profile' ? 'player-card' : link.hash.slice(1));
let navFrame = 0;
let shownTab = null;

// Na telefonie rząd zakładek się przewija: sam ustawia aktywną na środku, a po ręcznym przesunięciu
// bez wybrania zakładki wraca do niej po chwili. Ruch liczy tłumiona sprężyna, więc lekko dobija do celu,
// a zmiana sekcji w trakcie tylko przekierowuje rozpęd, bez szarpnięcia.
function createTabStrip(nav) {
  const returnDelay = 1400;
  const stiffness = 130;
  const damping = 17;
  let tab = null;
  let position = 0;
  let speed = 0;
  let frame = 0;
  let before = 0;
  let timer = 0;
  let touching = false;
  let written = -1;

  const range = () => nav.scrollWidth - nav.clientWidth;
  function target() {
    const box = tab.getBoundingClientRect();
    const strip = nav.getBoundingClientRect();
    const centred = nav.scrollLeft + box.left - strip.left - (strip.width - box.width) / 2;
    return Math.max(0, Math.min(range(), centred));
  }
  function write(value) {
    nav.scrollLeft = value;
    written = nav.scrollLeft;
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    speed = 0;
  }
  function step(now) {
    // Krótkie, stałe kroki trzymają sprężynę stabilną także przy zgubionych klatkach.
    const goal = target();
    let left = Math.min(.064, (now - before) / 1000);
    before = now;
    while (left > 0) {
      const dt = Math.min(.004, left);
      speed += ((goal - position) * stiffness - speed * damping) * dt;
      position += speed * dt;
      left -= dt;
    }
    if (Math.abs(goal - position) < .5 && Math.abs(speed) < 8) {
      write(goal);
      stop();
      return;
    }
    write(position);
    frame = requestAnimationFrame(step);
  }
  function centre() {
    clearTimeout(timer);
    if (!tab || touching || range() <= 0) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      write(target());
      return;
    }
    if (frame) return;
    position = nav.scrollLeft;
    before = performance.now();
    frame = requestAnimationFrame(step);
  }
  function returnLater() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // Kto chodzi po zakładkach klawiaturą, temu pasek nie ucieka spod fokusu.
      if (nav.querySelector(':focus-visible')) returnLater();
      else centre();
    }, returnDelay);
  }
  nav.addEventListener('touchstart', () => {
    touching = true;
    clearTimeout(timer);
    stop();
  }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    nav.addEventListener(type, () => {
      touching = false;
      returnLater();
    }, { passive: true });
  }
  nav.addEventListener('wheel', stop, { passive: true });
  nav.addEventListener('scroll', () => {
    nav.toggleAttribute('data-scrolled', nav.scrollLeft > 4);
    // Własny ruch pomijamy; każde inne przewinięcie (także rozpęd po puszczeniu palca) odsuwa powrót.
    if (frame || Math.abs(nav.scrollLeft - written) < 2) return;
    if (!touching) returnLater();
  }, { passive: true });
  window.addEventListener('resize', centre, { passive: true });
  return { follow(next) { tab = next; centre(); } };
}
const tabStrip = createTabStrip(get('profile-nav'));
function markCurrentSection() {
  navFrame = 0;
  if (get('profile').hidden) return;
  // Przyklejony panel statystyk z boku jest zawsze widoczny, więc nie wskazuje miejsca czytania.
  const sideSticky = getComputedStyle(get('skills').parentElement).position === 'sticky';
  const line = innerHeight * 0.3;
  const passed = navLinks
    .map(link => ({ link, box: navTarget(link)?.getBoundingClientRect() }))
    .filter(({ link, box }) => box && box.height && !(sideSticky && link.hash === '#skills') && box.top <= line)
    .sort((a, b) => a.box.top - b.box.top);
  const current = passed.at(-1)?.link ?? navLinks[0];
  for (const link of navLinks) {
    if (link === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  if (current !== shownTab) tabStrip.follow(current);
  shownTab = current;
}
for (const type of ['scroll', 'resize']) {
  window.addEventListener(type, () => { navFrame ||= requestAnimationFrame(markCurrentSection); }, { passive: true });
}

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
  shownKey = 'demo';
  get('lookup').hidden = location.hash !== '#lookup';
  // Puste sekcje nie pokazują się przed danymi, żeby strona nie skakała; do tego czasu widać szkielet.
  get('lookup-loading').hidden = false;
  get('profile-nav').hidden = false;
  // Dane przykładowego profilu zmieniają się kilka razy na dobę, więc otwarta karta sprawdza je co 10 minut,
  // a karta w tle wcale. Po powrocie do karty sprawdzamy od razu, jeśli minęło 10 minut.
  const demoRefreshMs = 600_000;
  let lastDemoRefresh = Date.now();
  const demoTick = () => { lastDemoRefresh = Date.now(); refresh(); };
  refresh();
  window.setInterval(() => { if (!document.hidden) demoTick(); }, demoRefreshMs);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastDemoRefresh >= demoRefreshMs) demoTick();
  });
}
window.setInterval(() => {
  if (activeName && !pendingSearch && !document.hidden) searchPlayer(activeName, true);
}, 300_000);
