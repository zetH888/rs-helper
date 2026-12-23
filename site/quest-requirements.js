'use strict';

let questCatalogRequest;

function loadQuestCatalog() {
  questCatalogRequest ??= fetch('./data/quest-requirements.json', {
    signal: AbortSignal.timeout(10000),
  }).then(response => {
    if (!response.ok) throw new Error('Quest catalogue unavailable');
    return response.json();
  }).then(catalog => {
    if (!catalog?.quests || !catalog?.titles || !catalog?.ids) {
      throw new Error('Invalid quest catalogue');
    }
    return catalog;
  }).catch(error => {
    questCatalogRequest = undefined;
    throw error;
  });
  return questCatalogRequest;
}

function questTitleKey(title) {
  return searchKey(title).replace(/[–—]/g, '-').replace(/\s+/g, ' ');
}

// Tytuł questa w katalogu Wiki: najpierw po ID Jagex, potem po nazwie.
function catalogTitle(catalog, id, title) {
  if (Object.hasOwn(catalog.ids, id)) return catalog.ids[id];
  const key = questTitleKey(title);
  return Object.hasOwn(catalog.titles, key) ? catalog.titles[key] : undefined;
}

// Ile nieukończonych questów gracza wymaga danego questa, bezpośrednio lub przez inne questy.
function questUnlocks(player, catalog) {
  const byTitle = new Map();
  for (const [id, record] of player.quests) {
    const title = catalogTitle(catalog, id, record.title);
    if (title) byTitle.set(title, { id, record });
  }
  const dependents = new Map();
  for (const [title, entry] of Object.entries(catalog.quests)) {
    for (const required of entry.requires ?? []) {
      if (!dependents.has(required)) dependents.set(required, []);
      dependents.get(required).push(title);
    }
  }
  const counts = new Map();
  for (const [title, { id, record }] of byTitle) {
    if (record.status === 'COMPLETED') continue;
    const seen = new Set([title]);
    const queue = [title];
    let count = 0;
    for (let i = 0; i < queue.length; i++) {
      for (const next of dependents.get(queue[i]) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
        const status = byTitle.get(next)?.record.status;
        if (status && status !== 'COMPLETED') count++;
      }
    }
    counts.set(id, count);
  }
  return counts;
}

