'use strict';

// Karta questa: jedno okno ze wszystkim o queście, bez rozwijanych sekcji w środku. Najpierw czego brakuje
// na całej drodze, potem rzeczy do zabrania, odhaczane ręcznie, bo strona nie widzi banku.
// Zaznaczenia zostają w tej przeglądarce.
let questSheet;
// trail: questy, przez które gracz przeszedł w tym oknie; pick: gwiazda wybrana na mapie.
let questCardState = null;
let screenLock = null;

// Ręczne poprawki list, w których katalog miesza przedmioty z opisami.
const packFixes = {
  'Within the Light': {
    items: ['Two sets of mourner outfit (with the gas mask; the second set can be obtained during the quest)',
      'Death talisman or another way into the death altar (a death talisman can be obtained during the quest)'],
    checks: ['Jeśli masz te rzeczy w banku, zabierz je: New key, Tarnished key, Colour wheel, Notes i Crystal trinket. Da się je też zdobyć w trakcie questa.'],
  },
  'Horror from the Deep': {
    items: ['60 steel nails', '2 normal planks (can be obtained during the quest)', 'Molten glass', '1 swamp tar', '1 Fire rune', '1 Water rune', '1 Earth rune', '1 Air rune',
      'A sword of any type (you will lose it)', 'An arrow of any type, except ogre and training (you will lose it)'],
  },
  'Recipe for Disaster: Defeating the Culinaromancer': {
    items: ['Ice gloves (or expect to fight Flambeed unarmed)', 'Good healing food, such as sharks', 'Armour and weapons for each boss'],
  },
  'Recipe for Disaster: Freeing the Lumbridge Sage': {
    items: ['Bucket of milk', 'Egg', 'Pot of flour', 'Cake tin'], checks: ['Wszystko kupisz w skrzyni Culinaromancera.'],
  },
  'What Lies Below': {
    items: ['Bowl', '15 chaos runes or 15 pure essence'], checks: ['Potrzebny jest dostęp do chaos altar: chaos talisman, wicked hood z tym talizmanem albo droga przez Abyss.'],
  },
  "Mourning's End Part I": {
    items: ['2 pieces of silk', '1 bucket of water', '1 feather', '1 piece of leather (soft)', '1 toad crunchies', '1 mahogany log', '1 barrel of naphtha',
      '1 piece of bear fur (can be obtained during the quest)', 'Red, yellow, blue, and green dye (can be obtained during the quest)',
      '1 rotten apple (can be obtained during the quest)', 'An empty barrel (can be obtained during the quest)', 'Ogre bellows (can be obtained during the quest)'],
  },
  'City of Senntisten': { items: ['A cut dragonstone', 'Combat gear', 'A rock hammer (tool belt works)', 'Food or another way to heal'] },
};

const packNote = /^(To|For|Note|These items|Items|Certain|Obtainable|Can be|All of these|Store all|Enough|Runes, depending)\b|following$|will also need$/i;

// Dzieli opisy z katalogu na rzeczy do odhaczenia, uwagi o nich (checks) i warunki inne niż przedmioty (conditions).
// Pozycja z listą pod spodem (warianty albo części) zostaje w całości, bo jej nagłówek sam niczego nie mówi.
function packList(title, entry) {
  const items = [];
  const checks = [];
  const conditions = [];
  for (const text of entry?.manual ?? []) {
    const item = text.match(/^Przedmioty — (.+)$/s)?.[1];
    if (!item) conditions.push(text);
    // Tego gracz nie zabiera ze sobą: dostaje to w trakcie albo dopiero przy powtórce.
    else if (/^(Obtained during|After starting a new replay|Items marked with)\b/.test(item)) continue;
    else if (item.includes('\n')) items.push(item);
    else if (packNote.test(item)) { if (!/following$|also need$|^To |^For /i.test(item)) checks.push(item); }
    else items.push(item);
  }
  const fix = packFixes[title];
  return { items: fix?.items ?? items, checks: [...checks.filter(text => !fix || !text.match(packNote)), ...(fix?.checks ?? [])], conditions };
}

