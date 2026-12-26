'use strict';

function createQuestView() {
  const pageSize = 12;
  let currentPage = 0;
  let quests = [];
  let currentPlayer;
  let unlocks = null;
  let catalog = null;

  // Najpierw to, co można robić od razu: rozpoczęte, potem gotowe do startu,
  // nierozpoczęte bez danych o wymaganiach, zablokowane, a na końcu ukończone.
  function readiness(quest) {
    if (quest.status === 'STARTED') return 0;
    if (quest.status === 'NOT_STARTED') return readyToStart(quest) ? 1 : quest.eligible === false ? 3 : 2;
    if (quest.status === 'COMPLETED') return 4;
    return 5;
  }

  const filters = {
    TODO: quest => quest.status !== 'COMPLETED',
    READY: readyToStart,
    STARTED: quest => quest.status === 'STARTED',
    COMPLETED: quest => quest.status === 'COMPLETED',
    all: () => true,
  };

  function renderQuestStats() {
    const completed = quests.filter(quest => quest.status === 'COMPLETED').length;
    const started = quests.filter(quest => quest.status === 'STARTED').length;
    const ready = quests.filter(readyToStart).length;
    // Kafelek liczy tak jak dziennik w grze: bez miniquestów, podquestów i questów sezonowych.
    const main = quests.filter(quest => questKind(quest.title) === 'quest');
    const mainDone = main.filter(quest => quest.status === 'COMPLETED').length;
    get('completed').textContent = number.format(mainDone);
    get('quest-count').textContent = plural(quests.length, ['quest i miniquest', 'questy i miniquesty', 'questów i miniquestów']);
    get('completed-max').textContent = main.length ? ` / ${number.format(main.length)}` : '';
    setMeter('completed-meter', mainDone, main.length);
    const bar = element('div', undefined, 'quest-progress');
    bar.setAttribute('aria-hidden', 'true');
    for (const [count, state] of [[completed, 'COMPLETED'], [started, 'STARTED'], [quests.length - completed - started, 'NOT_STARTED']]) {
      const part = element('span');
      part.dataset.status = state;
      part.style.flexGrow = count;
      bar.append(part);
    }
    const legend = [
      [completed, 'ukończone', 'COMPLETED'], [started, 'w toku', 'STARTED'],
      [quests.length - completed - started, 'nierozpoczęte', 'NOT_STARTED'], [ready, 'z nich gotowe do startu', 'READY'],
    ].map(([count, label, state]) => {
      const item = element('span');
      item.dataset.status = state;
      item.append(element('b', number.format(count)), document.createTextNode(` ${label}`));
      return item;
    });
    get('quest-strip').replaceChildren(...(quests.length ? [bar] : []), ...legend);
  }

  // Jedno zdanie o tym, co dzieli gracza od questa. Zanim dojdzie katalog, wie tylko tyle, co Jagex.
  function questNeed(quest) {
    if (quest.status === 'COMPLETED') return { state: 'done', text: 'Ukończony' };
    if (quest.status !== 'STARTED' && questKind(quest.title) === 'seasonal') return { state: 'blocked', text: 'Sezonowy, tylko w czasie wydarzenia' };
    const { steps = [], levels = [] } = catalog ? questPath(quest, currentPlayer, catalog) ?? {} : {};
    const open = quest.eligible !== false;
    const parts = [steps.length && plural(steps.length, ['quest', 'questy', 'questów']),
      levels.length === 1 ? `${levels[0].step.name} ${levels[0].step.target}` : levels.length && plural(levels.length, ['poziom', 'poziomy', 'poziomów'])].filter(Boolean);
    if (quest.status === 'STARTED') {
      return parts.length ? { state: 'blocked', text: `W toku, brakuje: ${parts.join(' i ')}`, steps } : { state: 'started', text: 'W toku' };
    }
    if (quest.eligible === true) return { state: 'ready', text: 'Możesz zacząć' };
    if (parts.length) return { state: 'blocked', text: `Najpierw ${parts.join(' i ')}`, steps };
    return { state: 'blocked', text: open ? 'Brak danych o wymaganiach' : catalog ? 'Sprawdź warunki w grze' : 'Wymagania niespełnione' };
  }

  // Znak questa: tyle gwiazd, ile questów zostało do celu (najwyżej sześć). Zielone można robić od razu.
  function questSigil(steps = [], seed) {
    const dots = routeOrder(steps).slice(0, 6);
    const points = dots.map((_, i) => [8 + i * 62 / dots.length, 28 + Math.sin(i * 2.1 + seed * 1.7) * 13]);
    const goal = [points.length ? 80 : 48, 26];
    const svg = svgNode('svg', { viewBox: '0 0 96 52', class: 'quest-sigil', 'aria-hidden': 'true' });
    if (points.length) svg.append(svgNode('polyline', { points: [...points, goal].join(' ') }));
    svg.append(...points.map(([cx, cy], i) => svgNode('circle', { cx, cy, r: dots[i].ready ? 3.6 : 2.8, class: dots[i].ready ? 'on' : 'off' })),
      svgNode('path', { d: `M${goal[0]} 13l3.4 9.6 9.6 3.4-9.6 3.4-3.4 9.6-3.4-9.6-9.6-3.4 9.6-3.4z`, class: 'goal' }));
    return svg;
  }

  function questRow(quest, index) {
    const need = questNeed(quest);
    const row = element('li');
    row.dataset.state = need.state;
    const button = actionButton('', () => openQuestCard(quest.id), 'quest-open');
    button.setAttribute('aria-haspopup', 'dialog');
    const words = element('span', undefined, 'quest-words');
    words.append(element('b', quest.title), element('span', need.text, 'quest-need'));
    const meta = element('span', undefined, 'quest-meta');
    // Miniquest albo podquest nie ma QP; nie powtarzamy tego, gdy tytuł już to mówi.
    const qp = finite(quest.qp) && (quest.qp || !/miniquest|podquest|subquest/i.test(quest.title));
    const opened = quest.status === 'COMPLETED' ? 0 : unlocks?.get(quest.id);
    meta.append(...[[difficultyNames.get(quest.difficulty), 'quest-difficulty'], [qp && (quest.qp ? `${number.format(quest.qp)} QP` : 'bez QP'), 'quest-qp'],
      [quest.members != null && (quest.members ? 'Members' : 'F2P'), 'quest-access'], [opened && `odblokowuje ${number.format(opened)}`, 'quest-unlocks']]
      .filter(([text]) => text).flatMap(([text, name]) => [element('span', text, name), ' ']));
    button.append(questSigil(need.steps, index), words, meta);
    row.append(button);
    return row;
  }

  const easiestFirst = () => choice('quest-status') === 'READY';

  function matchingQuests() {
    const query = searchKey(get('quest-search').value);
    const filter = filters[choice('quest-status')] ?? filters.TODO;
    const sort = choice('quest-sort');
    const matches = quests.filter(quest => searchKey(quest.title).includes(query) && filter(quest) &&
      (choice('quest-access') !== 'F2P' || quest.members === false));
    const opens = quest => unlocks?.get(quest.id) ?? 0;
    // W tej samej gotowości najpierw to, czego wymaga Quest Cape, a potem to, co otwiera najwięcej questów.
    // Przy samych gotowych questach gotowość niczego nie rozróżnia, więc zastępuje ją trudność.
    const rank = easiestFirst() ? quest => difficultyRank(quest.difficulty) : readiness;
    if (sort === 'readiness') matches.sort((a, b) => rank(a) - rank(b) ||
      countsForQuestCape(b) - countsForQuestCape(a) || opens(b) - opens(a));
    // „Odblokowuje”: najwięcej dalszych questów na górze, a przy remisie gotowe przed zablokowanymi.
    if (sort === 'unlocks') matches.sort((a, b) => opens(b) - opens(a) || readiness(a) - readiness(b));
    return matches;
  }

  function renderQuestList() {
    get('quest-sort-main').textContent = easiestFirst() ? 'Najłatwiejsze' : 'Gotowość';
    const matches = matchingQuests();
    const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
    currentPage = Math.min(currentPage, lastPage);
    const start = pageSize * currentPage;
    const rows = matches.slice(start, start + pageSize).map(questRow);
    if (rows.length === 0) {
      const cell = element('li', undefined, 'quest-empty');
      const query = searchKey(get('quest-search').value);
      const elsewhere = query ? quests.filter(quest => searchKey(quest.title).includes(query)).length : 0;
      const active = document.querySelector('#quest-status input:checked');
      cell.append(elsewhere ? `Nic w filtrze „${active.nextElementSibling.textContent}”${choice('quest-access') === 'F2P' ? ' i „Tylko F2P”' : ''}.` : 'Brak questów pasujących do filtrów.');
      // Szukany quest bywa już ukończony, a lista domyślnie takie chowa.
      if (elsewhere) cell.append(document.createElement('br'), actionButton(`Pokaż ${plural(elsewhere, ['wynik', 'wyniki', 'wyników'])} ze wszystkich questów`, () => {
        document.querySelector('#quest-status input[value=all]').checked = true;
        document.querySelector('#quest-access input[value=all]').checked = true;
        currentPage = 0;
        renderQuestList();
        get('quest-search').focus({ preventScroll: true });
      }, 'quest-elsewhere'));
      rows.push(cell);
    }
    get('quest-list').replaceChildren(...rows);
    get('result-count').textContent = matches.length
      ? `${number.format(start + 1)}–${number.format(Math.min(start + pageSize, matches.length))} z ${number.format(matches.length)}`
      : (latestSnapshot ? '0 wyników' : '');
    get('previous').disabled = currentPage === 0;
    get('next').disabled = currentPage === lastPage;
  }

  get('quest-filters').addEventListener('submit', event => event.preventDefault());
  for (const [id, event] of [['quest-search', 'input'], ['quest-status', 'change'], ['quest-access', 'change'], ['quest-sort', 'change']]) {
    get(id).addEventListener(event, () => {
      currentPage = 0;
      renderQuestList();
    });
  }
  get('quest-access').addEventListener('change', () => saveQuestAccess(currentPlayer, choice('quest-access')));
  for (const [id, direction] of [['previous', -1], ['next', 1]]) {
    get(id).addEventListener('click', () => {
      currentPage += direction;
      renderQuestList();
      // Nowa strona czyta się od góry, więc wracamy do początku listy razem z fokusem.
      const list = get('quest-list');
      list.scrollIntoView({ behavior: smoothScroll(), block: 'start' });
      list.focus({ preventScroll: true });
    });
  }

  return {
    update(player) {
      // Katalog i licznik odblokowań dotyczą poprzedniego odczytu tylko do czasu, aż planner poda nowe.
      currentPlayer = player;
      quests = [...player.quests].map(([id, quest]) => ({ ...quest, id }))
        .sort((a, b) => alphabet.compare(a.title, b.title));
      get('quests').hidden = !quests.length;
      document.querySelector(`#quest-access input[value=${questAccess(player)}]`).checked = true;
      get('quest-account').hidden = false;
      get('quest-account').replaceChildren(element('b', `Konto: ${accountNames[player.account.kind]}.`), ` ${accountReason(player.account)}`);
      renderQuestStats();
      if (!finite(player.current.completed)) get('completed').textContent = 'Brak danych';
      renderQuestList();
    },
    setUnlocks(map, questCatalog) {
      unlocks = map;
      catalog = questCatalog;
      renderQuestList();
    },
    reset() {
      unlocks = null;
      catalog = null;
      get('quest-list').replaceChildren();
      currentPage = 0;
      get('quest-filters').reset();
    },
  };
}
