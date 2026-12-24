'use strict';

// Karta questa: jedno okno ze wszystkim o queście, bez rozwijanych sekcji w środku. Najpierw czego brakuje
// na całej drodze, potem rzeczy do zabrania, odhaczane ręcznie, bo strona nie widzi banku.
// Zaznaczenia zostają w tej przeglądarce.
let questSheet;
// trail: questy, przez które gracz przeszedł w tym oknie; all: czy widać całą drogę.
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

// Dzieli wymagania z katalogu na rzeczy do odhaczenia i warunki do sprawdzenia w grze.
// Pozycja z listą pod spodem (warianty albo części) zostaje w całości, bo jej nagłówek sam niczego nie mówi.
function packList(title, entry) {
  const items = [];
  const checks = [];
  for (const text of entry?.manual ?? []) {
    const item = text.match(/^Przedmioty — (.+)$/s)?.[1];
    if (!item) checks.push(text);
    // Tego gracz nie zabiera ze sobą: dostaje to w trakcie albo dopiero przy powtórce.
    else if (/^(Obtained during|After starting a new replay|Items marked with)\b/.test(item)) continue;
    else if (item.includes('\n')) items.push(item);
    else if (packNote.test(item)) { if (!/following$|also need$|^To |^For /i.test(item)) checks.push(item); }
    else items.push(item);
  }
  const fix = packFixes[title];
  return { items: fix?.items ?? items, checks: [...checks.filter(text => !fix || !text.match(packNote)), ...(fix?.checks ?? [])] };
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
  showQuestCard({ id, expedition, trail: [], all: false });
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
  showQuestCard({ id, expedition, trail: seen < 0 ? path : path.slice(0, seen), all: false });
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
    return { step: stepLevel(player, name, target), note: notes.join(' · ') };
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
  const { id, expedition, trail, all } = questCardState;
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
  else if (catalog === undefined) nodes.push(element('p', 'Wczytuję wymagania…', 'footnote'));
  else if (!catalog) {
    nodes.push(element('p', 'Nie udało się wczytać wymagań.'), actionButton('Spróbuj ponownie', () => showQuestCard({ ...questCardState }), ''));
  } else if (!entry) nodes.push(element('p', 'Tego questa nie ma w katalogu. Sprawdź go na Wiki.'));
  else nodes.push(...questNeeds(title, entry, quest, player, catalog));

  if (todo && entry) {
    const { items, checks } = packList(title, entry);
    const route = questRoute(title, player, catalog);
    const conditions = [...checks.filter(text => !conditionMet(text, player, catalog)),
      ...entry.levels?.filter(options => options.some(([name]) => !finite(ownLevel(name, player))) && !options.some(([name, target]) => ownLevel(name, player) >= target))
        .map(options => `${options.map(([name, target]) => `${name} ${target}`).join(' albo ')}: brak danych gracza.`) ?? [],
      ...route.unknown.map(name => `${name.replace(/ \(quest\)$/, '')}: Jagex nie podaje, czy masz to za sobą.`)];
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
  if (nodes.some(node => node.matches('.pack-list'))) nodes.push(element('p', 'Nazwy przedmiotów są po angielsku, jak w grze. Źródło list: RuneScape Wiki, CC BY-NC-SA 3.0.', 'footnote'));
  body.replaceChildren(...nodes);
}

const ownLevel = (name, player) => name === 'QP' ? player.snapshot.playerData.qp : player.current.levels[name];
// Długą drogę (nowa postać ma nawet kilkadziesiąt questów) pokazujemy najpierw w skrócie.
const shownSteps = 8;

// Cała droga na jednym poziomie: brakujące questy w kolejności robienia i brakujące poziomy.
function questNeeds(title, entry, quest, player, catalog) {
  const route = questRoute(title, player, catalog);
  const steps = route.left.filter(item => item.title !== title).map(item => questStep(item, player, route));
  const levels = routeLevels(route, player);
  const nodes = [element('p', questVerdict(quest, steps.length, levels.length), 'skill-sentence')];
  if (steps.length) {
    // Najpierw to, co można robić od razu, potem najgłębsze zablokowane, a na końcu te tuż przed celem.
    const order = [...steps.filter(step => step.ready).sort((a, b) => b.started - a.started), ...steps.filter(step => !step.ready).reverse()];
    const visible = questCardState.all || order.length <= shownSteps + 2 ? order : order.slice(0, shownSteps);
    const list = element('ol', undefined, 'expedition-steps quest-route');
    list.append(...visible.map(step => {
      const row = element('li');
      if (step.ready) row.dataset.ready = '';
      row.append(actionButton(step.title, () => followQuest(step.id)), element('small', stepHint(step)));
      return row;
    }));
    nodes.push(element('h3', 'Najpierw zrób'), list);
    if (visible.length < order.length) nodes.push(actionButton(`Pokaż całą drogę (${number.format(order.length)})`, () => {
      questCardState.all = true;
      renderQuestCard(player, catalog);
      questSheet.body.querySelectorAll('.quest-route button')[shownSteps]?.focus();
    }, ''));
  }
  if (levels.length) {
    const list = element('div', undefined, 'route-levels');
    list.append(...levels.map(({ step, note }) => {
      const row = levelRow(step);
      if (note) row.append(element('small', note, 'level-note'));
      return row;
    }));
    nodes.push(element('h3', 'Wbij'), list);
    if (entry.levels?.some(options => options.some(([name, target]) => ownLevel(name, player) >= target))) nodes.push(element('p', 'Pozostałe poziomy do tego questa już masz.', 'footnote'));
  }
  return nodes;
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
    field.append(box, words);
    item.append(field);
    return item;
  }));
  update();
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