// „Limestone (limestone bricks will not work)”: nazwa osobno, uwaga mniejszym drukiem pod nią.
// Przy kilku nawiasach nie wiadomo, co jest uwagą, więc tekst zostaje w całości.
function packItem(full) {
  const [text, ...parts] = full.split('\n- ');
  if (parts.length) {
    const { name, note } = packItem(text);
    return { name, note, parts };
  }
  const match = text.match(/^([^(]{3,}?)\s*\(([^()]+)\)\.?$/s);
  // „Ring of charos (a)” albo „potion (unfinished)”: nawias należy do nazwy przedmiotu.
  if (!match || /^(\w{1,2}|unfinished|damaged|depleted|lit)$/i.test(match[2])) return { name: text, note: '', parts };
  // Zakaz („tool belt will not work”) jest ważniejszy niż to, skąd wziąć przedmiot, więc taka uwaga zostaje w całości.
  const translate = note => /tool ?belt works$/i.test(note) ? 'wystarczy ten z tool belt' : note === 'ironman' ? 'tylko dla ironmana'
    : /(obtain|acquired|bought|get|purchased).*(during|quest)/i.test(note) && !/\bnot\b/i.test(note) ? 'można zdobyć w trakcie questa' : note;
  const note = match[2].split('; ').map(translate).join(', ');
  return { name: match[1], note, parts };
}

const packKey = name => 'rs-helper:pack:' + nickKey(name);
const packTicks = new Map();
function loadTicks(name) {
  const key = nickKey(name);
  if (!packTicks.has(key)) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(packKey(name))) ?? {}; } catch { /* Zaznaczenia zaczynają się od zera. */ }
    packTicks.set(key, typeof saved === 'object' && !Array.isArray(saved) ? saved : {});
  }
  return packTicks.get(key);
}
function saveTick(name, questId, item, on) {
  const ticks = loadTicks(name);
  const list = new Set(Array.isArray(ticks[questId]) ? ticks[questId] : []);
  if (on) list.add(item); else list.delete(item);
  if (list.size) ticks[questId] = [...list]; else delete ticks[questId];
  try { localStorage.setItem(packKey(name), JSON.stringify(ticks)); } catch { /* Działa do końca wizyty. */ }
}

async function keepAwake(on) {
  try {
    if (on) {
      const lock = await navigator.wakeLock.request('screen');
      if (questSheet.dialog.open) screenLock = lock;
      else await lock.release();
    } else {
      const lock = screenLock;
      screenLock = null;
      await lock?.release();
    }
  } catch { screenLock = null; }
  return Boolean(screenLock);
}

// Blokada wygaszania znika, gdy karta idzie w tło; po powrocie do karty zakładamy ją znowu.
let wantAwake = false;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && wantAwake && questSheet?.dialog.open) keepAwake(true);
});

function openQuestCard(id, expedition = '') {
  if (!profilePlayer?.quests.has(id)) return;
  if (!questSheet) {
    questSheet = createSheet('quest-sheet', 'Zamknij kartę questa');
    questSheet.onClose = () => { wantAwake = false; keepAwake(false); };
  }
  showQuestCard({ id, expedition, trail: [], pick: null });
  openSheet(questSheet);
}

function showQuestCard(state) {
  questCardState = state;
  const player = profilePlayer;
  renderQuestCard(player);
  loadQuestCatalog().then(catalog => {
    if (questCardState === state) renderQuestCard(player, catalog);
  }, () => {
    if (questCardState === state) renderQuestCard(player, null);
  });
}

// Quest z drogi otwiera się w tym samym oknie. Powrót do questa, który już był po drodze, skraca ślad.
function followQuest(id) {
  const { id: from, expedition, trail } = questCardState;
  const path = [...trail, from];
  const seen = path.indexOf(id);
  showQuestCard({ id, expedition, trail: seen < 0 ? path : path.slice(0, seen), pick: null });
  questSheet.body.scrollTop = 0;
  questSheet.dialog.querySelector('.sheet-close').focus({ preventScroll: true });
}

function questChips(quest, id) {
  const chips = element('div', undefined, 'quest-chips');
  const status = element('span', labels[quest.status] ?? 'Brak danych', 'status');
  status.dataset.status = quest.status;
  chips.append(status);
  const difficulty = difficultyBadge(quest.difficulty);
  if (difficulty) chips.append(difficulty);
  if (finite(quest.qp)) chips.append(element('span', quest.qp ? `${number.format(quest.qp)} QP` : 'bez QP'));
  if (quest.members != null) chips.append(element('span', quest.members ? 'Members' : 'F2P'));
  const opened = quest.status === 'COMPLETED' ? null : unlockBadge(plannerState?.unlocks?.get(id));
  if (opened) chips.append(opened);
  return chips;
}

