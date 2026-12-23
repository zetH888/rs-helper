'use strict';

// Plecak: telefon jako drugi ekran obok gry. Lista rzeczy do zabrania na questa, odhaczana ręcznie,
// bo strona nie widzi banku. Zaznaczenia zostają w tej przeglądarce.
let backpackSheet;
let backpackLock = null;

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
function packList(title, entry) {
  const items = [];
  const checks = [];
  for (const text of entry?.manual ?? []) {
    const item = text.match(/^Przedmioty — (.+)$/)?.[1];
    if (!item) checks.push(text);
    else if (packNote.test(item)) { if (!/following$|also need$|^To |^For /i.test(item)) checks.push(item); }
    else items.push(item);
  }
  const fix = packFixes[title];
  return { items: fix?.items ?? items, checks: [...checks.filter(text => !fix || !text.match(packNote)), ...(fix?.checks ?? [])] };
}

// „Limestone (limestone bricks will not work)”: nazwa osobno, uwaga mniejszym drukiem pod nią.
// Przy kilku nawiasach nie wiadomo, co jest uwagą, więc tekst zostaje w całości.
function packItem(text) {
  const match = text.match(/^([^(]{3,}?)\s*\(([^()]+)\)\.?$/s);
  if (!match) return { name: text, note: '', later: false };
  const later = /(obtain|acquired|bought|get|purchased).*(during|quest)/i.test(match[2]);
  return { name: match[1], note: later ? 'można zdobyć w trakcie questa' : match[2], later };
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
      if (backpackSheet.dialog.open) backpackLock = lock;
      else await lock.release();
    } else {
      const lock = backpackLock;
      backpackLock = null;
      await lock?.release();
    }
  } catch { backpackLock = null; }
  return Boolean(backpackLock);
}

// Blokada wygaszania znika, gdy karta idzie w tło; po powrocie do Plecaka zakładamy ją znowu.
let wantAwake = false;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && wantAwake && backpackSheet?.dialog.open) keepAwake(true);
});

function openBackpack(questId, expedition = '') {
  const quest = profilePlayer?.quests.get(questId);
  if (!quest) return;
  if (!backpackSheet) {
    backpackSheet = createSheet('backpack-sheet', 'Zamknij Plecak');
    backpackSheet.onClose = () => { wantAwake = false; keepAwake(false); };
  }
  backpackSheet.title.textContent = quest.title;
  backpackSheet.body.replaceChildren(element('p', 'Wczytuję listę…', 'footnote'));
  openSheet(backpackSheet);
  const player = profilePlayer;
  const show = catalog => renderBackpack(questId, quest, player, catalog, expedition);
  loadQuestCatalog().then(show, () => show(null));
}

function renderBackpack(questId, quest, player, catalog, expedition) {
  if (backpackSheet.title.textContent !== quest.title) return;
  const title = catalog ? catalogTitle(catalog, questId, quest.title) : undefined;
  const entry = catalog?.quests[title];
  const { items, checks } = packList(title, entry);
  const name = player.snapshot.playerData.name;
  const nodes = [element('p', expedition ? `Plecak na krok wyprawy: ${expedition}` : 'Plecak na questa', 'sheet-lead')];
  const heading = text => nodes.push(element('h3', text));

  if (items.length) {
    heading('Zabierz z banku');
    const ticks = new Set(loadTicks(name)[questId] ?? []);
    const list = element('ul', undefined, 'pack-list');
    const count = element('p', undefined, 'footnote');
    count.setAttribute('role', 'status');
    const update = () => {
      const done = list.querySelectorAll('input:checked').length;
      count.textContent = done === items.length ? 'Plecak gotowy. Powodzenia!' : `Spakowane: ${done} z ${items.length}`;
    };
    list.append(...items.map(text => {
      const { name: label, note } = packItem(text);
      const item = element('li');
      const field = element('label');
      const box = element('input');
      box.type = 'checkbox';
      box.checked = ticks.has(text);
      box.addEventListener('change', () => { saveTick(name, questId, text, box.checked); update(); });
      const words = element('span');
      words.append(element('b', label));
      if (note) words.append(element('small', note));
      field.append(box, words);
      item.append(field);
      return item;
    }));
    nodes.push(list, count);
    update();
  } else {
    nodes.push(element('p', entry ? 'Katalog nie podaje przedmiotów do zabrania.' : 'Tego questa nie ma w katalogu. Sprawdź go na Wiki.'));
  }

  const levels = (entry?.levels ?? []).map(options => options.map(([skill, target]) =>
    ({ skill, target, actual: skill === 'QP' ? player.snapshot.playerData.qp : player.current.levels[skill] })));
  if (levels.length) {
    heading('Poziomy');
    const list = element('ul', undefined, 'pack-levels');
    list.append(...levels.map(options => {
      const best = options.find(({ actual, target }) => actual >= target) ?? options[0];
      const met = best.actual >= best.target;
      const item = element('li');
      item.dataset.met = String(met);
      item.append(skillLabel(best.skill === 'QP' ? 'Quest Points' : best.skill), element('span', String(best.target)),
        element('b', finite(best.actual) ? `masz ${number.format(best.actual)} ${met ? '✓' : '✗'}` : 'brak danych'));
      return item;
    }));
    nodes.push(list);
  }
  if (checks.length) {
    heading('Sprawdź przed startem');
    const list = element('ul', undefined, 'pack-checks');
    list.append(...checks.map(text => element('li', text)));
    nodes.push(list);
  }
  if ('wakeLock' in navigator) {
    const awake = element('button', undefined, 'pack-awake');
    awake.type = 'button';
    const paint = on => {
      awake.setAttribute('aria-pressed', String(on));
      awake.replaceChildren(element('span', 'Nie wygaszaj ekranu'), element('b', on ? 'WŁ.' : 'WYŁ.'));
    };
    paint(false);
    awake.addEventListener('click', async () => {
      wantAwake = awake.getAttribute('aria-pressed') !== 'true';
      const on = await keepAwake(wantAwake);
      wantAwake = on;
      paint(on);
    });
    nodes.push(awake);
  }
  const guide = questWikiLink(title ?? quest.title);
  guide.textContent = 'Otwórz poradnik na Wiki';
  guide.className = 'primary button-link';
  guide.target = '_blank';
  guide.rel = 'noopener';
  nodes.push(guide);
  if (items.length) nodes.push(element('p', 'Nazwy przedmiotów są po angielsku, jak w grze. Źródło list: RuneScape Wiki, CC BY-NC-SA 3.0.', 'footnote'));
  backpackSheet.body.replaceChildren(...nodes);
}
