'use strict';

/* ---------- Gdy Cię nie było… ---------- */

// Ostatnia wizyta w tej przeglądarce. base to stan, od którego liczymy zmiany: przesuwa się dopiero po półgodzinnej
// przerwie, więc odświeżenie strony nie kasuje podsumowania.
const visitGap = 30 * 60_000;
const visitKey = name => 'rs-helper:visit:' + nickKey(name);
const visitMemory = new Map();
let visitShownFor = '';

function recordVisit(player) {
  const name = player.snapshot.playerData.name;
  const key = nickKey(name);
  let saved = visitMemory.get(key) ?? null;
  if (!saved) {
    try { saved = JSON.parse(localStorage.getItem(visitKey(name))); } catch { /* Pierwsza wizyta. */ }
  }
  const now = Date.now();
  const { at, skills, levels } = player.current;
  const quests = [...player.quests.values()].filter(quest => quest.status === 'COMPLETED').map(quest => quest.title);
  const state = { at, skills: Object.fromEntries(Object.entries(skills).map(([skill, xp]) => [skill, Math.floor(xp)])), levels, quests: quests.length };
  let base = saved?.last?.skills ? (now - saved.seen > visitGap ? saved.last : saved.base) : null;
  // Starszy odczyt (np. zapisany plik zamiast żywych danych) nie cofa pamięci.
  const last = saved?.last && Date.parse(saved.last.at) > Date.parse(at) ? saved.last : state;
  const record = { seen: now, base: base ?? null, last };
  visitMemory.set(key, record);
  try { localStorage.setItem(visitKey(name), JSON.stringify(record)); } catch { /* Bez pamięci nie ma podsumowania. */ }
  return base;
}

function visitChanges(player, base) {
  if (!base || Date.parse(base.at) >= Date.parse(player.current.at)) return null;
  const rows = skillNames.map(name => {
    const [now, then] = [player.current.skills[name], base.skills?.[name]];
    return { name, xp: finite(now) && finite(then) ? Math.floor(now) - then : 0, from: base.levels?.[name], to: player.current.levels[name] };
  }).filter(row => row.xp > 0);
  const quests = [...player.quests.values()].filter(quest => quest.status === 'COMPLETED').length - (base.quests ?? Infinity);
  if (!rows.length && !(quests > 0)) return null;
  return { rows, quests: Math.max(0, quests), total: rows.reduce((sum, row) => sum + row.xp, 0),
    ups: rows.filter(row => finite(row.from) && row.to > row.from).sort((a, b) => b.to - a.to) };
}

const weekday = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', weekday: 'long' });
const sinceDay = { poniedziałek: 'poniedziałku', wtorek: 'wtorku', środa: 'środy', czwartek: 'czwartku', piątek: 'piątku', sobota: 'soboty', niedziela: 'niedzieli' };
const monthDayYear = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' });
const thisYearDay = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long' });
const monthDay = { format: time => (isThisYear(time) ? thisYearDay : monthDayYear).format(time) };
function sinceText(at) {
  const time = Date.parse(at);
  const days = Math.round((Date.parse(warsawDay.format(Date.now())) - Date.parse(warsawDay.format(time))) / dayMs);
  return days <= 0 ? 'Od ostatniej wizyty dzisiaj' : days === 1 ? 'Od wczoraj' : days < 7 ? `Od ${sinceDay[weekday.format(time)]}` : `Od ${monthDay.format(time)}`;
}