// Brakujące poziomy z całej drogi. Przy każdym stoi quest, który go wymaga, jeśli to nie ten z karty.
function routeLevels(route, player) {
  return [...route.levels].map(([name, target]) => {
    const sources = route.left.filter(({ entry }) => missingLevels(entry, player).some(need => need.name === name && need.target === target));
    const source = sources.find(({ title }) => title === route.root) ?? sources[0];
    const options = source.entry.levels.find(list => list.some(([skill, level]) => skill === name && level === target));
    const notes = [];
    if (source.title !== route.root) notes.push(`do ${source.record.title}`);
    if (options.length > 1) notes.push(`albo ${options.filter(([skill]) => skill !== name).map(([skill, level]) => `${skill} ${level}`).join(', ')}`);
    if (options.find(([skill]) => skill === name)[2]) notes.push('możliwy boost');
    return { step: stepLevel(player, name, target), note: notes.join(' · '), own: source.title === route.root };
  }).sort((a, b) => (a.step.remaining ?? Infinity) - (b.step.remaining ?? Infinity));
}

function questVerdict(quest, quests, levels) {
  if (quest.status === 'COMPLETED') return 'Masz ten quest za sobą.';
  if (questKind(quest.title) === 'seasonal' && quest.status === 'NOT_STARTED') return 'Quest sezonowy: zaczniesz go tylko w czasie jego wydarzenia.';
  const missing = [quests && plural(quests, ['questa', 'questów', 'questów']), levels && plural(levels, ['poziomu', 'poziomów', 'poziomów'])].filter(Boolean);
  if (missing.length) return `Brakuje Ci ${missing.join(' i ')}.`;
  if (quest.status === 'STARTED') return 'Quest w toku. Masz potrzebne poziomy i questy.';
  return quest.eligible === false ? 'Jagex nie pozwala jeszcze zacząć, a dane nie mówią dlaczego. Sprawdź warunki w grze.' : 'Masz potrzebne poziomy i questy.';
}

// catalog: undefined podczas wczytywania, null, gdy się nie udało.
function renderQuestCard(player, catalog) {
  const { id, expedition, trail } = questCardState;
  const quest = player.quests.get(id);
  const { title: heading, body } = questSheet;
  heading.textContent = quest.title;
  const nodes = [];
  const section = text => nodes.push(element('h3', text));
  if (trail.length) {
    const back = trail.at(-1);
    nodes.push(actionButton(`← ${player.quests.get(back).title}`, () => followQuest(back), 'insight-link quest-back'));
  } else if (expedition) nodes.push(element('p', `Krok wyprawy: ${expedition}`, 'sheet-lead'));
  nodes.push(questChips(quest, id));

  const title = catalog ? catalogTitle(catalog, id, quest.title) : undefined;
  const entry = catalog?.quests[title];
  const todo = quest.status !== 'COMPLETED';
  if (!todo) nodes.push(element('p', questVerdict(quest), 'skill-sentence'));
  if (catalog === undefined) nodes.push(element('p', 'Wczytuję wymagania…', 'footnote'));
  else if (!catalog) {
    nodes.push(element('p', 'Nie udało się wczytać wymagań.'), actionButton('Spróbuj ponownie', () => showQuestCard({ ...questCardState }), ''));
  } else if (!entry) nodes.push(element('p', 'Tego questa nie ma w katalogu. Sprawdź go na Wiki.'));
  else {
    const requirements = questRequirements(title, quest, player, catalog);
    if (todo) {
      const [verdict, ...path] = questNeeds(quest, id, player, catalog);
      nodes.push(verdict, ...requirements, ...path);
    } else nodes.push(...requirements);
  }

  if (todo && entry) {
    const { items, checks } = packList(title, entry);
    // Wymagania samego questa stoją wyżej; tu zostają uwagi o przedmiotach i niepewne pozycje z dalszej drogi.
    const conditions = [...checks, ...questRoute(title, player, catalog).unknown.filter(name => !entry.requires?.includes(name))
      .map(name => `${plainTitle(name)}: Jagex nie podaje, czy masz to za sobą.`)];
    if (conditions.length) {
      section('Sprawdź w grze');
      const list = element('ul', undefined, 'pack-checks');
      list.append(...conditions.map(text => element('li', text)));
      nodes.push(list);
    }
    if (items.length) {
      section('Zabierz z banku');
      nodes.push(...packNodes(items, id, player.snapshot.playerData.name));
      if ('wakeLock' in navigator) nodes.push(awakeButton());
    }
  }
  const guide = questWikiLink(title ?? quest.title);
  guide.textContent = 'Otwórz poradnik na Wiki';
  guide.className = 'primary button-link';
  guide.target = '_blank';
  guide.rel = 'noopener';
  nodes.push(guide);
  if (nodes.some(node => node.matches('.pack-list'))) nodes.push(element('p', 'Nazwy przedmiotów są po angielsku, jak w grze. Źródło list: RuneScape Wiki, CC BY-NC-SA 3.0. Ikony przedmiotów: Jagex.', 'footnote'));
  body.replaceChildren(...nodes);
}