// Warunki opisane słowami, które profil jednak rozstrzyga: spełnionych nie każemy sprawdzać w grze.
// Stoją tu questy, których ukończenie załatwia warunek; bez nich warunek zostaje na liście.
const settledBy = new Map([
  ['Ability to enter Morytania', ['Priest in Peril']],
  ['The quest Druidic Ritual must be completed to speak with Sanfew about One Small Favour', ['Druidic Ritual']],
]);
function conditionMet(text, player, catalog) {
  const done = title => profileTitles(player, catalog).get(title)?.record.status === 'COMPLETED';
  const partial = text.match(/^Częściowe ukończenie — (.+)$/)?.[1];
  if (partial) return done(partial) || provenByLater(partial, player, catalog);
  if (/ prior to the addition of Stolen Hearts and Diamond in the Rough/.test(text)) return done('Stolen Hearts') && done('Diamond in the Rough');
  if (/entry to the Warriors' Guild/.test(text)) {
    const { Attack, Strength } = player.current.levels;
    return Attack >= 99 || Strength >= 99 || Attack + Strength >= 130;
  }
  const level = text.match(/^Defence (\d+) \(only Black Arm Gang/)?.[1];
  if (level) return player.current.levels.Defence >= Number(level);
  return settledBy.get(text)?.every(done) ?? false;
}

// Samouczków (np. Anachronia base camp tutorial) Jagex nie podaje, ale ukończony quest, który ich wymaga, dowodzi, że są zrobione.
function provenByLater(title, player, catalog) {
  const titles = profileTitles(player, catalog);
  return !titles.has(title) && Object.entries(catalog.quests)
    .some(([later, entry]) => entry.requires?.includes(title) && titles.get(later)?.record.status === 'COMPLETED');
}

// Droga do questa: on sam i wszystko, czego wymaga, bez zaglądania za ukończone questy (te mają już wszystko za sobą).
// left: pozycje do zrobienia, unknown: takie, których statusu Jagex nie podaje, done: ile pozycji drogi jest już ukończonych,
// levels: brakujące poziomy (najwyższy potrzebny próg każdej umiejętności).
function questRoute(root, player, catalog) {
  const byTitle = profileTitles(player, catalog);
  const all = new Set([root]);
  for (const title of all) for (const required of catalog.quests[title]?.requires ?? []) all.add(required);
  const left = [];
  const unknown = [];
  const open = new Set([root]);
  for (const title of open) {
    const found = byTitle.get(title);
    if (found?.record.status === 'COMPLETED' || provenByLater(title, player, catalog)) continue;
    if (found && knownStatus(found.record.status)) left.push({ title, id: found.id, record: found.record, entry: catalog.quests[title] ?? {} });
    else unknown.push(title);
    for (const required of catalog.quests[title]?.requires ?? []) open.add(required);
  }
  const levels = new Map();
  for (const { entry } of left) {
    for (const need of missingLevels(entry, player)) levels.set(need.name, Math.max(need.target, levels.get(need.name) ?? 0));
  }
  const done = [...all].filter(title => byTitle.get(title)?.record.status === 'COMPLETED').length;
  return { root, left, unknown, levels, done };
}

const titleCache = new WeakMap();
function profileTitles(player, catalog) {
  if (!titleCache.has(player)) {
    const map = new Map();
    for (const [id, record] of player.quests) {
      const title = catalogTitle(catalog, id, record.title);
      if (title) map.set(title, { id, record });
    }
    titleCache.set(player, map);
  }
  return titleCache.get(player);
}

// Brakujące poziomy jednego questa. Przy wymaganiu „albo” bierzemy opcję, do której jest najbliżej.
function missingLevels(entry, player) {
  const missing = [];
  for (const options of entry?.levels ?? []) {
    const levels = options.map(([name, target]) => ({ name, target, actual: name === 'QP' ? player.snapshot.playerData.qp : player.current.levels[name] }));
    if (levels.some(({ actual, target }) => !finite(actual) || actual >= target)) continue;
    missing.push(levels.sort((a, b) => (a.target - a.actual) - (b.target - b.actual))[0]);
  }
  return missing;
}

function questBlockers(quest, id, player, catalog) {
  const titleFor = (id, title) => catalogTitle(catalog, id, title);
  const root = titleFor(id, quest.title);
  if (!Object.hasOwn(catalog.quests, root)) return null;

  const progress = new Map();
  for (const [questId, record] of player.quests) {
    const title = titleFor(questId, record.title);
    if (title) progress.set(title, record);
  }
  const visited = new Set([root]);
  const queue = [root];
  const groups = [];

  for (let i = 0; i < queue.length; i++) {
    const title = queue[i];
    const entry = catalog.quests[title];
    const blockers = [];
    const manual = [];
    for (const dependency of entry.requires ?? []) {
      const record = progress.get(dependency);
      if (record?.status === 'COMPLETED' || provenByLater(dependency, player, catalog)) continue;
      const name = record?.title ?? dependency;
      if (knownStatus(record?.status)) {
        const action = record.status === 'STARTED' ? 'Dokończ quest' : 'Ukończ quest';
        blockers.push(`${name} · ${action}`);
      } else {
        manual.push(`${name} · status niedostępny w profilu`);
      }
      if (!visited.has(dependency) && Object.hasOwn(catalog.quests, dependency)) {
        visited.add(dependency);
        queue.push(dependency);
      }
    }

    for (const options of entry.levels ?? []) {
      const levels = options.map(([name, target, boost]) => {
        const actual = name === 'QP' ? player.snapshot.playerData.qp : player.current.levels[name];
        return { name, actual, target, boost };
      });
      if (levels.some(({ actual, target }) => finite(actual) && actual >= target)) continue;
      const describe = ({ name, actual, target, boost }) => {
        const required = number.format(target);
        if (!finite(actual)) return `${name} · wymagane ${required}, brak danych gracza`;
        const gap = number.format(target - actual);
        const unit = name === 'QP' ? 'QP' : target - actual === 1 ? 'poziomu' : 'poziomów';
        return `${name} ${number.format(actual)} / ${required} · brakuje ${gap} ${unit}${boost ? ' (możliwy boost)' : ''}`;
      };
      const descriptions = levels.map(describe);
      const message = descriptions.length > 1 ? `Jedna z opcji — ${descriptions.join(' albo ')}` : descriptions[0];
      (levels.every(({ actual }) => finite(actual)) ? blockers : manual).push(message);
    }

    manual.push(...(entry.manual ?? []).filter(text => !conditionMet(text, player, catalog)));
    groups.push({ title, name: progress.get(title)?.title ?? title, blockers, manual });
  }
  return groups;
}

function questWikiLink(title) {
  const link = element('a', 'RuneScape Wiki');
  link.href = 'https://runescape.wiki/w/' + encodeURIComponent(title.replace(/ /g, '_'));
  return link;
}

function questBlockerPanel(quest, id, player) {
  const panel = element('div', undefined, 'quest-blockers');
  panel.setAttribute('aria-live', 'polite');

  function addList(container, rows) {
    const list = element('ul');
    list.append(...rows.map(text => element('li', text)));
    container.append(list);
  }

  function addGroup(container, group, heading) {
    if (heading) container.append(element('strong', group.name));
    if (group.blockers.length) addList(container, group.blockers);
    if (group.manual.length) {
      const checks = element('details', undefined, 'quest-manual-checks');
      checks.append(element('summary', 'Sprawdź w grze'));
      addList(checks, group.manual);
      container.append(checks);
    }
    container.append(questWikiLink(group.title));
  }

  async function load() {
    panel.textContent = 'Wczytuję wymagania…';
    try {
      const catalog = await loadQuestCatalog();
      const groups = questBlockers(quest, id, player, catalog);
      panel.replaceChildren();
      if (!groups) {
        panel.append(element('p', 'Brak szczegółów w katalogu.'), questWikiLink(quest.title));
        return;
      }

      const [direct, ...chain] = groups;
      if (!direct.blockers.length) {
        const message = quest.eligible === false
          ? 'Dostępne dane nie wyjaśniają blokady Jagex.'
          : 'Sprawdzone wymagania bezpośrednie są spełnione.';
        panel.append(element('p', message));
      }
      addGroup(panel, direct);

      const pending = chain.filter(group => group.blockers.length || group.manual.length);
      if (pending.length) {
        const details = element('details', undefined, 'quest-prerequisites');
        details.append(element('summary', 'Braki w questach poprzedzających'));
        for (const group of pending) {
          const section = element('div', undefined, 'quest-prerequisite');
          addGroup(section, group, true);
          details.append(section);
        }
        panel.append(details);
      }
    } catch {
      const retry = element('button', 'Spróbuj ponownie');
      retry.type = 'button';
      retry.addEventListener('click', load);
      panel.replaceChildren(element('p', 'Nie udało się wczytać wymagań.'), retry);
    }
  }

  return { panel, load };
}
