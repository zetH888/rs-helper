'use strict';

// Atlas order follows the English names on the RS3 Wiki Skills page.
const skillNames = [
  'Agility', 'Archaeology', 'Attack', 'Constitution', 'Construction', 'Cooking',
  'Crafting', 'Defence', 'Divination', 'Dungeoneering', 'Farming', 'Firemaking',
  'Fishing', 'Fletching', 'Herblore', 'Hunter', 'Invention', 'Magic', 'Mining',
  'Necromancy', 'Prayer', 'Ranged', 'Runecrafting', 'Slayer', 'Smithing',
  'Strength', 'Summoning', 'Thieving', 'Woodcutting',
];
const skillAliases = new Map(skillNames.map(name => [name.toLowerCase(), name]));
skillAliases.set('hitpoints', 'Constitution');
skillAliases.set('runecraft', 'Runecrafting');

// RS3 Wiki Experience/Table, elite curve. Index 0 is level 1.
const inventionXP = [
  0, 830, 1861, 2902, 3980, 5126, 6380, 7787,
  9400, 11275, 13605, 16372, 19656, 23546, 28134, 33520,
  39809, 47109, 55535, 65209, 77190, 90811, 106221, 123573,
  143025, 164742, 188893, 215651, 245196, 277713, 316311, 358547,
  404634, 454796, 509259, 568254, 632019, 700797, 774834, 854383,
  946227, 1044569, 1149696, 1261903, 1381488, 1508756, 1644015, 1787581,
  1939773, 2100917, 2283490, 2476369, 2679917, 2894505, 3120508, 3358307,
  3608290, 3870846, 4146374, 4435275, 4758122, 5096111, 5449685, 5819299,
  6205407, 6608473, 7028964, 7467354, 7924122, 8399751, 8925664, 9472665,
  10041285, 10632061, 11245538, 11882262, 12542789, 13227679, 13937496, 14672812,
  15478994, 16313404, 17176661, 18069395, 18992239, 19945833, 20930821, 21947856,
  22997593, 24080695, 25259906, 26475754, 27728955, 29020233, 30350318, 31719944,
  33129852, 34580790, 36073511, 37608773, 39270442, 40978509, 42733789, 44537107,
  46389292, 48291180, 50243611, 52247435, 54303504, 56412678, 58575824, 60793812,
  63067521, 65397835, 67785643, 70231841, 72737330, 75303019, 77929820, 80618654,
  83370445, 86186124, 89066630, 92012904, 95025896, 98106559, 101255855, 104474750,
  107764216, 111125230, 114558777, 118065845, 121647430, 125304532, 129038159, 132849323,
  136739041, 140708338, 144758242, 148889790, 153104021, 157401983, 161784728, 166253312,
  170808801, 175452262, 180184770, 185007406, 189921255, 194927409,
];
const standardXP = [0];
let points = 0;
for (let level = 1; level < 120; level++) {
  points += Math.floor(level + 300 * 2 ** (level / 7));
  standardXP.push(Math.floor(points / 4));
}

// Prawdziwe limity poziomów w RS3 (runescape.wiki/w/Skill_mastery, grudzień 2026). Reszta umiejętności kończy się na 99.
// Test porównuje sumę limitów z najwyższym poziomem całkowitym w grze (3232).
const raisedCaps = {
  110: ['Mining', 'Smithing', 'Crafting', 'Fletching', 'Firemaking', 'Woodcutting', 'Runecrafting', 'Hunter'],
  120: ['Attack', 'Strength', 'Ranged', 'Magic', 'Necromancy', 'Slayer', 'Dungeoneering', 'Farming', 'Herblore',
    'Archaeology', 'Construction', 'Thieving', 'Invention'],
};
const skillCaps = new Map(Object.entries(raisedCaps).flatMap(([cap, names]) => names.map(name => [name, Number(cap)])));
const skillCap = name => skillCaps.get(name) ?? 99;
// Max Cape i skillcape wymagają 99, także w Invention.
const capeLevel = 99;
// Invention to jedyny skill z progiem wejścia; boosty go nie obchodzą (runescape.wiki/w/Invention).
const inventionNeeds = ['Crafting', 'Divination', 'Smithing'];
const inventionLock = levels => {
  const missing = inventionNeeds.filter(name => finite(levels?.[name]) && levels[name] < 80);
  return missing.length ? `Invention odblokujesz po wbiciu 80 w ${missing.join(' i ').replace(/ i (?=.* i )/, ', ')}.` : '';
};