const ownLevel = (name, player) => name === 'QP' ? player.snapshot.playerData.qp : player.current.levels[name];
const svgNode = (tag, attributes) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};

// Czego brakuje do questa na całej drodze: questy (bez niego samego) i poziomy. Bez wpisu w katalogu: null.
function questPath(quest, player, catalog) {
  const title = catalogTitle(catalog, quest.id, quest.title);
  if (!Object.hasOwn(catalog.quests, title ?? '')) return null;
  const route = questRoute(title, player, catalog);
  const steps = route.left.filter(item => item.title !== title).map(item => questStep(item, player, route));
  return { title, route, steps, levels: routeLevels(route, player) };
}

// Najpierw to, co można robić od razu, potem najgłębsze zablokowane, a na końcu te tuż przed celem.
const routeOrder = steps => [...steps.filter(step => step.ready).sort((a, b) => b.started - a.started), ...steps.filter(step => !step.ready).reverse()];

function questNeeds(quest, id, player, catalog) {
  const path = questPath({ ...quest, id }, player, catalog);
  const { steps, levels } = path;
  const verdict = element('p', questVerdict(quest, steps.length, levels.length), 'skill-sentence');
  if (!steps.some(step => step.id === questCardState.pick)) questCardState.pick = routeOrder(steps)[0]?.id ?? null;
  const nodes = [verdict];
  if (steps.length || levels.length) {
    const pick = element('div', undefined, 'route-pick');
    pick.setAttribute('aria-live', 'polite');
    nodes.push(routeSky(path, quest, catalog, () => renderPick(pick, steps)));
    if (steps.length) nodes.push(pick);
    renderPick(pick, steps);
  }
  if (levels.length) {
    nodes.push(element('h3', 'Brakujące poziomy'), levelRings(levels));
  }
  return nodes;
}

/* ---------- Requirements: wszystko, czego quest wymaga, także to, co gracz już ma ---------- */

const plainTitle = title => title.replace(/ \(quest\)$/, '');

// Jedno wymaganie: znak, nazwa i stan słowami, żeby kolor nie był jedyną wskazówką. met: null, gdy strona tego nie wie.
function needRow(met, name, state, { icon, open } = {}) {
  const item = element('li');
  const row = open ? actionButton('', open, 'need-row') : element('div', undefined, 'need-row');
  row.dataset.met = met === null ? 'unknown' : String(met);
  const mark = element('i', met === null ? '?' : met ? '✓' : '');
  mark.setAttribute('aria-hidden', 'true');
  const words = element('span');
  words.append(element('b', name));
  const detail = element('small', state);
  words.append(detail);
  // Przy skillu z przodu stoi jego ikona, a znak schodzi do stanu, więc na telefonie mieszczą się dwa w rzędzie.
  if (icon) detail.prepend(mark);
  row.append(icon ?? mark, words);
  item.append(row);
  return item;
}