function renderAway(player, base) {
  const box = get('away');
  const changes = visitChanges(player, base);
  box.hidden = !changes;
  if (!changes) return;
  const facts = [];
  if (changes.total) facts.push(`+${formatXP(changes.total)} XP`);
  if (changes.quests) facts.push(plural(changes.quests, ['ukończony quest', 'ukończone questy', 'ukończonych questów']));
  const list = element('ul');
  const ups = changes.ups.slice(0, 3);
  const rest = changes.rows.filter(row => !ups.includes(row)).sort((a, b) => b.xp - a.xp).slice(0, 3 - ups.length);
  list.append(...ups.map(row => {
    const item = element('li');
    item.dataset.up = '';
    item.append(skillLabel(row.name), element('b', `${row.from} → ${row.to}`));
    return item;
  }), ...rest.map(row => {
    const item = element('li');
    item.append(skillLabel(row.name), element('b', `+${formatXP(row.xp)} XP`));
    return item;
  }));
  const old = metalFor(base.levels ?? {});
  const metal = metalFor(player.current.levels);
  const lines = [element('p', `${sinceText(base.at)}: ${facts.join(' i ')}.`, 'away-sum'), list];
  if (old && metal && metal.index > old.index) lines.push(element('p', `Rama Twojej karty przekuła się na ${metal.name.toLowerCase()}.`));
  get('away-body').replaceChildren(...lines);
  // Fajerwerki tylko przy awansie i tylko raz na powrót.
  const key = `${nickKey(player.snapshot.playerData.name)}:${base.at}:${player.current.at}`;
  get('away-firework').hidden = !ups.length;
  box.classList.toggle('fresh', ups.length > 0 && visitShownFor !== key);
  visitShownFor = key;
}
function closeAway() {
  get('away').hidden = true;
  const key = nickKey(profilePlayer.snapshot.playerData.name);
  const record = visitMemory.get(key);
  if (!record) return;
  record.base = record.last;
  try { localStorage.setItem(visitKey(profilePlayer.snapshot.playerData.name), JSON.stringify(record)); } catch { /* Zniknie do końca wizyty. */ }
}

/* ---------- Rozdziały ---------- */

