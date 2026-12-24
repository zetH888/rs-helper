'use strict';

function createQuestView() {
  const pageSize = 12;
  let currentPage = 0;
  let quests = [];
  let currentPlayer;
  let unlocks = null;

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

  function questRequirementBadge({ eligible, title, status }) {
    const state = questKind(title) === 'seasonal' && status === 'NOT_STARTED' ? 'seasonal'
      : eligible === true ? 'met' : eligible === false ? 'unmet' : 'unknown';
    const [icon, label] = {
      met: ['✓', 'Spełnione'],
      unmet: ['!', 'Niespełnione'],
      unknown: ['?', 'Brak danych'],
      seasonal: ['*', 'Sezonowy'],
    }[state];
    const badge = element('span', undefined, 'quest-requirement');
    badge.dataset.requirement = state;
    const marker = element('span', icon, 'quest-requirement-icon');
    marker.setAttribute('aria-hidden', 'true');
    badge.append(marker, document.createTextNode(label));
    if (state === 'seasonal') badge.title = 'Można go zacząć tylko w czasie jego wydarzenia (Wielkanoc, Halloween albo Boże Narodzenie). Quest Cape go nie wymaga.';
    return badge;
  }

  const easiestFirst = () => choice('quest-status') === 'READY';

  function matchingQuests() {
    const query = searchKey(get('quest-search').value);
    const filter = filters[choice('quest-status')] ?? filters.TODO;
    const sort = choice('quest-sort');
    const matches = quests.filter(quest => searchKey(quest.title).includes(query) && filter(quest));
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
    const open = new Set([...get('quest-list').querySelectorAll('details.quest-details[open]')]
      .map(details => details.dataset.questId));
    const matches = matchingQuests();
    const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
    currentPage = Math.min(currentPage, lastPage);
    const start = pageSize * currentPage;
    const rows = matches.slice(start, start + pageSize).map(quest => {
      const row = element('tr');
      // Kolor nazwy jak w dzienniku questów w grze: czerwony, żółty, zielony.
      row.dataset.status = quest.status;
      const state = element('span', labels[quest.status] ?? 'Brak danych', 'status');
      state.dataset.status = quest.status;
      const statusCell = element('td');
      statusCell.append(state);
      const nameCell = element('td', quest.title);
      const details = element('details', undefined, 'quest-details');
      details.dataset.questId = quest.id;
      details.open = open.has(quest.id);
      const fields = [
        ['QP', finite(quest.qp) ? number.format(quest.qp) : 'Brak danych'],
        ['Dostęp', quest.members == null ? 'Brak danych' : quest.members ? 'Members' : 'F2P'],
      ];
      details.append(element('summary', 'Szczegóły'));
      // Status wymagań i QP widać już w wierszu, więc szczegóły pokazują tylko to, czego tam nie ma.
      if (quest.status !== 'COMPLETED') {
        const { panel, load } = questBlockerPanel(quest, quest.id, currentPlayer);
        details.append(panel);
        if (details.open) load();
        else {
          function loadWhenOpened() {
            if (!details.open) return;
            details.removeEventListener('toggle', loadWhenOpened);
            load();
          }
          details.addEventListener('toggle', loadWhenOpened);
        }
      } else details.append(questWikiLink(quest.title));
      const facts = element('dl');
      facts.append(element('dt', 'Dostęp'), element('dd', fields[1][1]));
      details.append(facts);
      // Na wąskim ekranie kolumny wymagań i QP są ukryte, więc ich stan trafia pod nazwę.
      // Trudność i „odblokowuje N” są widoczne zawsze, wymagania i QP tylko na wąskim ekranie.
      const meta = element('div', undefined, 'quest-meta');
      const inlineStatus = element('span', labels[quest.status] ?? 'Brak danych', 'status');
      inlineStatus.dataset.status = quest.status;
      meta.append(inlineStatus);
      const difficulty = difficultyBadge(quest.difficulty);
      if (difficulty) meta.append(difficulty);
      if (quest.status !== 'COMPLETED') {
        const opened = unlockBadge(unlocks?.get(quest.id));
        if (opened) meta.append(opened);
        meta.append(questRequirementBadge(quest));
      }
      // Pozycja bez QP to miniquest albo podquest; nie powtarzamy tego, gdy tytuł już to mówi.
      if (finite(quest.qp) && (quest.qp || !/miniquest|podquest|subquest/i.test(quest.title))) {
        meta.append(element('span', quest.qp ? `${number.format(quest.qp)} QP` : 'bez QP', 'quest-qp'));
      }
      nameCell.append(meta, details);
      const requirementCell = element('td');
      requirementCell.append(questRequirementBadge(quest));
      row.append(nameCell, statusCell, requirementCell, ...fields.map(([, value]) => element('td', value)));
      return row;
    });
    if (rows.length === 0) {
      const row = element('tr');
      const query = searchKey(get('quest-search').value);
      const elsewhere = query ? quests.filter(quest => searchKey(quest.title).includes(query)).length : 0;
      const active = document.querySelector('#quest-status input:checked');
      const cell = element('td', elsewhere ? `Nic w filtrze „${active.nextElementSibling.textContent}”.` : 'Brak questów pasujących do filtrów.');
      // Szukany quest bywa już ukończony, a lista domyślnie takie chowa.
      if (elsewhere) cell.append(document.createElement('br'), actionButton(`Pokaż ${plural(elsewhere, ['wynik', 'wyniki', 'wyników'])} ze wszystkich questów`, () => {
        document.querySelector('#quest-status input[value=all]').checked = true;
        currentPage = 0;
        renderQuestList();
        get('quest-search').focus({ preventScroll: true });
      }, 'quest-elsewhere'));
      cell.colSpan = 5;
      row.append(cell);
      rows.push(row);
    }
    get('quest-list').replaceChildren(...rows);
    get('result-count').textContent = matches.length
      ? `${number.format(start + 1)}–${number.format(Math.min(start + pageSize, matches.length))} z ${number.format(matches.length)}`
      : (latestSnapshot ? '0 wyników' : '');
    get('previous').disabled = currentPage === 0;
    get('next').disabled = currentPage === lastPage;
  }

  get('quest-filters').addEventListener('submit', event => event.preventDefault());
  for (const [id, event] of [['quest-search', 'input'], ['quest-status', 'change'], ['quest-sort', 'change']]) {
    get(id).addEventListener(event, () => {
      currentPage = 0;
      renderQuestList();
    });
  }
  for (const [id, direction] of [['previous', -1], ['next', 1]]) {
    get(id).addEventListener('click', () => {
      currentPage += direction;
      renderQuestList();
      // Nowa strona czyta się od góry, więc wracamy do początku listy razem z fokusem.
      const list = document.querySelector('#quests .table-scroll');
      list.scrollIntoView({ behavior: smoothScroll(), block: 'start' });
      list.focus({ preventScroll: true });
    });
  }

  return {
    update(player) {
      currentPlayer = player;
      quests = [...player.quests].map(([id, quest]) => ({ ...quest, id }))
        .sort((a, b) => alphabet.compare(a.title, b.title));
      get('quests').hidden = !quests.length;
      renderQuestStats();
      if (!finite(player.current.completed)) get('completed').textContent = 'Brak danych';
      renderQuestList();
    },
    setUnlocks(map) {
      unlocks = map;
      renderQuestList();
    },
    // Pokazuje questa na jego stronie listy. Filtry zostają, chyba że właśnie go ukrywają.
    show(id) {
      let index = matchingQuests().findIndex(quest => quest.id === id);
      if (index < 0) {
        get('quest-filters').reset();
        index = matchingQuests().findIndex(quest => quest.id === id);
      }
      if (index < 0) return;
      currentPage = Math.floor(index / pageSize);
      renderQuestList();
      const details = [...get('quest-list').querySelectorAll('details.quest-details')].find(item => item.dataset.questId === id);
      details.open = true;
      details.closest('tr').scrollIntoView({ behavior: smoothScroll(), block: 'start' });
      details.querySelector('summary').focus({ preventScroll: true });
    },
    reset() {
      unlocks = null;
      get('quest-list').replaceChildren();
      currentPage = 0;
      get('quest-filters').reset();
    },
  };
}