function levelNeed(options, player, completed) {
  const known = options.map(([name, target, boost]) => ({ name, target, boost, own: ownLevel(name, player) }));
  const gap = ({ own, target }) => finite(own) ? target - own : Infinity;
  const best = known.reduce((a, b) => gap(b) < gap(a) ? b : a);
  const { name, target, boost, own } = best;
  const met = completed || (gap(best) <= 0 ? true : known.every(option => finite(option.own)) ? false : null);
  const state = [finite(own) ? `masz ${number.format(own)}` : 'brak danych gracza'];
  if (met === false && boost) state.push('możliwy boost');
  const others = known.filter(option => option !== best);
  if (others.length) state.push(`albo ${others.map(option => `${option.name} ${option.target}`).join(', ')}`);
  if (name === 'QP') return needRow(met, `Quest Points ${number.format(target)}`, state.join(' · '), { icon: element('b', 'QP') });
  const icon = skillLabel(name);
  icon.querySelector('.skill-name').remove();
  const row = needRow(met, `${name} ${target}`, state.join(' · '), { icon, open: () => openSkillCard(name, target) });
  if (others.length) row.className = 'need-wide';
  return row;
}

function questNeed(title, player, catalog, partial = false) {
  const found = profileTitles(player, catalog).get(title);
  const status = found?.record.status;
  if (status === 'COMPLETED' || provenByLater(title, player, catalog)) {
    return needRow(true, found?.record.title ?? plainTitle(title), 'ukończony', { open: found && (() => followQuest(found.id)) });
  }
  if (!knownStatus(status)) return needRow(null, plainTitle(title), 'Jagex nie podaje, czy masz to za sobą');
  const state = [status === 'STARTED' ? 'w toku' : 'nierozpoczęty', partial && 'wystarczy ukończyć część'].filter(Boolean).join(' · ');
  // Przy rozpoczętym queście nie widać, czy potrzebna część jest już zrobiona.
  return needRow(partial && status === 'STARTED' ? null : false, found.record.title, state, { open: () => followQuest(found.id) });
}

function questRequirements(title, quest, player, catalog) {
  const entry = catalog.quests[title];
  const completed = quest.status === 'COMPLETED';
  const quests = new Map((entry.requires ?? []).map(name => [name, false]));
  const others = [];
  for (const text of packList(title, entry).conditions) {
    const [, kind, name] = text.match(/^(Częściowe|Pełne) ukończenie — (.+)$/) ?? [];
    if (name) { if (!quests.has(name)) quests.set(name, kind === 'Częściowe'); }
    else if (text === 'Szczegóły wymagań są na stronie questa.') others.push(needRow(null, 'Pełna lista wymagań jest tylko na Wiki', 'otwórz poradnik'));
    else {
      const met = completed || conditionMet(text, player, catalog);
      others.push(needRow(met || null, text, met ? 'spełnione' : 'sprawdź w grze'));
    }
  }
  const groups = [
    ['Skille', (entry.levels ?? []).map(options => levelNeed(options, player, completed)), 'need-list need-skills'],
    ['Questy', [...quests].map(([name, partial]) => questNeed(name, player, catalog, partial)), 'need-list'],
    ['Inne', others, 'need-list'],
  ].filter(([, rows]) => rows.length);
  const nodes = [element('h3', 'Requirements')];
  if (!groups.length) nodes.push(element('p', 'Ten quest nie wymaga żadnych poziomów ani innych questów.', 'need-none'));
  for (const [name, rows, style] of groups) {
    const group = element('div', undefined, 'need-group');
    const list = element('ul', undefined, style);
    list.append(...rows);
    group.append(element('h4', name), list);
    nodes.push(group);
  }
  return nodes;
}

/* ---------- Mapa drogi: gwiazdozbiór ---------- */

// Układ drogi od dołu (gotowe do startu) do celu na górze. edges: tylko najkrótsze połączenia, bo resztę widać po drodze.
function routeLayout({ title: root, steps }, name, catalog, perRow) {
  const all = [...steps, { title: name, catalogTitle: root, goal: true }];
  const titles = new Set(all.map(step => step.catalogTitle));
  // Cel zależy od wszystkiego, więc zostaje na górze także wtedy, gdy katalog ma w danych pętlę.
  const needs = new Map(all.map(({ catalogTitle: title }) => [title, (catalog.quests[title]?.requires ?? []).filter(next => titles.has(next) && next !== title && next !== root)]));
  const depth = new Map();
  const measure = (title, path) => {
    if (depth.has(title)) return depth.get(title);
    if (path.includes(title)) return 0;
    const value = Math.max(-1, ...needs.get(title).map(next => measure(next, [...path, title]))) + 1;
    depth.set(title, value);
    return value;
  };
  for (const title of titles) measure(title, []);
  const rows = [];
  for (let level = 0; level <= Math.max(...depth.values()); level++) {
    const layer = all.filter(step => !step.goal && depth.get(step.catalogTitle) === level);
    // Szeroka warstwa dzieli się na równe rzędy, żeby nazwy na siebie nie wchodziły.
    const count = Math.ceil(layer.length / perRow);
    for (let i = 0; i < count; i++) rows.push(layer.filter((_, n) => n % count === i));
  }
  rows.push([all.at(-1)]);
  const reaches = (from, to, seen = new Set()) => needs.get(from).some(next => next === to || !seen.has(next) && seen.add(next) && reaches(next, to, seen));
  const edges = [...needs].flatMap(([title, list]) => list.filter(next => !list.some(other => other !== next && reaches(other, next))).map(next => [next, title]));
  return { rows, edges, roots: all.filter(step => !needs.get(step.catalogTitle).length) };
}