function virtualLevel(name, xp) {
  if (!Number.isFinite(xp)) return null;
  const curve = name === 'Invention' ? inventionXP : standardXP;
  const next = curve.findIndex(threshold => threshold > xp);
  return next < 0 ? curve.length : next;
}

// Progress inside the current virtual level, for the skill table.
function levelProgress(name, xp) {
  if (!Number.isFinite(xp)) return null;
  const curve = name === 'Invention' ? inventionXP : standardXP;
  const level = virtualLevel(name, xp);
  if (level >= curve.length) return { level, next: null, fraction: 1, remaining: 0 };
  const low = curve[level - 1];
  const high = curve[level];
  return { level, next: level + 1, fraction: (xp - low) / (high - low), remaining: high - xp };
}

// RS3 Wiki, Module:Combat level: najwyższy z ataków ×1,3 plus obrona, zdrowie i połowy modlitwy i przywołania.
// Poziomy powyżej 99 też się liczą (maks. 152), więc bierzemy je tak, jak podaje HiScores.
function combatLevel(levels) {
  const level = name => levels?.[name];
  const needed = ['Attack', 'Strength', 'Defence', 'Constitution', 'Ranged', 'Magic', 'Prayer', 'Summoning'];
  if (!needed.every(name => Number.isFinite(level(name)))) return null;
  const offence = Math.max(level('Attack') + level('Strength'), 2 * level('Magic'), 2 * level('Ranged'),
    2 * (level('Necromancy') ?? 1));
  return Math.floor((offence * 1.3 + level('Defence') + level('Constitution') +
    Math.floor(level('Prayer') / 2) + Math.floor(level('Summoning') / 2)) / 4);
}

// Ranga ogólna i minigry dochodzą z nowszym Workerem; starsza odpowiedź ich nie ma i wtedy zwracamy null.
function hiscoreData(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rank = value => Number.isInteger(value) && value > 0 ? value : null;
  const overall = raw.overall && Number.isFinite(raw.overall.xp) ? { ...raw.overall, rank: rank(raw.overall.rank) } : null;
  const activities = (Array.isArray(raw.activities) ? raw.activities : [])
    .filter(item => Number.isInteger(item?.id) && typeof item.name === 'string' && Number.isFinite(item.score))
    .map(item => ({ id: item.id, name: item.name, rank: rank(item.rank), score: item.score }));
  return { overall, activities };
}

const dayMs = 86_400_000;
const finite = value => Number.isFinite(value) && value >= 0;
// Spacja, podkreślenie i myślnik to dla Jagexa ten sam znak, więc „Vicky-y” i „Vicky_y” to jedna postać.
const nickKey = name => name.replace(/[ _-]+/g, ' ').trim().toLowerCase();
// Nick skopiowany z rankingu ma twardą spację, a w RuneScape to zwykła spacja.
const typedNick = input => input.value.replace(/\u00a0/g, ' ').trim();
const validNick = name => /^[a-z\d _-]{1,12}$/i.test(name) && /[a-z\d]/i.test(name);
// Mówi, co jest nie tak z nickiem, żeby nie trzeba było zgadywać.
function nickProblem(name) {
  if (!name) return 'Wpisz nick postaci.';
  if (/[^a-z\d _-]/i.test(name)) return 'Nick może mieć tylko litery bez polskich znaków, cyfry, spacje, myślniki i podkreślenia.';
  if (name.length > 12) return `Nick ma najwyżej 12 znaków, a ten ma ${name.length}.`;
  return 'Nick musi mieć choć jedną literę albo cyfrę.';
}

