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
  rs_plog_npc_defeat: 'Boss',
  rs_plog_item_drop: 'Drop',
  rs_plog_special_event: 'Zdarzenie',
  rs_plog_dungeons_deepest_level: 'Daemonheim',
  rs_plog_dungeons_boss_kills: 'Daemonheim',
  rs_plog_dungeons_found_book: 'Daemonheim',
  rs_plog_dungeons_spend_token: 'Daemonheim',
  rs_plog_levelup_all_milestone: 'Poziom',
  rs_plog_levelup_total_milestone: 'Poziom',
  rs_plog_item_found: 'Drop',
  rs_plog_item_found_nowhere: 'Drop',
  rs_plog_wof_drop: 'Treasure Hunter',
  rs_plog_finished_trail: 'Clue scroll',
  rs_plog_champions_challenge: 'Wyzwanie',
  rs_plog_music_milestone: 'Muzyka',
};
const eventTranslations = new Map([
  ['Completed a tetracompass.', 'Ukończono tetracompass.'],
  ['I killed a boss monster in Daemonheim.', 'Pokonano bossa w Daemonheim.'],
  ['Solved an archaeological mystery.', 'Rozwiązano zagadkę archeologiczną.'],
  ['Visited my Clan Citadel.', 'Odwiedzono Clan Citadel.'],
  ['Capped at my Clan Citadel.', 'Osiągnięto tygodniowy limit surowców w Clan Citadel.'],
  ['Unlocked all spells on the Livid Farm.', 'Odblokowano wszystkie czary z Livid Farm.'],
  ['Completed the Fight Kiln', 'Ukończono Fight Kiln.'],
  ['I built the statue of Dahmaroc in my house.', 'Postawiono w domu posąg Dahmaroca.'],
  ['Holiday treasure trail completed.', 'Ukończono świąteczny clue scroll.'],
  ['Large amount of coins obtained.', 'Wygrano dużo monet w Treasure Hunter.'],
]);

// Jagex podaje jedno zabójstwo bez liczby („I killed  Nex.”), a kilka w liczbie mnogiej („I killed 4 Nexes.”).
// Zwracamy zawsze nazwę bossa z gry, żeby oba zapisy trafiły do jednej grupy.
const pluralBosses = new Map([
  ['nexes', 'Nex'], ["croesus's", 'Croesus'], ['lords & ladies ghrazi', 'Lord & Lady Ghrazi'],
  ['zemouregals & vorkaths', 'Zemouregal & Vorkath'],
  ['dagannoth king', 'Dagannoth Kings'],
  // Te nazwy kończą się na „s” także w grze; końcówki -os, -us, -is i -ss rozpoznaje parseKill (Telos, Osseous).
  ['dagannoth kings', 'Dagannoth Kings'], ['gate of elidinis', 'Gate of Elidinis'], ['croesus', 'Croesus'],
  ['seiryus', 'Seiryu'], ['twin furies', 'Twin Furies'], ['barrows brothers', 'Barrows Brothers'],
]);
function parseKill(text) {
  if (eventTranslations.has(text)) return null;
  const defeat = text?.match(/^I defeated (?:an? |the )?(.+?)(?: (\d+) times)?\.?$/i);
  if (defeat) return { count: Number(defeat[2] ?? 1), npc: defeat[1] };
  const match = text?.match(/^I killed\s+(?:(\d+|many)\s+)?(?:(?:an?|the)\s+)?(.+?)\.?$/i);
  if (!match) return null;
  const [, amount, raw] = match;
  const count = amount === 'many' ? null : Number(amount ?? 1);
  if (/^boss monsters in Daemonheim$/i.test(raw)) return { count, npc: 'bossy w Daemonheim' };
  const hard = /^\(Hard mode\)\s+/i.test(raw);
  let npc = raw.replace(/^\(Hard mode\)\s+/i, '');
  npc = pluralBosses.get(npc.toLowerCase()) ?? (amount ? npc.replace(/(?<![ouis])s$/, '') : npc);
  // Tytuł po przecinku pojawia się tylko przy jednym zabójstwie: „Kerapac, the bound”, ale „4 Kerapacs”.
  npc = npc.replace(/, .+$/, '');
  return { count, npc: hard ? `${npc} (hard mode)` : npc };
}
const killText = ({ count, npc }) => count === null ? `Pokonano wiele razy: ${npc}.`
  : `Pokonano: ${npc}${count > 1 ? ` ×${number.format(count)}` : ''}.`;