function routeSky(path, quest, catalog, onPick) {
  const { rows, edges, roots } = routeLayout(path, quest.title, catalog, innerWidth > 600 ? 4 : 3);
  const gap = 96;
  const height = rows.length * gap + 84;
  const sky = element('div', undefined, 'route-sky');
  sky.style.height = `${height}px`;
  const spots = new Map();
  rows.forEach((row, r) => row.forEach((step, i) => {
    // Pojedyncze gwiazdy lekko falują, a sąsiednie w rzędzie stoją na przemian wyżej i niżej.
    const wave = row.length === 1 && !step.goal ? Math.sin(r * 2.2) * 18 : 0;
    spots.set(step.catalogTitle, [(i + .5) / row.length * 100 + wave, height - 108 - r * gap - (row.length > 1 && i % 2 ? 16 : 0)]);
  }));
  const start = [50, height - 24];
  const lines = svgNode('svg', { viewBox: `0 0 100 ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const line = (from, to, name) => {
    const middle = (from[1] + to[1]) / 2;
    lines.append(svgNode('path', { d: `M${from}C${from[0]},${middle} ${to[0]},${middle} ${to}`, class: name, 'vector-effect': 'non-scaling-stroke' }));
  };
  const ready = new Set(path.steps.filter(step => step.ready).map(step => step.catalogTitle));
  roots.forEach(step => line(start, spots.get(step.catalogTitle), 'near'));
  edges.forEach(([from, to]) => line(spots.get(from), spots.get(to), ready.has(from) ? 'mid' : 'far'));
  sky.append(lines);
  rows.flat().forEach((step, i) => {
    const [x, y] = spots.get(step.catalogTitle);
    const name = step.title.replace(/^(Recipe for|Dimension of) Disaster: /, '');
    const star = step.goal ? element('div') : actionButton('', () => {
      questCardState.pick = step.id;
      for (const other of sky.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === star));
      onPick();
    });
    star.className = 'route-orb';
    star.dataset.kind = step.goal ? 'goal' : step.ready ? 'ready' : 'blocked';
    star.style.cssText = `left:${x}%;top:${y}px;width:${Math.min(96 / rows.find(row => row.includes(step)).length, 44)}%;animation-delay:${Math.min(i * 45, 600)}ms`;
    const orb = element('i');
    orb.setAttribute('aria-hidden', 'true');
    // Liczba przy gwieździe: ile poziomów brakuje do tego questa.
    const count = step.goal ? path.levels.filter(({ own }) => own).length : step.levels.length;
    if (count) orb.append(element('em', String(count)));
    star.append(orb, element('span', name));
    if (!step.goal) {
      star.setAttribute('aria-pressed', String(step.id === questCardState.pick));
      star.setAttribute('aria-label', `${step.title}, ${stepHint(step)}`);
    }
    sky.append(star);
  });
  const { done } = path.route;
  const you = element('p', done ? `Jesteś tutaj, ${plural(done, ['quest', 'questy', 'questów'])} tej drogi za Tobą` : 'Jesteś tutaj', 'route-you');
  you.style.top = `${start[1]}px`;
  sky.append(you);
  return sky;
}

function renderPick(slot, steps) {
  const step = steps.find(item => item.id === questCardState.pick);
  if (!step) return;
  const words = element('div');
  const opened = plannerState?.unlocks?.get(step.id);
  words.append(element('small', step.ready ? step.started ? 'Dokończ' : 'Możesz robić teraz' : 'Jeszcze zablokowany'), element('b', step.title));
  const hint = !step.ready ? stepHint(step) : opened ? `odblokowuje ${number.format(opened)}` : '';
  if (hint) words.append(element('span', hint));
  slot.toggleAttribute('data-ready', step.ready);
  slot.replaceChildren(words, actionButton('Otwórz', () => followQuest(step.id), 'primary'));
}

function levelRings(levels) {
  const list = element('ul', undefined, 'level-rings');
  list.append(...levels.map(({ step, note }) => {
    const item = element('li');
    const skill = step.kind === 'level';
    const ring = skill ? actionButton('', () => openSkillCard(step.name, step.target), 'level-ring') : element('div', undefined, 'level-ring');
    const dial = element('span', undefined, 'level-dial');
    dial.style.setProperty('--part', `${Math.round(step.fraction * 100)}%`);
    if (skill) dial.append(skillLabel(step.name));
    else dial.append(element('b', 'QP'));
    ring.append(dial, element('b', `${step.from} → ${step.target}`), element('span', skill ? step.name : 'Quest Points'));
    if (skill) ring.append(element('span', `${formatXP(step.remaining)} XP`));
    if (note) ring.append(element('small', note));
    item.append(ring);
    return item;
  }));
  return list;
}

// Ikony przedmiotów z gry (źródło: RuneScape Wiki) leżą w site/items/. Bez nich lista działa dalej, z samymi kwadracikami.
let itemIconsRequest;
function loadItemIcons() {
  itemIconsRequest ??= fetch('./data/quest-item-icons.json', { signal: AbortSignal.timeout(10000) })
    .then(response => response.ok ? response.json() : Promise.reject(new Error('Item icons unavailable')))
    .catch(() => {
      itemIconsRequest = undefined;
      return {};
    });
  return itemIconsRequest;
}

// Ikona staje w polu do odhaczania. Pozycja z kilkoma przedmiotami pokazuje najwyżej cztery.
function fillSlot(slot, names = []) {
  const count = () => { slot.dataset.icons = slot.querySelectorAll('img').length; };
  slot.append(...names.map(name => {
    const icon = element('img');
    icon.alt = '';
    icon.addEventListener('error', () => { icon.remove(); count(); });
    icon.src = `./items/${name}.webp`;
    return icon;
  }));
  count();
}

function packNodes(items, questId, name) {
  const ticks = new Set(loadTicks(name)[questId] ?? []);
  const list = element('ul', undefined, 'pack-list');
  const count = element('p', undefined, 'footnote');
  count.setAttribute('role', 'status');
  const update = () => {
    const done = list.querySelectorAll('input:checked').length;
    count.textContent = done === items.length ? 'Plecak gotowy. Powodzenia!' : `Spakowane: ${done} z ${items.length}`;
  };
  const slots = [];
  list.append(...items.map(text => {
    const { name: label, note, parts } = packItem(text);
    const item = element('li');
    const field = element('label');
    const box = element('input');
    box.type = 'checkbox';
    box.checked = ticks.has(text);
    box.addEventListener('change', () => { saveTick(name, questId, text, box.checked); update(); });
    const words = element('span');
    words.append(element('b', label));
    if (note) words.append(element('small', note));
    words.append(...parts.map(part => element('small', `• ${part.replace(/^or /, 'albo ')}`)));
    const slot = element('span', undefined, 'pack-slot');
    slot.append(box);
    slots.push([slot, text]);
    field.append(slot, words);
    item.append(field);
    return item;
  }));
  update();
  loadItemIcons().then(icons => slots.forEach(([slot, text]) => fillSlot(slot, icons[text])));
  return [list, count];
}

function awakeButton() {
  const awake = element('button', undefined, 'pack-awake');
  awake.type = 'button';
  const paint = on => {
    awake.setAttribute('aria-pressed', String(on));
    awake.replaceChildren(element('span', 'Nie wygaszaj ekranu'), element('b', on ? 'WŁ.' : 'WYŁ.'));
  };
  paint(wantAwake);
  awake.addEventListener('click', async () => {
    wantAwake = awake.getAttribute('aria-pressed') !== 'true';
    const on = await keepAwake(wantAwake);
    wantAwake = on;
    paint(on);
  });
  return awake;
}