// Archiwum wpisów mają tylko śledzone postacie; Jagex podaje ostatnie 20.
async function fetchArchivedEvents(name) {
  try {
    const response = await earlyFetch('./data/events/' + encodeURIComponent(nickKey(name).replace(/ /g, '_')) + '.json', { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
    if (response.ok) {
      const rows = await response.json();
      if (Array.isArray(rows)) return rows;
    }
  } catch { /* Zostają wpisy z odczytu. */ }
  return [];
}

function joinEvents(...sources) {
  const seen = new Map();
  for (const event of sources.flat()) {
    if (!Number.isFinite(Date.parse(event?.date))) continue;
    seen.set(`${Date.parse(event.date)}|${event.type}|${event.text}`, event);
  }
  return [...seen.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

const levelOf = event => {
  const [, name, level] = event.type === 'rs_plog_levelup_count' && event.details?.match(eventPatterns[0][0]) || [];
  const skill = skillAliases.get(name?.toLowerCase());
  return skill ? { skill, level: Number(level) } : null;
};
const itemOf = event => /^rs_plog_item_/.test(event.type) ? event.text?.match(/^I found (?:an? |some |the )?(?:pair of )?(.+?)\.?$/)?.[1] : undefined;
const chapterDay = time => warsawDay.format(time);

function dayRange(from, to) {
  if (chapterDay(from) === chapterDay(to)) return monthDay.format(from);
  const sameMonth = chapterDay(from).slice(0, 7) === chapterDay(to).slice(0, 7);
  const sameYear = warsawYear.format(from) === warsawYear.format(to);
  const start = sameMonth ? new Date(from).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric' }) : (sameYear ? thisYearDay : monthDayYear).format(from);
  return `między ${start} a ${monthDay.format(to)}`;
}

// Rozdział powstaje z wydarzenia, a nie z kalendarza: polowanie na bossa, wyprawa do Daemonheim, seria awansów,
// okrągły poziom albo ukończony quest. Cisza w dzienniku nie dostaje żadnego.
function buildChapters(events) {
  const rows = events.map(event => ({ event, time: Date.parse(event.date) })).sort((a, b) => a.time - b.time);
  const used = new Set();
  const chapters = [];
  const add = (kind, list, data) => {
    for (const row of list) used.add(row.event);
    chapters.push({ kind, from: list[0].time, to: list.at(-1).time, ...data });
  };
  // Wpisy dzielą się na serie, gdy przerwa między nimi jest dłuższa niż gap.
  const runs = (list, gap) => {
    const result = [];
    for (const row of list) {
      if (result.length && row.time - result.at(-1).at(-1).time <= gap) result.at(-1).push(row);
      else result.push([row]);
    }
    return result;
  };

  // Polowania: co najmniej trzy wpisy o tym samym bossie, a do nich dropy z tych samych chwil.
  const kills = new Map();
  for (const row of rows) {
    const kill = row.event.type === 'rs_plog_npc_kill_count' && parseKill(row.event.text);
    if (kill) kills.set(kill.npc, [...(kills.get(kill.npc) ?? []), { ...row, count: kill.count ?? 0 }]);
  }
  for (const [npc, list] of kills) {
    for (const run of runs(list, 3 * dayMs)) {
      if (run.length < 3) continue;
      const drops = rows.filter(row => itemOf(row.event) && run.some(kill => Math.abs(kill.time - row.time) < 60_000));
      const items = new Map();
      for (const row of drops) items.set(itemOf(row.event), (items.get(itemOf(row.event)) ?? 0) + 1);
      const count = run.reduce((sum, row) => sum + row.count, 0);
      add('hunt', [...run, ...drops].sort((a, b) => a.time - b.time), { icon: 'swords', title: `Polowanie: ${npc.charAt(0).toUpperCase()}${npc.slice(1)}`,
        text: `${plural(count, ['zapisane zabójstwo', 'zapisane zabójstwa', 'zapisanych zabójstw'])}`,
        tiles: [...items].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, value]) => [value, label]) });
    }
  }

  // Daemonheim: nowe piętra i bossowie z jednego wypadu.
  const floors = rows.filter(row => /^rs_plog_dungeons_/.test(row.event.type) || levelOf(row.event)?.skill === 'Dungeoneering');
  for (const run of runs(floors, dayMs / 2)) {
    const depth = Math.max(0, ...run.map(row => Number(row.event.text?.match(/^Dungeon floor (\d+) reached/)?.[1] ?? 0)));
    if (run.length < 3 || !depth) continue;
    const level = Math.max(0, ...run.map(row => levelOf(row.event)?.level ?? 0));
    const bosses = run.reduce((sum, row) => sum + (row.event.type === 'rs_plog_dungeons_boss_kills' ? parseKill(row.event.text)?.count ?? 1 : 0), 0);
    add('dungeon', run, { icon: 'search', title: 'W głąb Daemonheim', text: `Nowe najgłębsze piętro: ${depth}`,
      tiles: [[depth, 'piętro'], ...(level ? [[level, 'Dungeoneering']] : []), ...(bosses ? [[bosses, plural(bosses, ['pokonany boss', 'pokonani bossowie', 'pokonanych bossów']).replace(/^\S+\s/, '')]] : [])] });
  }

  // Ukończony quest: tytuł po naszemu, a opowieść oddajemy grze.
  const finished = rows.filter(({ event }) => event.type === 'rs_plog_quest');
  for (const row of finished) {
    const title = row.event.text?.match(/^Quest complete: (.+?)\.?$/)?.[1].replace(/([^.])\.\.$/, '$1...');
    if (!title) continue;
    const points = rows.filter(({ event, time }) => event.type === 'rs_plog_qp_milestone' && Math.abs(time - row.time) < 3_600_000 &&
      // Próg należy do najbliższego questa, więc drugi quest z tej samej godziny go nie powtarza.
      finished.every(other => Math.abs(time - row.time) <= Math.abs(time - other.time)) && !used.has(event));
    const qp = points[0]?.event.text?.match(/^(\d+)/)?.[1];
    add('quest', [row, ...points], { icon: 'scroll', title, text: qp ? `Quest ukończony. To już ${qp} Quest Points` : `${questKind(title) === 'miniquest' ? 'Miniquest' : 'Quest'} ukończony`, quote: row.event.details });
  }

  const levels = rows.filter(row => !used.has(row.event) && levelOf(row.event)).map(row => ({ ...row, ...levelOf(row.event) }));
  // Seria w jednej umiejętności, potem dzień z wieloma awansami, a na końcu okrągłe poziomy.
  for (const name of new Set(levels.map(row => row.skill))) {
    for (const run of runs(levels.filter(row => row.skill === name), 1.5 * dayMs)) {
      if (run.length >= 3) add('streak', run, { icon: 'stats', skill: name, title: `${name} ${run.at(-1).level}`, text: `${plural(run.length, ['awans', 'awanse', 'awansów'])} z rzędu` });
    }
  }
  const byDay = new Map();
  for (const row of levels.filter(({ event }) => !used.has(event))) byDay.set(chapterDay(row.time), [...(byDay.get(chapterDay(row.time)) ?? []), row]);
  for (const list of byDay.values()) {
    const best = new Map(list.map(row => [row.skill, row.level]));
    if (best.size >= 3) add('day', list, { icon: 'trophy', title: `${plural(best.size, ['awans', 'awanse', 'awansów'])} jednego dnia`, text: 'Dobry dzień',
      tiles: [...best].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([skill, level]) => [level, skill]) });
  }
  for (const row of levels.filter(({ event, level }) => !used.has(event) && (level % 10 === 0 || level === capeLevel))) {
    add('level', [row], { icon: 'target', skill: row.skill, title: `${row.skill} ${row.level}`, text: row.level === capeLevel ? 'Peleryna czeka' : row.level === skillCap(row.skill) ? 'Najwyższy poziom tego skilla' : 'Okrągły poziom' });
  }
  // Zwykłe awanse nowsze od ostatniego rozdziału: bez nich Kronika gracza, który gra codziennie, wyglądałaby na starą.
  const newest = Math.max(...chapters.map(chapter => chapter.to));
  const fresh = chapters.length ? levels.filter(({ event, time }) => !used.has(event) && time > newest) : [];
  if (fresh.length) {
    const best = [...new Map(fresh.map(row => [row.skill, row.level]))];
    if (best.length === 1) {
      const [skill, level] = best[0];
      add('level', fresh, { icon: 'target', skill, title: `${skill} ${level}`, text: fresh.length === 1 ? 'Ostatni awans' : `Ostatnie awanse: ${fresh.length}` });
    } else {
      add('day', fresh, { icon: 'trophy', title: 'Ostatnie awanse', text: plural(fresh.length, ['nowy poziom', 'nowe poziomy', 'nowych poziomów']),
        tiles: best.reverse().slice(0, 5).map(([skill, level]) => [level, skill]) });
    }
  }
  return chapters.sort((a, b) => b.to - a.to);
}