const clueTiers = { Easy: 'easy', Medium: 'medium', Hard: 'hard', Elite: 'elite', Master: 'master' };
// Jagex writes the adventurer's log in English; known phrasings get a Polish line.
const eventPatterns = [
  [/^I levelled my (.+?) skill, I am now level (\d+)\.$/, (_, skill, level) => `${skill} osiąga poziom ${level}.`, 'details'],
  [/^I found (.+?), the (.+?) pet\.?$/, (_, pet, source) => `Zdobyto peta: ${pet} (${source}).`],
  [/^I found (?:an? |some |the )?(?:pair of )?(.+?)\.?$/, (_, item) => `Zdobyto: ${item}.`],
  [/^(\d+) Quest Points obtained\.?$/, (_, points) => `Masz już ${points} Quest Points.`],
  [/^Quest complete: (.+?)\.*$/, (_, quest) => `Ukończono quest: ${quest}.`],
  [/^Dungeon floor (\d+) reached\.?$/, (_, floor) => `Daemonheim: nowe najgłębsze piętro ${floor}.`],
  [/^Levelled all skills over (\d+)\.?$/, (_, level) => `Każdy skill ma już co najmniej poziom ${level}.`],
  [/^(\d+) Total levels gained\.?$/, (_, level) => `Total level ${level}.`],
  [/^(\d+) songs unlocked\.?$/, (_, count) => `Masz już ${plural(Number(count), ['utwór', 'utwory', 'utworów'])} z gry.`],
  [/^Daemonheim's history uncovered, (\d+) volumes? found\.?$/, (_, count) => `Daemonheim: masz już ${plural(Number(count), ['tom', 'tomy', 'tomów'])} historii.`],
  [/^Reached Clan Fealty (\d+)\.?$/, (_, rank) => `Osiągnięto Clan Fealty ${rank}.`],
  [/^Earnt my (.+?) qualification\.?$/, (_, rank) => `Archaeology: zdobyto kwalifikację ${rank}.`],
  [/^Fully restored a collection of (.+?) artefacts\.?$/, (_, set) => `Archaeology: odnowiono całą kolekcję artefaktów ${set}.`],
  [/^Maintained Clan Fealty (\d+)\.?$/, (_, rank) => `Utrzymano Clan Fealty na randze ${rank}.`],
  [/^(Easy|Medium|Hard|Elite|Master) treasure trail completed\.?$/, (_, tier) => `Ukończono ${clueTiers[tier]} clue scroll.`],
  [/^Challenged by (?:the )?(.+? Champion)\.?$/, (_, champion) => `Wyzwanie rzuca ${champion}.`],
  [/^(.+?)( prayer)? bought\.$/, (_, name, prayer) => `Kupiono za tokeny z Daemonheim: ${prayer ? 'prayer ' : ''}${name}.`],
  [/^(\d+)XP in (.+?)\.?$/, (_, xp, skill) => `${formatXP(Number(xp))} XP w ${skill}.`],
];

function describeEvent(event) {
  const kill = parseKill(event.text);
  if (kill) return killText(kill);
  if (eventTranslations.has(event.text)) return eventTranslations.get(event.text);
  if (event.type === 'rs_plog_wof_drop') return `Wygrano w Treasure Hunter: ${event.text.replace(/ obtained\.?$/, '')}.`;
  for (const [pattern, format, field = 'text'] of eventPatterns) {
    const match = event[field]?.match(pattern);
    if (match) return format(...match);
  }
  // „I've done a special event.” nic nie mówi; treść jest dopiero w opisie.
  if (event.text === "I've done a special event." && event.details) return describeEvent({ ...event, text: event.details });
  return event.text;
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
// Dziennik nieaktywnej postaci sięga kilka lat wstecz, więc data spoza bieżącego roku dostaje rok.
const warsawYear = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Warsaw', year: 'numeric' });
const isThisYear = time => warsawYear.format(time) === warsawYear.format(Date.now());
const oldChatDate = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', year: 'numeric' });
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

let profileSkills = [];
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
  const ordered = [...skills].sort((a, b) => gameSkillOrder.indexOf(a.name) - gameSkillOrder.indexOf(b.name));
  get('skill-count').textContent = `99+: ${skills.filter(hasCape).length} z ${skills.length}`;
  get('skill-count').title = 'Max Cape wymaga 99 w każdym skillu. Prawdziwy limit to 99, 110 albo 120, zależnie od skilla.';
  const nearest = nearestLevels(skills, 1)[0];
  get('skill-list').replaceChildren(...ordered.map(skill => skillCard(skill, nearest?.skill === skill ? nearest.progress : null)));
}

// Kafelek jak w zakładce z gry. Dotknięcie otwiera kartę umiejętności, a dymek po najechaniu to szybki podgląd dla myszy.
function skillCard(skill, near) {
  const card = element('li', undefined, 'skill-card');
  const head = element('div', undefined, 'skill-card-head');
  const level = element('span', finite(skill.level) ? number.format(skill.level) : '—', 'skill-level');
  if (hasCape(skill)) card.dataset.cape = '';
  if (isMaxed(skill)) card.dataset.maxed = '';
  head.append(skillLabel(skill.name), level);
  const progress = finite(skill.xp) ? levelProgress(skill.name, skill.xp) : null;
  const cap = skillCap(skill.name);
  const virtual = isMaxed(skill);
  const open = element('button', undefined, 'skill-open');
  open.type = 'button';
  open.setAttribute('aria-haspopup', 'dialog');
  open.setAttribute('aria-label', `${skill.name}${finite(skill.level) ? ` ${skill.level}` : ''}: karta skilla`);
  open.addEventListener('click', () => { hideTouchTip(); openSkillCard(skill.name); });
  open.dataset.tip = [
    skill.name,
    finite(skill.xp) ? `XP: ${number.format(Math.floor(skill.xp))}` : 'Brak danych XP',
    virtual ? `Prawdziwy limit: ${cap}` : hasCape(skill) ? `Poziom ${skill.level} z ${cap}` : '',
    virtual && progress?.next && progress.level > cap ? `Poziom wirtualny: ${progress.level}` : '',
    progress?.next
      ? `Następny poziom${virtual ? ' wirtualny' : ''} (${progress.next}): ${number.format(Math.ceil(skill.xp + progress.remaining))}`
      : progress ? `Najwyższy poziom wirtualny (${progress.level})` : '',
    progress?.next ? `Brakuje: ${number.format(Math.ceil(progress.remaining))}` : '',
    skill.rank ? `Ranga: #${number.format(skill.rank)}` : '',
  ].filter(Boolean).join('\n');
  card.append(head);
  if (progress) {
    const bar = meter(progress.fraction, 'meter skill-meter');
    if (!progress.next) bar.dataset.full = '';
    card.append(bar);
  }
  // Skill najbliżej awansu ma podpis, więc widać, że kafelki coś mówią.
  if (near) card.append(element('span', `${Math.floor(near.fraction * 100)}%`, 'skill-near'));
  card.append(open);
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
// Ten sam boss albo ten sam drop to jeden wiersz z sumą, a nie kilka jednakowych.
function tally(event) {
  if (['rs_plog_npc_kill_count', 'rs_plog_npc_defeat'].includes(event.type)) {
    const kill = parseKill(event.text);
    return kill && kill.count !== null ? { key: `kill:${kill.npc.toLowerCase()}`, count: kill.count, text: count => killText({ ...kill, count }) } : null;
  }
  if (!/^rs_plog_item_/.test(event.type)) return null;
  const line = describeEvent(event);
  return { key: line.toLowerCase(), count: 1, text: count => line.replace(/\.$/, ` ×${number.format(count)}.`) };
}

function groupEvents(events) {
  const groups = [];
  const seen = new Map();
  for (const event of events) {
    const row = tally(event);
    const group = row && seen.get(row.key);
    if (group) {
      group.entries.push(event);
      group.count += row.count;
      continue;
    }
    const created = { event, entries: [event], count: row?.count, text: row?.text };
    if (row) seen.set(row.key, created);
    groups.push(created);
  }
  return groups;
}

const eventFilters = {
  all: () => true,
  levels: event => ['rs_plog_levelup_count', 'rs_plog_levelup_all_milestone', 'rs_plog_levelup_total_milestone', 'rs_plog_xp_milestone'].includes(event.type),
  quests: event => ['rs_plog_quest', 'rs_plog_qp_milestone'].includes(event.type),
  other: event => !eventFilters.levels(event) && !eventFilters.quests(event),
};
let eventFilter = 'all';
let profileEvents = [];
let profilePlayer;
let chronicleFor = '';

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

function renderEvents(events = profileEvents) {
  profileEvents = events;
  function itemFor({ event, entries, count, text }) {
    const item = element('li');
    const time = element('time', (isThisYear(Date.parse(event.date)) ? chatDate : oldChatDate).format(new Date(event.date)));
    time.dateTime = event.date;
    time.title = date.format(new Date(event.date));
    const type = element('span', eventLabels[event.type] ?? 'Zdarzenie', 'event-type visually-hidden');
    item.dataset.type = type.dataset.type = event.type in eventLabels ? event.type.replace('rs_plog_', '') : 'other';
    const grouped = entries.length > 1;
    // Wpis o queście po dotknięciu pokazuje oryginalny opis z gry.
    if (!grouped && event.type === 'rs_plog_quest' && event.details) {
      const story = element('details', undefined, 'event-story');
      const summary = element('summary');
      summary.append(...chatText(event).childNodes);
      const quote = element('blockquote', event.details);
      quote.lang = 'en';
      story.append(summary, quote);
      item.append(time, type, story);
    } else item.append(time, type, grouped ? element('p', text(count)) : chatText(event));
    if (grouped) {
      const oldest = new Date(entries.at(-1).date);
      const note = element('small', `${plural(entries.length, ['wpis', 'wpisy', 'wpisów'])} od ${(isThisYear(oldest) ? shortDate : oldChatDate).format(oldest)}`, 'event-group');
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
  const events = joinEvents(snapshot.archiveEvents ?? [], Array.isArray(playerEvents?.events) ? playerEvents.events : []);
  get('activity').hidden = !Array.isArray(playerEvents?.events);
  get('player').textContent = playerData.name;
  // Odczyt, który przyszedł w trakcie pojedynku, nie zmienia tytułu ani przewinięcia porównania.
  if (location.hash !== '#compare') document.title = `${playerData.name} · RS Helper`;
  get('chat-welcome').textContent = `Witaj w RS Helper. Oto wpisy z gry o postaci ${playerData.name}.`;
  get('crest-letter').textContent = playerData.name.trim().charAt(0).toUpperCase();
  const time = element('time', date.format(new Date(snapshot.updatedAtUtc)));
  time.dateTime = snapshot.updatedAtUtc;
  get('snapshot').replaceChildren(document.createTextNode('Odczyt Jagex · '), time,
    document.createTextNode(' (czas polski)'));
  const level = completeTotal(current.levels);
  get('total-level').textContent = finite(level) ? number.format(level) : 'Brak danych';
  player.account = accountStatus(player, events);
  renderHeroBadges(current, snapshot.hiscores === null, player.account);
  get('total-xp').textContent = finite(current.total) ? formatXP(current.total) : 'Brak danych';
  get('total-xp').title = finite(current.total) ? number.format(current.total) : '';
  get('quest-points').textContent = Number.isFinite(playerData.qp) ? number.format(playerData.qp) : '—';
  get('quest-max').textContent = Number.isFinite(playerData.qp_max) ? ` / ${number.format(playerData.qp_max)}` : '';
  setMeter('qp-meter', playerData.qp, playerData.qp_max);
  renderTrend(player);
  profilePlayer = player;
  const visit = recordVisit(player);
  renderMetal(player, visit?.levels);
  renderAway(player, visit);
  renderSkills(skills);
  updatePlanner(player, skills);
  historyView.update(player, skills);
  const chapters = renderChronicle(events);
  // Pełny dziennik jest zwinięty pod rozdziałami; bez rozdziałów otwiera się sam.
  if (chronicleFor !== nickKey(playerData.name)) get('chat-log').open = !chapters;
  chronicleFor = nickKey(playerData.name);
  renderEvents(events);
  questView.update(player);
  renderMinigames(current);
  // Cichy odczyt w tle i dane schowane za pojedynkiem niczego nie animują.
  const reading = `${nickKey(playerData.name)} ${snapshot.updatedAtUtc}`;
  if (reading !== shownReading && !get('profile').hidden && !document.body.classList.contains('comparing')) {
    revealData(get('profile'));
  }
  shownReading = reading;
  markBackLink();
}
let shownReading = '';

// W porównaniu link prowadzi z powrotem do postaci, którą gracz oglądał. Bez wczytanego profilu nie ma dokąd wracać.
function markBackLink() {
  const link = get('back-profile');
  link.hidden = get('profile').hidden;
  link.textContent = `← Profil ${get('player').textContent}`;
}

// Poziom bojowy (liczony z poziomów) i ranga ogólna (gdy Worker ją podał) obok nicku, jak nad głową w grze.
function renderHeroBadges(current, unranked, account) {
  const badges = [];
  const badge = (icon, label, value, tip) => {
    const item = element('li', undefined, 'hero-badge');
    item.append(gameIcon(icon, 18), element('span', label), element('b', value));
    if (tip) item.title = tip;
    badges.push(item);
  };
  if (finite(current.combat)) badge('swords', 'Combat level', number.format(current.combat), 'Wzór z RS3: najwyższy combat style, Defence, Constitution oraz połowa Prayer i Summoning. Maksimum to 152.');
  const rank = current.hiscores?.overall?.rank;
  if (rank) badge('trophy', 'Ranga', '#' + number.format(rank), 'Miejsce w ogólnym rankingu HiScores (total level, potem XP).');
  else if (unranked) badge('trophy', 'Ranga', 'brak', 'Jagex nie pokazuje tej postaci w HiScores, więc nie ma ona rang ani wyników minigier.');
  badge('hat', 'Konto', accountNames[account.kind], accountReason(account));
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
    const [response, archiveHistory, archiveEvents] = await Promise.all([
      earlyFetch('./vicky_y.json', { cache: 'no-cache' }), fetchArchivedHistory('Vicky_y'), fetchArchivedEvents('Vicky_y'),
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
      display({ ...snapshot, archiveHistory, archiveEvents });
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
// Wysokość bocznego panelu: wyższy niż okno przykleja się dolną krawędzią, więc nic z niego nie ginie pod ekranem.
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--side-height', `${Math.ceil(entry.borderBoxSize[0].blockSize)}px`);
}).observe(document.querySelector('.profile-side'));

function showProfile() {
  get('profile').hidden = false;
  get('profile-nav').hidden = false;
  requestAnimationFrame(() => {
    markCurrentSection();
    measureNavOffset();
  });
}

const hiscoresUrl = name => 'https://rs.runescape.com/hiscores/player/' + encodeURIComponent(name.replace(/[_ ]+/g, ' '));

function openLookup(name) {
  if (!validNick(name)) {
    // Podpowiedź i przycisk po poprzednim błędzie dotyczyły innego nicku.
    get('search-help').hidden = true;
    get('search-status').dataset.state = 'error';
    get('search-status').textContent = nickProblem(name);
    get('player-name').focus();
    return;
  }
  if (api) {
    searchPlayer(name);
  } else if (isDemoName(name)) {
    location.assign('?demo=1#profile');
  } else {
    location.assign(hiscoresUrl(name));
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
  snapshot.receivedAt = Date.now();
}
// Serwer i tak trzyma odpowiedź 5 minut, więc świeżego odczytu nie pobieramy drugi raz.
function recentSnapshot(name) {
  const snapshot = visited.get(playerKey(name));
  return snapshot && !snapshot.fromArchive && Date.now() - snapshot.receivedAt < 300_000 ? snapshot : null;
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

// Postać z listy ostatnich: świeży odczyt z tej wizyty pokazujemy od razu, inaczej pobieramy nowy.
function openRecent(name) {
  const snapshot = recentSnapshot(name);
  if (!snapshot) {
    openLookup(name);
    return;
  }
  pendingSearch?.abort();
  pendingSearch = undefined;
  demoSuspended = true;
  get('lookup-loading').hidden = get('search-help').hidden = true;
  setPlayerUrl(name);
  delete get('search-status').dataset.state;
  delete get('search-status').dataset.failed;
  changeView(() => showPlayer(name, snapshot));
}

function showPlayer(name, snapshot, background = false) {
  if (nickKey(activeName) !== nickKey(name)) {
    questView.reset();
    historyView.reset();
  }
  const firstView = !activeName;
  activeName = name;
  shownKey = playerKey(name);
  latestSnapshot = snapshot.updatedAtUtc;
  if (!background) {
    get('lookup').hidden = true;
    recordRecent(snapshot.playerData.name);
  }
  showProfile();
  display(snapshot);
  const message = profileStatus(snapshot);
  const notice = get('load-error');
  notice.textContent = message;
  notice.hidden = !snapshot.fromArchive && !message.includes('Dane częściowe.');
  get('search-status').textContent = message;
  if (!background && location.hash !== '#compare') {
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
  // Panel skilli z boku jest widoczny od razu, więc link do niego nie przewija strony.
  if (link.hash === '#skills' && sideWide.matches) {
    lightSidePanel();
    return false;
  }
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

function showSearchError(name, { message, hint, retry, hiscores }) {
  get('search-status').textContent = message;
  const help = get('search-help');
  const actions = element('div', undefined, 'search-actions');
  if (retry) {
    const again = element('button', 'Spróbuj ponownie');
    again.type = 'button';
    again.addEventListener('click', () => searchPlayer(name));
    actions.append(again);
  }
  if (hiscores) {
    const link = element('a', 'Zobacz poziomy w HiScores');
    link.href = hiscoresUrl(name);
    actions.append(link);
  }
  help.replaceChildren(...(hint ? [element('p', hint)] : []), ...(actions.childElementCount ? [actions] : []));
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
    // Adres zmienia się od razu, więc „Wstecz” w trakcie pobierania wraca do poprzedniego gracza.
    setPlayerUrl(name);
    shownKey = playerKey(name);
    get('lookup').hidden = false;
    status.textContent = `Pobieram profil ${name}…`;
    get('lookup-loading').hidden = false;
    get('profile').hidden = get('profile-nav').hidden = true;
  }
  const slow = setTimeout(() => {
    if (!background && pendingSearch === request) status.textContent = `Nadal czekam na dane gracza ${name}…`;
  }, 4000);
  try {
    const signal = signalWithTimeout(request.signal, 45000);
    const snapshot = await fetchSnapshot(name, signal);
    if (request.signal.aborted) return;
    rememberSnapshot(name, snapshot);
    delete status.dataset.failed;
    if (background || location.hash === '#compare') showPlayer(name, snapshot, background);
    else await changeView(() => { if (!request.signal.aborted) showPlayer(name, snapshot); });
  } catch (error) {
    if (!request.signal.aborted && !background) {
      // Tytuł nie może dalej wskazywać poprzedniego gracza; „Wstecz” do niego wraca.
      activeName = '';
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
// Zakładka statystyk jak w grze jest domyślna, a tabela przyrostów to drugi widok; wybór jest zapamiętany.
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
applySkillView(savedSkillView === 'gains' ? 'gains' : 'classic');
for (const button of viewButtons) {
  button.addEventListener('click', () => {
    applySkillView(button.dataset.skillView);
    try { localStorage.setItem('rs-helper:skill-view', button.dataset.skillView); } catch {}
  });
}
// Motyw podstawowy i Astral; wybór jest zapamiętany.
const themeColors = { gielinor: '#14120f', astral: '#0c1720' };
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = themeColors[theme];
}
// Wybór stylu z czasów, gdy strona miała też wygląd Old School.
try { localStorage.removeItem('rs-helper:style'); } catch {}
let savedTheme;
try { savedTheme = localStorage.getItem('rs-helper:theme'); } catch {}
applyTheme(savedTheme === 'astral' ? 'astral' : 'gielinor');

// Okno „Wygląd”: kolory strony i rama karty postaci, czyli wszystko, co nie zmienia danych.
const themeNames = { gielinor: ['Gielinor', 'kamień i drewno'], astral: ['Astral', 'nocny kamień'] };
let lookSheet;
function pickTheme(button, theme) {
  try { localStorage.setItem('rs-helper:theme', theme); } catch {}
  if (theme === document.documentElement.dataset.theme) return;
  changeSkin(button, () => {
    applyTheme(theme);
    for (const other of lookSheet.body.querySelectorAll('[data-theme-option]')) other.setAttribute('aria-pressed', String(other === button));
    if (!get('profile').hidden) historyView.render();
  });
}
function renderLook() {
  const themes = element('div', undefined, 'theme-picker');
  themes.setAttribute('role', 'group');
  themes.setAttribute('aria-label', 'Kolory strony');
  themes.append(...Object.entries(themeNames).map(([theme, [name, note]]) => {
    const button = actionButton('', () => pickTheme(button, theme), '');
    const text = element('span');
    text.append(element('b', name), element('small', note));
    const gem = element('span', undefined, 'gem');
    gem.setAttribute('aria-hidden', 'true');
    button.append(gem, text);
    button.dataset.themeOption = theme;
    button.setAttribute('aria-pressed', String(theme === document.documentElement.dataset.theme));
    return button;
  }));
  const metal = !get('profile').hidden && profilePlayer ? metalSettings(profilePlayer) : [];
  lookSheet.body.replaceChildren(element('h3', 'Kolory strony'), themes, ...metal);
}
function openLook() {
  lookSheet ??= createSheet('look-sheet', 'Zamknij Wygląd');
  lookSheet.title.textContent = 'Wygląd';
  renderLook();
  openSheet(lookSheet);
}
get('look-open').addEventListener('click', openLook);
get('metal-info').addEventListener('click', openLook);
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
  const tipped = event.target.closest?.('[data-tip]:not(.skill-open)');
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

// Na szerokim ekranie panel skilli stoi z boku i jedzie razem ze stroną, więc nie da się do niego przewinąć.
// Zakładka „Skille” chowa go tam i pokazuje; na telefonie to zwykły link do sekcji. Próg jak w arkuszach stylów.
const sideWide = matchMedia('(min-width: 1000px)');
const sideTab = document.querySelector('#profile-nav a[href="#skills"]');
const sideShown = () => document.documentElement.dataset.side !== 'off';
function markSideTab() {
  if (sideWide.matches) {
    sideTab.setAttribute('aria-expanded', String(sideShown()));
    sideTab.title = sideShown() ? 'Schowaj panel skilli' : 'Pokaż panel skilli';
  } else {
    sideTab.removeAttribute('aria-expanded');
    sideTab.removeAttribute('title');
  }
}
function lightSidePanel() {
  const panel = get('skills');
  panel.classList.remove('lit');
  void panel.offsetWidth;
  panel.classList.add('lit');
}
get('skills').addEventListener('animationend', event => {
  if (event.target === event.currentTarget) event.target.classList.remove('lit');
});
function toggleSidePanel() {
  const show = !sideShown();
  // Szerokość kolumny się zmienia, więc pilnujemy, żeby czytany fragment został w tym samym miejscu okna.
  const line = document.querySelector('header.top').getBoundingClientRect().bottom + 1;
  const anchor = scrollY > 0 && [...document.querySelectorAll('.profile-main > *, .profile-main li, .profile-main tr')]
    .filter(item => item.offsetHeight && !item.closest('details:not([open])') && item.getBoundingClientRect().bottom > line)
    .sort((a, b) => Math.abs(a.getBoundingClientRect().top - line) - Math.abs(b.getBoundingClientRect().top - line))[0];
  const before = anchor && anchor.getBoundingClientRect().top;
  if (show) delete document.documentElement.dataset.side;
  else document.documentElement.dataset.side = 'off';
  if (anchor) window.scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: 'instant' });
  try {
    if (show) localStorage.removeItem('rs-helper:side');
    else localStorage.setItem('rs-helper:side', 'off');
  } catch { /* Działa do końca wizyty. */ }
  markSideTab();
  // Kolumna zmienia szerokość bez zmiany okna, więc wykres rysujemy od nowa, inaczej byłby rozciągnięty.
  if (!get('profile').hidden) historyView.render();
  if (show) lightSidePanel();
}
sideTab.addEventListener('click', event => {
  if (!sideWide.matches || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  toggleSidePanel();
});
sideWide.addEventListener('change', markSideTab);
markSideTab();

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
  // Po strzałce zostaje czas na przeczytanie odsłoniętych zakładek.
  const readDelay = 6000;
  let paused = 0;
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
  function returnLater(delay = returnDelay) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // Kto chodzi po zakładkach klawiaturą, temu pasek nie ucieka spod fokusu.
      if (nav.querySelector(':focus-visible')) returnLater();
      else centre();
    }, delay);
  }
  // Strzałka na końcu paska mówi, że dalej są kolejne zakładki, i do nich przesuwa.
  const more = get('nav-more');
  function markEnds() {
    nav.toggleAttribute('data-scrolled', nav.scrollLeft > 4);
    nav.toggleAttribute('data-end', nav.scrollLeft > 4 && nav.scrollLeft >= range() - 4);
    more.hidden = nav.hidden || range() <= 4 || nav.scrollLeft >= range() - 4;
  }
  new ResizeObserver(markEnds).observe(nav);
  more.addEventListener('click', () => {
    stop();
    nav.scrollTo({ left: nav.scrollLeft + nav.clientWidth * .7, behavior: smoothScroll() });
    paused = performance.now() + readDelay;
    returnLater(readDelay);
  });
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
    markEnds();
    // Własny ruch pomijamy; każde inne przewinięcie (także rozpęd po puszczeniu palca) odsuwa powrót.
    if (frame || Math.abs(nav.scrollLeft - written) < 2) return;
    if (!touching) returnLater(Math.max(returnDelay, paused - performance.now()));
  }, { passive: true });
  window.addEventListener('resize', centre, { passive: true });
  return { follow(next) { tab = next; markEnds(); centre(); } };
}
const tabStrip = createTabStrip(get('profile-nav'));
function markCurrentSection() {
  navFrame = 0;
  if (get('profile').hidden) return;
  // Przyklejony panel statystyk z boku jedzie razem ze stroną, więc nie wskazuje miejsca czytania.
  const sideSticky = sideWide.matches;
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
  openLookup(typedNick(get('player-name')));
});
if (api) {
  get('lookup-submit').textContent = 'Sprawdź profil';
  get('lookup-source').textContent = 'Wyszukaj gracza w publicznych danych RuneScape.';
}
get('cape-all').addEventListener('click', openCapes);
get('away-close').addEventListener('click', closeAway);
const historyView = createHistoryView();
const questView = createQuestView();
setupRecent();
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
