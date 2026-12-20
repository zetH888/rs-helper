'use strict';

function createQuestView() {
  const pageSize = 12;
  let currentPage = 0;
  let quests = [];
  let currentPlayer;

  function readyToStart(quest) {
    return quest.status === 'NOT_STARTED' && quest.eligible;
  }

  function renderQuestStats() {
    const completed = quests.filter(quest => quest.status === 'COMPLETED').length;
    const started = quests.filter(quest => quest.status === 'STARTED').length;
    const ready = quests.filter(readyToStart).length;
    get('completed').textContent = number.format(completed);
    get('quest-count').textContent = `${number.format(quests.length)} pozycji z API`;
    get('completed-max').textContent = quests.length ? ` / ${number.format(quests.length)}` : '';
    setMeter('completed-meter', completed, quests.length);
    const bar = element('div', undefined, 'quest-progress');
    bar.setAttribute('aria-hidden', 'true');
    for (const [count, state] of [[completed, 'COMPLETED'], [started, 'STARTED'], [quests.length - completed - started, 'NOT_STARTED']]) {
      const part = element('span');
      part.dataset.status = state;
      part.style.flexGrow = count;
      bar.append(part);
    }
    const legend = [
      [completed, 'ukończone', 'COMPLETED'], [started, 'rozpoczęte', 'STARTED'], [ready, 'gotowe do rozpoczęcia', 'READY'],
    ].map(([count, label, state]) => {
      const item = element('span');
      item.dataset.status = state;
      item.append(element('b', number.format(count)), document.createTextNode(` ${label}`));
      return item;
    });
    get('quest-strip').replaceChildren(...(quests.length ? [bar] : []), ...legend);
  }

  function questRequirementBadge(eligible) {
    const state = eligible === true ? 'met' : eligible === false ? 'unmet' : 'unknown';
    const [icon, label] = {
      met: ['✓', 'Spełnione'],
      unmet: ['!', 'Niespełnione'],
      unknown: ['?', 'Brak danych'],
    }[state];
    const badge = element('span', undefined, 'quest-requirement');
    badge.dataset.requirement = state;
    const marker = element('span', icon, 'quest-requirement-icon');
    marker.setAttribute('aria-hidden', 'true');
    badge.append(marker, document.createTextNode(label));
    return badge;
  }

  function renderQuestList() {
    const open = new Set([...get('quest-list').querySelectorAll('details.quest-details[open]')]
      .map(details => details.dataset.questId));
    const query = searchKey(get('quest-search').value);
    const status = choice('quest-status');
    const onlyReady = get('quest-eligible').checked;
    const matches = quests.filter(quest =>
      searchKey(quest.title).includes(query) &&
      (status === 'all' || quest.status === status) &&
      (!onlyReady || readyToStart(quest))
    );
    const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
    currentPage = Math.min(currentPage, lastPage);
    const start = pageSize * currentPage;
    const rows = matches.slice(start, start + pageSize).map(quest => {
      const row = element('tr');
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
        ['Dostęp', quest.members == null ? 'Brak danych' : quest.members ? 'Subskrypcja' : 'Darmowy'],
      ];
      details.append(element('summary', 'Szczegóły'));
      const facts = element('dl');
      const requirementDetail = element('dd');
      requirementDetail.append(questRequirementBadge(quest.eligible));
      facts.append(element('dt', 'Wymagania'), requirementDetail);
      if (quest.status !== 'COMPLETED') {
        const { panel, load } = questBlockerPanel(quest, quest.id, currentPlayer);
        requirementDetail.append(panel);
        if (details.open) load();
        else {
          function loadWhenOpened() {
            if (!details.open) return;
            details.removeEventListener('toggle', loadWhenOpened);
            load();
          }
          details.addEventListener('toggle', loadWhenOpened);
        }
      }
      for (const [label, value] of fields) facts.append(element('dt', label), element('dd', value));
      details.append(facts);
      nameCell.append(details);
      const requirementCell = element('td');
      requirementCell.append(questRequirementBadge(quest.eligible));
      row.append(nameCell, statusCell, requirementCell, ...fields.map(([, value]) => element('td', value)));
      return row;
    });
    if (rows.length === 0) {
      const row = element('tr');
      const cell = element('td', 'Brak questów pasujących do filtrów.');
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
  for (const [id, event] of [['quest-search', 'input'], ['quest-status', 'change'], ['quest-eligible', 'change']]) {
    get(id).addEventListener(event, () => {
      if (id === 'quest-status' && !['all', 'NOT_STARTED'].includes(choice(id))) {
        get('quest-eligible').checked = false;
      } else if (id === 'quest-eligible' && get(id).checked) {
        setChoice('quest-status', 'NOT_STARTED');
      }
      currentPage = 0;
      renderQuestList();
    });
  }
  for (const [id, direction] of [['previous', -1], ['next', 1]]) {
    get(id).addEventListener('click', () => {
      currentPage += direction;
      renderQuestList();
      const button = get(id);
      if (button.disabled) get(direction < 0 ? 'next' : 'previous').focus();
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
    reset() {
      get('quest-list').replaceChildren();
      currentPage = 0;
      get('quest-filters').reset();
    },
  };
}