// Przerywa zapytanie po czasie albo na życzenie. Safari sprzed wersji 17.4 nie ma AbortSignal.any.
function signalWithTimeout(signal, ms) {
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  if (AbortSignal.any) return AbortSignal.any([signal, timeout]);
  const both = new AbortController();
  for (const source of [signal, timeout]) {
    if (source.aborted) both.abort(source.reason);
    else source.addEventListener('abort', () => both.abort(source.reason), { once: true });
  }
  return both.signal;
}
const knownStatus = status => ['COMPLETED', 'STARTED', 'NOT_STARTED'].includes(status);

function normalizeSkills(raw, field) {
  const values = {};
  for (const [key, record] of Object.entries(raw ?? {})) {
    const name = skillAliases.get(key.toLowerCase());
    const value = field ? record?.[field] : record;
    if (name && finite(value)) values[name] = field === 'fine_xp' ? value / 10 : value;
  }
  return values;
}

// Rodzaj pozycji z listy Jagexa. Quest Cape wymaga questów i podquestów, a sezonowych i miniquestów nie
// (runescape.wiki/w/Quest_Cape_(achievement)). Nowy quest sezonowy trzeba tu dopisać.
const seasonalQuests = new Set(["It's Snow Bother", 'Great Egg-spectations', 'Field of Screams', 'A Christmas Reunion',
  'Guys and Dolls', 'Cold Front', 'Corporate Egg-spionage', "All Souls' Eve", 'Holiday Chicanery']);
const untaggedMiniquests = new Set(['Helping Laniakea', 'Father and Son']);
const untaggedSubquests = new Set(['Foreshadowing', 'Flashback', 'Fortunes', 'Finale',
  'My One and Only Lute', 'Skelly By Everlight', 'Flesh and Bone', 'Hermy and Bass']);
function questKind(title) {
  const name = String(title).replace(/[’‘]/g, "'");
  if (seasonalQuests.has(name)) return 'seasonal';
  if (/\((miniquest|saga)\)$/i.test(name) || untaggedMiniquests.has(name)) return 'miniquest';
  if (/^(Recipe for|Dimension of) Disaster: /.test(name) || untaggedSubquests.has(name)) return 'subquest';
  // Samouczek usunięty z gry w 2011 roku; Jagex nadal go zwraca.
  if (name === 'Unstable Foundations') return 'removed';
  return 'quest';
}
const countsForQuestCape = quest => ['quest', 'subquest'].includes(questKind(quest.title));
// Jagex oznacza questy sezonowe jako dostępne przez cały rok, choć zaczyna się je tylko w czasie wydarzenia.
const readyToStart = quest => quest.status === 'NOT_STARTED' && quest.eligible === true && questKind(quest.title) !== 'seasonal';

function completeTotal(values) {
  if (!skillNames.every(name => finite(values?.[name]))) return null;
  return Math.round(Object.values(values).reduce((a, b) => a + b, 0) * 10) / 10;
}