function chapterNode(chapter) {
  const item = element('li', undefined, 'chapter');
  item.dataset.kind = chapter.kind;
  const head = element('div', undefined, 'chapter-head');
  const mark = element('span', undefined, 'chapter-icon');
  if (chapter.skill) mark.append(skillLabel(chapter.skill));
  else mark.append(gameIcon(chapter.icon, 26));
  const words = element('div');
  words.append(element('h3', chapter.title), element('p', `${chapter.text} · ${dayRange(chapter.from, chapter.to)}`));
  head.append(mark, words);
  item.append(head);
  if (chapter.tiles?.length) {
    const tiles = element('ul', undefined, 'chapter-tiles');
    tiles.append(...chapter.tiles.map(([value, label]) => {
      const tile = element('li');
      tile.append(element('b', number.format(value)), element('span', label));
      return tile;
    }));
    item.append(tiles);
  }
  if (chapter.quote) {
    const quote = element('details', undefined, 'chapter-quote');
    const text = element('blockquote', chapter.quote);
    text.lang = 'en';
    quote.append(element('summary', 'Oryginalny wpis z gry'), text);
    item.append(quote);
  }
  return item;
}

function renderChronicle(events) {
  const chapters = buildChapters(events);
  get('chapters').replaceChildren(...chapters.slice(0, 3).map(chapterNode));
  get('chapters').hidden = !chapters.length;
  get('past-chapters').replaceChildren(...chapters.slice(3).map(chapterNode));
  get('more-chapters').hidden = chapters.length <= 3;
  get('more-chapters-label').textContent = `Starsze rozdziały (${Math.max(0, chapters.length - 3)})`;
  // Bez rozdziałów pełny dziennik jest od razu otwarty, żeby sekcja nie była pusta.
  return chapters.length;
}
