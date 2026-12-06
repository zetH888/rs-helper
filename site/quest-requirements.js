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

function questBlockers(quest, id, player, catalog) {
  const titleFor = (id, title) => {
    if (Object.hasOwn(catalog.ids, id)) return catalog.ids[id];
    const key = questTitleKey(title);
    return Object.hasOwn(catalog.titles, key) ? catalog.titles[key] : undefined;
  };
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
      if (record?.status === 'COMPLETED') continue;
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

    manual.push(...(entry.manual ?? []));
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