function normalizeHistory(rows) {
  return (Array.isArray(rows) ? rows : []).filter(row => Number.isFinite(Date.parse(row?.at)))
    .map(row => {
      const skills = normalizeSkills(row.skills);
      return {
        at: row.at, skills, total: finite(row.total) ? row.total : completeTotal(skills),
        levels: normalizeSkills(row.levels), completed: finite(row.completed) ? row.completed : null,
      };
    }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function questRecords(raw) {
  const records = new Map();
  for (const [key, quest] of Object.entries(raw ?? {})) {
    if (!quest?.title) continue;
    const id = quest.id ?? (Array.isArray(raw) ? null : key);
    records.set(id == null ? 'title:' + quest.title.toLowerCase() : String(id), quest);
  }
  return records;
}

// Dimension of Disaster można powtarzać, a Jagex pokazuje wtedy jej części jako nieukończone, choć Quest Points i Quest Cape zostają.
// O ukończeniu świadczy więc nadwyżka QP nad sumą z ukończonych questów. Suma bywa rozjechana o 1–2 QP nawet bez powtórki,
// stąd próg 3 QP i zapas 1 QP. Stare darmowe konta też mają nadwyżkę, więc bez żadnego ukończonego questa dla Members
// powtórki nie zakładamy. Komplet QP oznacza, że każdy quest z punktami jest ukończony.
function playerQuests(player) {
  const records = questRecords(player.quests);
  const points = list => list.reduce((sum, [, quest]) => sum + (quest.qp ?? 0), 0);
  const open = [...records].filter(([, quest]) => quest.status !== 'COMPLETED' && quest.qp > 0);
  const { qp, qp_max: max } = player;
  if (!open.length || !finite(qp)) return records;
  const surplus = qp - points([...records].filter(([, quest]) => quest.status === 'COMPLETED'));
  const replay = open.filter(([, quest]) => /^Dimension of Disaster\b/.test(quest.title));
  const everMember = [...records.values()].some(quest => quest.members && quest.status === 'COMPLETED');
  const settled = max > 0 && qp >= max ? open : everMember && surplus >= 3 && surplus >= points(replay) - 1 ? replay : [];
  for (const [id, quest] of settled) records.set(id, { ...quest, status: 'COMPLETED' });
  return records;
}

function currentReading(snapshot) {
  const player = snapshot.playerData;
  const skills = normalizeSkills(player.skills, 'fine_xp');
  const levels = normalizeSkills(player.skills, 'level');
  const ranks = normalizeSkills(player.skills, 'rank');
  const quests = [...playerQuests(player).values()];
  const completed = quests.length && quests.every(q => knownStatus(q.status))
    ? quests.filter(q => q.status === 'COMPLETED').length : null;
  return {
    at: snapshot.updatedAtUtc, total: completeTotal(skills), skills, levels, completed, ranks,
    combat: combatLevel(levels), hiscores: hiscoreData(snapshot.hiscores),
  };
}

// Keep one observed snapshot per UTC day and player, for measures absent from API history.
function observedReadings(name, current) {
  const key = 'rs-helper:observations:' + nickKey(name);
  let rows = [];
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) rows = saved.filter(row => Number.isFinite(Date.parse(row?.at)));
  } catch { /* Storage is optional. */ }
  const time = Date.parse(current.at);
  if (!Number.isFinite(time)) return rows;
  const day = Math.floor(time / dayMs);
  const sameDay = rows.find(row => Math.floor(Date.parse(row.at) / dayMs) === day);
  // A background response or an older demo must not displace a newer observation.
  if (!sameDay || Date.parse(sameDay.at) < time) {
    rows = rows.filter(row => row !== sameDay);
    // Zapisujemy tylko to, co da się porównać w czasie; rangi i minigry są ważne jedynie teraz.
    const { at, total, skills, levels, completed } = current;
    rows.push({ at, total, skills, levels, completed });
    rows.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    rows = rows.slice(-45);
    try { localStorage.setItem(key, JSON.stringify(rows)); } catch { /* Keep this visit usable. */ }
  }
  return rows;
}

function mergeReadings(sources, latest) {
  const merged = new Map();
  for (const rows of sources) {
    for (const row of rows) {
      const time = Date.parse(row.at);
      if (!Number.isFinite(time) || time > latest) continue;
      const previous = merged.get(time);
      merged.set(time, {
        at: row.at,
        skills: { ...previous?.skills, ...row.skills },
        levels: { ...previous?.levels, ...row.levels },
        total: row.total ?? previous?.total,
        completed: row.completed ?? previous?.completed,
      });
    }
  }
  return [...merged.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
}

function preparePlayer(snapshot) {
  const current = currentReading(snapshot);
  const archived = normalizeHistory(snapshot.archiveHistory);
  const observed = archived.length ? [] : observedReadings(snapshot.playerData.name, current);
  const legacy = archived.length ? [] : demoHistory(snapshot.playerData.name);
  return {
    snapshot, current, quests: playerQuests(snapshot.playerData),
    readings: mergeReadings([observed, legacy, normalizeHistory(snapshot.history), archived, [current]],
      Date.parse(current.at)),
  };
}

// Archiwum miewa przerwy, więc bierzemy najbliższy odczyt: przy 7 dniach do 1 dnia różnicy, przy 30 do 3 dni.
function periodReadings(player, days) {
  const target = Date.parse(player.current.at) - days * dayMs;
  const slack = days >= 30 ? 3 : 1;
  const day = time => Math.floor(time / dayMs);
  return player.readings.filter(row => Math.abs(day(Date.parse(row.at)) - day(target)) <= slack)
    .sort((a, b) => Math.abs(Date.parse(a.at) - target) - Math.abs(Date.parse(b.at) - target));
}

// Archiwum ma XP z ułamkami, a HiScores tylko całe punkty, więc różnicę liczymy z całych punktów każdej umiejętności.
// Inaczej skill bez postępu miałby „−0 XP” i przegrywał pojedynek o ułamek punktu.
function xpGain(now, then, name) {
  const points = row => {
    if (name) return Math.floor(row.skills?.[name]);
    return skillNames.every(skill => finite(row.skills?.[skill]))
      ? skillNames.reduce((sum, skill) => sum + Math.floor(row.skills[skill]), 0) : Math.floor(row.total);
  };
  return points(now) - points(then);
}

function measure(row, metric, name, virtual) {
  if (metric === 'quest') return row.completed;
  if (metric === 'xp') return name ? row.skills?.[name] : row.total;
  if (!virtual) return name ? row.levels?.[name] : completeTotal(row.levels);
  if (name) return virtualLevel(name, row.skills?.[name]);
  const levels = Object.fromEntries(skillNames.map(n => [n, virtualLevel(n, row.skills?.[n])]));
  return completeTotal(levels);
}

// Odpowiedź, o którą index.html poprosił jeszcze przed wczytaniem skryptów. Każda służy raz; gdy zawiodła, pytamy od nowa.
async function earlyFetch(address, options) {
  const key = String(address);
  const early = window.earlyResponses?.[key];
  if (!early) return fetch(address, options);
  delete window.earlyResponses[key];
  const { signal } = options;
  let abort;
  try {
    return await Promise.race([early, new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      if (signal?.aborted) abort();
      signal?.addEventListener('abort', abort, { once: true });
    })]);
  } catch (error) {
    if (signal?.aborted) throw error;
    return fetch(address, options);
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}

async function fetchArchivedHistory(name, signal) {
  try {
    const response = await earlyFetch('./data/history/' + encodeURIComponent(nickKey(name).replace(/ /g, '_')) + '.json', {
      cache: 'no-cache', signal: signalWithTimeout(signal, 4000),
    });
    if (response.ok) {
      const rows = await response.json();
      if (Array.isArray(rows)) return rows;
    }
  } catch { /* The latest profile can still be displayed on its own. */ }
  return [];
}

// Archiwum wpisów istnieje tylko u śledzonych postaci, więc pytamy o nie dopiero, gdy jest historia XP.
async function attachArchive(snapshot, name, signal) {
  snapshot.archiveHistory = await fetchArchivedHistory(name, signal);
  snapshot.archiveEvents = snapshot.archiveHistory.length ? await fetchArchivedEvents(name) : [];
}

async function fetchPublishedProfile(name, signal) {
  const key = nickKey(name).replace(/ /g, '_');
  const path = key === 'vicky_y' ? './vicky_y.json' : './data/profiles/' + encodeURIComponent(key) + '.json';
  const response = await fetch(path, { signal, cache: 'no-cache' });
  if (!response.ok) return null;
  const snapshot = await response.json();
  if (nickKey(snapshot?.playerData?.name ?? '') !== nickKey(name) ||
      !Number.isFinite(Date.parse(snapshot.updatedAtUtc))) return null;
  await attachArchive(snapshot, name, signal);
  return snapshot;
}

async function fetchSnapshot(name, signal) {
  try {
    return await fetchLiveSnapshot(name, signal);
  } catch (error) {
    if (signal?.aborted || !(error instanceof TypeError || error.status >= 500 || error.status === 429)) throw error;
    const archived = await fetchPublishedProfile(name, signal).catch(() => null);
    if (archived) return { ...archived, fromArchive: true };
    throw error;
  }
}

async function fetchLiveSnapshot(name, signal) {
  const url = new URL(api, location.href);
  url.searchParams.set('nick', name);
  const response = await earlyFetch(url, { signal, cache: 'no-store' });
  if (response.status === 404) {
    const body = await response.json().catch(() => ({}));
    throw body.error === 'no_xp'
      ? lookupError('Ta postać nie ma jeszcze żadnego XP.', 'Zdobądź pierwsze XP w grze, na przykład na Tutorial Island, i spróbuj ponownie za kilka minut.')
      : lookupError(`Nie znaleziono postaci ${name}.`, 'Sprawdź pisownię. Spacja, podkreślenie i myślnik znaczą to samo. Bardzo nowe postacie mogą jeszcze nie być widoczne.');
  }
  if (response.status === 403) {
    const error = lookupError(`Profil postaci ${name} jest prywatny.`, 'Jagex nie pokazuje jej questów ani dziennika. Jeśli to Twoja postać, ustaw profil RuneMetrics jako publiczny na runescape.com.');
    error.hiscores = true;
    throw error;
  }
  if (response.status === 400) throw lookupError('Nieprawidłowy nick postaci.', 'Nick ma do 12 znaków: litery, cyfry, spacje, myślniki lub podkreślenia.');
  if (response.status === 429) {
    const error = lookupError('Za dużo zapytań w krótkim czasie.', 'Odczekaj minutę i spróbuj ponownie.', true);
    error.status = 429;
    throw error;
  }
  if (!response.ok) {
    const error = lookupError('Serwer danych jest chwilowo niedostępny.', 'To zwykle trwa chwilę. Spróbuj ponownie za minutę.', true);
    error.status = response.status;
    throw error;
  }
  const snapshot = await response.json();
  if (!snapshot?.playerData?.name || !Number.isFinite(Date.parse(snapshot.updatedAtUtc))) {
    throw lookupError('Serwer zwrócił niepełną odpowiedź.', 'Spróbuj ponownie za chwilę.', true);
  }
  await attachArchive(snapshot, snapshot.playerData.name, signal);
  return snapshot;
}

// Błąd wyszukiwania mówi, co się stało, co zrobić dalej i czy ponowienie ma sens.
function lookupError(message, hint, retry = false) {
  const error = new Error(message);
  error.hint = hint;
  error.retry = retry;
  return error;
}

function requestError(error) {
  if (error.name === 'TimeoutError') return { message: 'Serwer nie odpowiedział na czas.', hint: 'Jagex bywa wolny w godzinach szczytu. Spróbuj ponownie.', retry: true };
  if (error instanceof TypeError && navigator.onLine === false) return { message: 'Nie masz połączenia z internetem.', hint: 'Połącz się z siecią i spróbuj ponownie.', retry: true };
  if (error instanceof TypeError) return { message: 'Nie udało się połączyć z serwerem.', hint: 'Sprawdź połączenie z internetem i spróbuj ponownie.', retry: true };
  if (error instanceof SyntaxError) return { message: 'Serwer zwrócił nieczytelne dane.', hint: 'Spróbuj ponownie za chwilę.', retry: true };
  return { message: error.message, hint: error.hint ?? '', retry: Boolean(error.retry), hiscores: Boolean(error.hiscores) };
}

function demoHistory(name) {
  if (nickKey(name) !== 'vicky y') return [];
  try {
    return normalizeHistory(JSON.parse(localStorage.getItem('rs-helper:vicky-y:xp-history')));
  } catch { return []; }
}

function profileStatus(snapshot) {
  const { name, skills, quests } = snapshot.playerData;
  const missing = [];
  if (completeTotal(normalizeSkills(skills, 'fine_xp')) === null) missing.push('skilli');
  if (!questRecords(quests).size) missing.push('questów');
  if (snapshot.fromArchive) return `Serwer danych nie odpowiada, więc pokazuję zapisany odczyt gracza ${name}.`;
  return missing.length ? `${name} · Dane częściowe. Brak pełnych danych ${missing.join(' i ')}.` : `Wczytano profil ${name}.`;
}
