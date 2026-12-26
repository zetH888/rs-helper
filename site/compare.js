'use strict';

const compareInputs = [get('nick-1'), get('nick-2'), get('nick-3')];
const precise = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
let slots = [];
let comparisonRequest;
let prefillFocus = false;
let comparingNow = false;
// Długie tabele pokazują najpierw początek; tu zapisujemy te, które ktoś rozwinął.
const expandedTables = new Set();

function navigate() {
  const comparing = location.hash === '#compare';
  // „Wstecz” wywołuje tę funkcję z popstate i czasem też z hashchange; drugi raz nie ma już nic do zrobienia.
  if (comparing && comparingNow) return;
  comparingNow = comparing;
  document.body.classList.toggle('comparing', comparing);
  get('compare').hidden = !comparing;
  markBackLink();
  if (comparing) {
    if (prefillFocus) resetDuel();
    else if (slots.length) {
      // Powrót do ostatniego pojedynku: adres i tytuł znów mówią o nim, a nie o profilu.
      if (!linkedDuel()) setDuelUrl(slots.map(slot => slot.name), false);
      showNames();
    }
    (prefillFocus ? compareInputs[1] : get('compare-title')).focus();
    prefillFocus = false;
  } else {
    // Poza porównaniem adres znów wskazuje profil, a nie pojedynek.
    const page = new URL(location.href);
    if (page.searchParams.has('vs')) {
      page.searchParams.delete('vs');
      if (activeName) page.searchParams.set('nick', activeName);
      else if (shownKey === 'demo') page.searchParams.set('demo', '1');
      window.history.replaceState(null, '', page);
    }
    document.title = get('profile').hidden ? pageTitle : `${get('player').textContent} · RS Helper`;
    if (location.hash === '#lookup') openPlayerLookup();
    else if (!get('profile').hidden) historyView.render();
  }
}
// Wejście do pojedynku i wyjście z niego przesuwają widok. „Wstecz” wywołuje to dwa razy, więc drugie czeka na pierwsze.
let moving = false;
function moveToView() {
  const comparing = location.hash === '#compare';
  if (moving) return;
  if (comparing === comparingNow) {
    navigate();
    return;
  }
  moving = true;
  changeView(() => {
    moving = false;
    navigate();
  }, comparing ? 1 : -1);
}
window.addEventListener('hashchange', moveToView);
window.addEventListener('popstate', () => {
  const names = linkedDuel();
  if (location.hash === '#compare') {
    if (names && !sameDuel(names)) openDuel(names, false);
  } else if (!names) restoreFromUrl();
  // Po popstate przeglądarka sama przenosi fokus do kotwicy, więc widok zmieniamy chwilę później.
  setTimeout(moveToView);
});
function prefillDuel() {
  compareInputs.forEach((input, i) => { input.value = i ? '' : get('player').textContent; });
  markDuelists();
  prefillFocus = true;
}
get('profile-compare').addEventListener('click', () => {
  prefillDuel();
  location.hash = 'compare';
});
// „Porównaj” w nagłówku też zaczyna od oglądanej postaci, chyba że była w ostatnim pojedynku: wtedy wraca do niego.
document.querySelector('.compare-link').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (location.hash === '#compare' || get('profile').hidden) return;
  if (!slots.some(slot => nickKey(slot.name) === nickKey(get('player').textContent))) prefillDuel();
});

// Link do pojedynku: ?vs=Nick1,Nick2[,Nick3]#compare otwiera od razu gotowe porównanie.
const duelLink = names => shareUrl({ vs: names.join(',') }, 'compare');
const linkedNames = () => (new URLSearchParams(location.search).get('vs') ?? '').split(',')
  .map(name => name.trim()).filter(Boolean).slice(0, 3);
function linkedDuel() {
  const names = linkedNames();
  return names.length >= 2 && names.every(validNick) ? names : null;
}
const sameDuel = names => names.map(nickKey).join() === slots.map(slot => nickKey(slot.name)).join();
function openDuel(names, addToHistory) {
  compareInputs.forEach((input, i) => { input.value = names[i] ?? ''; });
  markDuelists();
  startDuel(addToHistory);
}
// Pierwszy pojedynek zastępuje pusty formularz, a każdy następny ma własny wpis, więc „Wstecz” wraca do poprzedniego.
function setDuelUrl(names, addToHistory) {
  const page = new URL(location.href);
  for (const key of ['nick', 'demo', 'vs']) page.searchParams.delete(key);
  const rest = page.searchParams.toString();
  window.history[addToHistory ? 'pushState' : 'replaceState'](null, '', duelLink(names).replace('#', rest ? '&' + rest + '#' : '#'));
}
// Pusty formularz bez wyników poprzedniego pojedynku.
function resetDuel() {
  comparisonRequest?.abort();
  slots = [];
  get('compare-results').hidden = true;
  setCompareStatus('');
  delete get('compare').dataset.compact;
}
function setCompareStatus(message) {
  get('compare-status').textContent = message;
  if (message) get('compare-status').dataset.state = 'error';
  else delete get('compare-status').dataset.state;
}
const openingDuel = linkedNames();
if (openingDuel.length) {
  if (location.hash !== '#compare') window.history.replaceState(null, '', '#compare');
}
navigate();

function playerChoices(id, values, selected) {
  const options = values.map(([name, index]) => {
    const label = element('label');
    const input = element('input');
    input.type = 'radio';
    input.name = id;
    input.value = String(index);
    input.checked = index === selected;
    label.append(input, element('span', name));
    return label;
  });
  const group = get(id);
  (group.querySelector('.choice-items') ?? group).replaceChildren(...options);
}

// Lina ma dwa końce, więc przy trzech graczach wybiera się parę. Tabele nadal pokazują wszystkich.
function updatePairs(selected) {
  const pairs = slots.flatMap((left, i) => slots.slice(i + 1).map((right, j) => [`${left.name} vs ${right.name}`, `${i}-${i + 1 + j}`]));
  playerChoices('pair', pairs, selected ?? pairs[0][1]);
  get('pair').hidden = slots.length < 3;
}

function makeTable(target, title, rows) {
  const { reference, rival } = viewState();
  const columnClass = index => index === reference ? 'reference-column' :
    index === rival ? 'rival-column' : 'extra-column';
  const table = element('table', undefined, 'compare-table');
  table.setAttribute('aria-label', title);
  const header = table.createTHead().insertRow();
  header.append(element('th', title));
  slots.forEach((slot, index) => {
    const th = element('th', slot.name, columnClass(index));
    th.scope = 'col';
    header.append(th);
  });
  header.firstElementChild.scope = 'col';
  const body = table.createTBody();
  for (const [label, columns] of rows) {
    const tr = body.insertRow();
    const th = element('th');
    th.scope = 'row';
    th.append(label);
    tr.append(th);
    columns.forEach((value, i) => {
      const td = tr.insertCell();
      td.className = columnClass(i);
      td.append(value);
    });
  }
  target.replaceChildren(table);
}

// Tabela z pierwszymi wierszami i przyciskiem, który odsłania resztę.
function makeLongTable(target, title, rows, limit) {
  const cut = rows.length > limit && !expandedTables.has(target.id);
  makeTable(target, title, cut ? rows.slice(0, limit) : rows);
  if (!cut) return;
  const more = element('button', `Pokaż wszystkie (${number.format(rows.length)})`, 'show-all');
  more.type = 'button';
  more.addEventListener('click', () => {
    expandedTables.add(target.id);
    makeTable(target, title, rows);
    // Fokus trafia na pierwszy odsłonięty wiersz, a strona nie przeskakuje.
    const next = target.querySelectorAll('tbody th')[limit];
    next.tabIndex = -1;
    next.focus({ preventScroll: true });
  });
  target.append(more);
}

function signed(value) {
  return (value > 0 ? '+' : value < 0 ? '−' : '') + precise.format(Math.abs(value));
}

function measurement(slot, metric, name, view) {
  if (slot.loading) return { message: 'Pobieranie…' };
  if (!slot.player) return { message: view.days ? 'Brak danych historycznych' : 'Brak danych' };
  if (metric === 'combat' || metric === 'rank') {
    const value = metric === 'combat' ? slot.player.current.combat : slot.player.current.hiscores?.overall?.rank;
    return finite(value) && value > 0 ? { value } : { message: metric === 'rank' ? 'Bez rangi' : 'Brak danych' };
  }
  const end = measure(slot.player.current, metric, name, view.virtual);
  if (!view.days) return finite(end) ? { value: end } : { message: 'Brak danych' };
  if (finite(end)) {
    for (const row of slot.baselines) {
      const start = measure(row, metric, name, view.virtual);
      if (finite(start)) {
        slot.usedDates.add(row.at);
        const value = metric === 'xp' ? xpGain(slot.player.current, row, name) : end - start;
        return { value: Math.round(value * 10) / 10, at: row.at };
      }
    }
  }
  return { message: 'Brak danych historycznych' };
}

// lower: mniejsza liczba wygrywa (ranga), więc pasek i znak różnicy odwracamy.
function metricCells(metric, name, unit, view, { bars = false, lower = false, prefix = '', compact = false } = {}) {
  const values = slots.map(slot => measurement(slot, metric, name, view));
  const baseline = values[view.reference].value;
  const numbers = values.map(({ value }) => value).filter(Number.isFinite);
  // Bars compare players within one row: the leader fills the bar, the rest scale to it.
  const best = lower ? Math.min(...numbers) : Math.max(0, ...numbers);
  return values.map(({ value, at, message }, i) => {
    const line = element('span', undefined, 'metric');
    if (message) {
      const placeholder = element('span', unit ? `${unit} —` : '—');
      placeholder.setAttribute('aria-hidden', 'true');
      line.title = message;
      line.append(placeholder, element('span', unit ? `${unit} · ${message}` : message, 'visually-hidden'));
      return line;
    }
    // Łączne XP idzie w miliardy, więc na wąskim ekranie pokazujemy skrót (5,7b), a pełną liczbę w dymku.
    const short = compact ? (value < 0 ? '−' : view.days && value > 0 ? '+' : '') + formatXP(Math.abs(value)) : null;
    const amount = prefix + (short ?? (view.days ? signed(value) : precise.format(value)));
    if (short) line.title = precise.format(value);
    line.append(document.createTextNode(unit ? `${amount} ${unit}` : amount));
    const delta = Math.round((value - baseline) * 10) / 10 * (lower ? -1 : 1);
    if (i !== view.reference && Number.isFinite(delta)) {
      const detail = delta === 0 ? '0 · remis' : signed(delta);
      const difference = element('small', compact && delta ? (delta > 0 ? '+' : '−') + formatXP(Math.abs(delta)) : detail, 'delta');
      difference.classList.add(delta > 0 ? 'positive' : delta < 0 ? 'negative' : 'tie');
      line.append(difference);
    }
    if (at) line.title = date.format(Date.parse(at)) + ' → ' + date.format(Date.parse(slots[i].player.current.at));
    if (bars && numbers.length && (lower ? best > 0 : best > 0)) {
      const share = lower ? best / value : Math.max(0, value) / best;
      const bar = meter(share, 'meter compare-meter');
      // Te same kolory co w wyniku i na linie: złoty gracz z lewej, niebieski rywal.
      bar.dataset.owner = i === view.reference ? 'left' : i === view.rival ? 'right' : 'extra';
      line.append(bar);
    }
    return line;
  });
}

const viewState = () => ({ days: Number(choice('period')), virtual: choice('level-mode') === 'virtual',
  reference: pairOf()[0], rival: pairOf()[1], byCap: choice('rope-measure') === 'cap' && !Number(choice('period')) });
const pairOf = () => (choice('pair') ?? '0-1').split('-').map(Number);
const xpOf = (slot, name, view) => slot ? measurement({ ...slot, usedDates: new Set() }, 'xp', name, view).value : NaN;

// Długość liny: XP albo procent drogi do prawdziwego limitu, który wyrównuje bardzo różne konta.
function ropeValue(slot, name, view) {
  const xp = slot?.player ? xpOf(slot, name, view) : NaN;
  return view.byCap && Number.isFinite(xp) ? Math.min(100, xp / levelXP(name, skillCap(name)) * 100) : xp;
}

// Różnica między graczami z wybranej pary; NaN, gdy komuś brakuje danych.
function skillGap(name, view) {
  const [left, right] = [view.reference, view.rival].map(index => ropeValue(slots[index], name, view));
  return Math.abs(left - right);
}

const percent = value => `${value >= 100 ? 100 : Math.floor(value * 10) / 10}%`.replace('.', ',');
function skillRope(name, view) {
  const pair = [view.reference, view.rival];
  const names = pair.map(index => slots[index].name);
  const [left, right] = pair.map(index => ropeValue(slots[index], name, view));
  return ropeRow({
    key: `duel:${name}`, name, left, right, owners: names, format: view.byCap ? percent : value => (view.days && value > 0 ? '+' : '') + formatXP(value),
    detail: () => {
      const levels = metricCells('level', name, 'poz.', view);
      const xp = metricCells('xp', name, 'XP', view);
      return pair.map(index => {
        const cell = element('div', undefined, 'rope-player');
        cell.append(element('b', slots[index].name), levels[index], xp[index]);
        const rank = !view.days && slots[index].player?.current.ranks?.[name];
        if (rank) cell.append(element('small', `ranga #${number.format(rank)}`, 'compare-rank'));
        return cell;
      });
    },
  });
}

function renderRope(target, names, view) {
  const list = element('ul', undefined, 'rope');
  list.append(...names.map(name => skillRope(name, view)));
  target.replaceChildren(ropeHead(slots[view.reference].name, slots[view.rival].name), list);
}

function renderMetrics() {
  const view = viewState();
  get('period-note').hidden = !view.days;
  for (const slot of slots) {
    slot.baselines = view.days && slot.player ? periodReadings(slot.player, view.days) : [];
    slot.usedDates = new Set();
  }
  get('rope-measure').hidden = view.days > 0;
  const summary = [];
  if (!view.days) summary.push(['Combat level', metricCells('combat', null, '', view, { bars: true })]);
  summary.push(['Total level', metricCells('level', null, '', view, { bars: true })],
    ['Total XP', metricCells('xp', null, '', view, { bars: true, compact: true })],
    ['Questy i miniquesty', metricCells('quest', null, '', view, { bars: true })]);
  if (!view.days && slots.some(slot => slot.player?.current.hiscores?.overall)) {
    summary.push(['Ranga ogólna', metricCells('rank', null, '', view, { lower: true, prefix: '#' })]);
  }
  makeTable(get('compare-summary'), view.days ? 'Przyrost' : 'Stan obecny', summary);

  // Najpierw skille, w których dzieli Was najwięcej XP; remisy chowamy pod jedną linijką.
  const order = choice('skill-order') ?? 'gap';
  const loaded = slots[view.reference].player && slots[view.rival].player;
  const gaps = new Map(skillNames.map(name => [name, skillGap(name, view)]));
  let shown = order === 'game' ? gameSkillOrder.filter(name => skillNames.includes(name)) : [...skillNames];
  let ties = [];
  // Gdy tylko jeden gracz ma historię z tego okresu, różnic nie ma: pokazujemy jego skille od największego przyrostu.
  const oneSided = loaded && view.days > 0 && ![...gaps.values()].some(Number.isFinite);
  const ownGain = name => Math.max(...[view.reference, view.rival].map(index => ropeValue(slots[index], name, view) || 0));
  if (order === 'gap' && oneSided) {
    ties = shown.filter(name => ownGain(name) === 0);
    shown = shown.filter(name => ownGain(name) !== 0).sort((a, b) => ownGain(b) - ownGain(a) || alphabet.compare(a, b));
  } else if (order === 'gap' && loaded) {
    ties = shown.filter(name => gaps.get(name) === 0);
    shown = shown.filter(name => gaps.get(name) !== 0).sort((a, b) => {
      const [left, right] = [gaps.get(a), gaps.get(b)];
      if (!Number.isFinite(left) || !Number.isFinite(right)) return Number.isFinite(right) - Number.isFinite(left);
      return right - left || alphabet.compare(a, b);
    });
  }
  renderRope(get('compare-skills'), shown, view);
  const tieBox = get('compare-ties');
  tieBox.hidden = !ties.length;
  // Sam remis: bez rozwinięcia sekcja byłaby pusta.
  if (ties.length && !shown.length) tieBox.open = true;
  get('compare-tie-table').replaceChildren();
  if (ties.length) {
    const what = view.days ? 'ten sam przyrost XP' : view.byCap ? 'ta sama część drogi' : 'tyle samo XP';
    const count = plural(ties.length, ['skill', 'skille', 'skilli']);
    tieBox.querySelector('summary').textContent = `${oneSided ? `Bez przyrostu: ${count}` : `Remisy: ${count} (${what})`} · ${ties.join(', ')}`;
    renderRope(get('compare-tie-table'), ties, view);
  }
  renderVerdict(view);
  renderComparedMinigames(view);
  for (const slot of slots) {
    if (!slot.player) continue;
    const end = date.format(Date.parse(slot.player.current.at));
    const starts = [...slot.usedDates].map(at => date.format(Date.parse(at)));
    slot.dates.textContent = starts.length ? `Od ${[...new Set(starts)].join(' / ')} do ${end}` : `Odczyt: ${end}`;
    if (view.days && !starts.length) slot.dates.append(' · Brak danych historycznych');
  }
  if (slots.every(slot => !slot.loading)) revealData(get('compare-results'));
}

// Wynik pojedynku gracza odniesienia z każdym innym: liczba skilli z przewagą XP po obu stronach.
function duelScore(left, right, view) {
  let leftWins = 0, rightWins = 0, tied = 0;
  let leftBest = null, rightBest = null;
  for (const name of skillNames) {
    const mine = xpOf(left, name, view);
    const theirs = xpOf(right, name, view);
    if (!Number.isFinite(mine) || !Number.isFinite(theirs)) continue;
    const gap = mine - theirs;
    if (gap > 0) leftWins++; else if (gap < 0) rightWins++; else tied++;
    if (gap > 0 && (!leftBest || gap > leftBest.gap)) leftBest = { name, gap };
    if (gap < 0 && (!rightBest || -gap > rightBest.gap)) rightBest = { name, gap: -gap };
  }
  const total = xpOf(left, null, view) - xpOf(right, null, view);
  const [doneLeft, doneRight] = [left, right].map(slot => measure(slot.player.current, 'quest'));
  const quests = !view.days && finite(doneLeft) && finite(doneRight) ? doneLeft - doneRight : NaN;
  return { left, right, leftWins, rightWins, tied, leftBest, rightBest, total, quests, days: view.days };
}

function duelSide(slot, wins, winner, side) {
  const box = element('div', undefined, 'duel-side');
  box.dataset.side = side;
  if (winner) box.dataset.winner = '';
  const name = element('strong', slot.name, 'duel-name');
  const facts = [];
  const current = slot.player.current;
  if (finite(current.combat)) facts.push(`combat ${number.format(current.combat)}`);
  const level = completeTotal(current.levels);
  if (finite(level)) facts.push(`total ${number.format(level)}`);
  box.append(element('span', winner ? 'Prowadzi' : '\u00a0', 'duel-crown'), name, element('small', facts.join(' · '), 'duel-facts'));
  return box;
}

// Bez jednego z graczy nie ma wyniku. Karta mówi, kogo brakuje, i prowadzi prosto do poprawienia nicku.
function failedDuel(missing) {
  const card = element('article', undefined, 'verdict duel duel-empty');
  const fix = element('button', missing.length > 1 ? 'Zmień graczy' : 'Zmień nick');
  fix.type = 'button';
  fix.addEventListener('click', () => editDuel(slots.indexOf(missing[0])));
  card.append(element('strong', 'Nie ma jeszcze wyniku'),
    element('p', `Nie udało się wczytać: ${missing.map(({ name }) => name).join(', ')}. Powód jest niżej, pod nickiem.`), fix);
  return card;
}

function renderVerdict(view) {
  const reference = slots[view.reference];
  const cards = [];
  slots.forEach((slot, index) => {
    if (index !== view.rival) return;
    if (slot.loading || reference?.loading) {
      // Miejsce na wynik jest zajęte od początku, więc reszta strony nie zjeżdża, gdy przyjdą dane.
      const placeholder = element('div', undefined, 'skeleton duel-loading');
      placeholder.setAttribute('aria-hidden', 'true');
      cards.push(placeholder);
      return;
    }
    if (!slot.player || !reference?.player) {
      cards.push(failedDuel([reference, slot].filter(side => !side.player)));
      return;
    }
    const score = duelScore(reference, slot, view);
    const card = element('article', undefined, 'verdict duel');
    if (!(score.leftWins + score.rightWins + score.tied)) {
      // Bez wspólnych danych nie ma wyniku; „0 : 0” wyglądałoby jak remis.
      const missing = [reference, slot].filter(side => !skillNames.some(name => Number.isFinite(xpOf(side, name, view))));
      card.classList.add('duel-empty');
      card.append(element('strong', `${reference.name} vs ${slot.name}`), element('p', view.days
        ? `Nie ma jeszcze wyniku z ${view.days} dni. Brakuje historii: ${(missing.length ? missing : [reference, slot]).map(({ name }) => name).join(', ')}.`
        : 'Brak danych XP, więc nie da się policzyć wyniku.'));
      cards.push(card);
      return;
    }
    card.setAttribute('aria-label', `${reference.name} ${score.leftWins} : ${score.rightWins} ${slot.name}`);
    const board = element('div', undefined, 'duel-board');
    const result = element('div', undefined, 'duel-score');
    result.append(element('b', number.format(score.leftWins)), element('span', ':'), element('b', number.format(score.rightWins)));
    result.title = `Liczba skilli ${view.days ? 'z większym przyrostem XP' : 'z przewagą XP'}`;
    board.append(duelSide(reference, score.leftWins, score.leftWins > score.rightWins, 'left'), result,
      duelSide(slot, score.rightWins, score.rightWins > score.leftWins, 'right'));
    const caption = element('p', `${view.days ? `Przyrost XP z ${view.days} dni` : 'Przewaga XP'} w skillach` +
      (score.tied ? ` · ${plural(score.tied, ['remis', 'remisy', 'remisów'])}` : ''), 'duel-caption');
    const split = element('div', undefined, 'verdict-split');
    split.setAttribute('aria-hidden', 'true');
    for (const [count, state] of [[score.leftWins, 'left'], [score.tied, 'tied'], [score.rightWins, 'right']]) {
      const part = element('span');
      part.dataset.state = state;
      part.style.flexGrow = count;
      split.append(part);
    }
    const facts = [];
    const lead = (value, format) => value > 0 ? `${reference.name} +${format(value)}` : value < 0 ? `${slot.name} +${format(-value)}` : 'remis';
    if (Number.isFinite(score.total)) facts.push([view.days ? 'Przyrost Total XP' : 'Total XP', lead(score.total, v => formatXP(v) + ' XP')]);
    if (score.leftBest) facts.push([`Atut: ${reference.name}`, `${score.leftBest.name} +${formatXP(score.leftBest.gap)} XP`]);
    if (score.rightBest) facts.push([`Atut: ${slot.name}`, `${score.rightBest.name} +${formatXP(score.rightBest.gap)} XP`]);
    if (Number.isFinite(score.quests)) facts.push(['Questy i miniquesty', lead(score.quests, v => number.format(v))]);
    const list = element('dl', undefined, 'verdict-facts');
    for (const [label, value] of facts) list.append(element('dt', label), element('dd', value));
    const share = element('button', undefined, 'share-button duel-share');
    share.type = 'button';
    share.append(gameIcon('share', 18), element('span', 'Udostępnij wynik'));
    share.addEventListener('click', () => openShare(duelShare(score, view)));
    card.append(board, caption, split, list, share);
    cards.push(card);
  });
  get('compare-verdict').replaceChildren(...cards);
}

// Na telefonie tabele mieszczą tylko wybraną parę, więc trzeci gracz nie może decydować, które wiersze widać.
const narrowTables = matchMedia('(max-width: 700px)');
const visibleSlots = () => narrowTables.matches ? pairOf().map(index => slots[index]) : slots;
narrowTables.addEventListener('change', () => {
  if (!slots.length) return;
  renderMetrics();
  renderComparisonQuests();
});

// Minigry: tylko pozycje, w których ktoś ma wynik; lider w wierszu jest złoty.
function renderComparedMinigames(view) {
  const panel = get('compare-minigames-panel');
  const ids = new Map();
  for (const slot of visibleSlots()) {
    for (const item of playedActivities(slot.player?.current.hiscores)) {
      if (!ids.has(item.id)) ids.set(item.id, item);
    }
  }
  panel.hidden = view.days > 0 || !ids.size;
  if (panel.hidden) return;
  const rows = [...ids.values()].map(sample => {
    const scores = slots.map(slot => slot.player?.current.hiscores?.activities.find(item => item.id === sample.id));
    const best = Math.max(...scores.map(item => item?.score ?? 0));
    return [element('span', activityName(sample)), scores.map((item, i) => {
      const cell = element('span', undefined, 'metric');
      if (!slots[i].player?.current.hiscores) {
        cell.append(element('span', '—'));
        cell.title = 'Brak danych z HiScores';
        return cell;
      }
      cell.append(element('span', number.format(item?.score ?? 0), item && item.score === best && best > 0 ? 'minigame-leader' : ''));
      if (item?.rank) cell.append(element('small', `ranga #${number.format(item.rank)}`, 'compare-rank'));
      return cell;
    })];
  });
  makeLongTable(get('compare-minigames'), 'Minigra', rows, 8);
}

// Obrazek pojedynku: wynik na środku, nicki po bokach, atuty każdej ze stron.
function duelShare(score, view) {
  const { left, right } = score;
  // Para z obrazka idzie w linku na początku, bo od niej zaczyna się otwarty pojedynek.
  const names = [left, right, ...slots.filter(slot => slot !== left && slot !== right)].map(slot => slot.name);
  const link = duelLink(names);
  return {
    title: `Pojedynek ${left.name} ${score.leftWins} : ${score.rightWins} ${right.name}`,
    text: `${left.name} ${score.leftWins} : ${score.rightWins} ${right.name} w RS Helper.`,
    link,
    filename: `rs-helper-pojedynek-${[left.name, right.name].map(name => nickKey(name).replace(/ /g, '_')).join('-')}.png`,
    async paint(ctx, p) {
      const { sprite } = await shareAssets(p);
      const { width } = shareSize;
      draw.frame(ctx, p);
      draw.text(ctx, view.days ? `POJEDYNEK · PRZYROST XP Z ${view.days} DNI` : 'POJEDYNEK · RUNESCAPE 3', width / 2, 70,
        { font: `600 18px ${p.body}`, color: p.muted, align: 'center', shadow: false });
      const sides = [[left, score.leftWins, 300, score.leftBest], [right, score.rightWins, width - 300, score.rightBest]];
      const leader = score.leftWins === score.rightWins ? null : score.leftWins > score.rightWins ? left : right;
      for (const [slot, , x] of sides) {
        const current = slot.player.current;
        ctx.font = `800 52px ${p.heading}`;
        // Najdłuższe nicki dostają mniejsze litery, żeby nie wchodziły na wynik.
        const size = Math.min(52, Math.floor(52 * 315 / Math.max(315, ctx.measureText(slot.name).width)));
        if (slot === leader) draw.text(ctx, 'PROWADZI', x, 118, { font: `700 18px ${p.body}`, color: p.positive, align: 'center' });
        draw.text(ctx, slot.name, x, 170, { font: `800 ${size}px ${p.heading}`, color: slot === left ? p.gold : p.rival, align: 'center' });
        const facts = [];
        if (finite(current.combat)) facts.push(`Combat level ${number.format(current.combat)}`);
        const level = completeTotal(current.levels);
        if (finite(level)) facts.push(`Total ${number.format(level)}`);
        draw.text(ctx, facts.join(' · '), x, 206, { font: `400 20px ${p.body}`, color: p.ink, align: 'center', max: 400, shadow: false });
        if (finite(current.total)) draw.text(ctx, `${formatXP(current.total)} XP`, x, 236, { font: `400 18px ${p.body}`, color: p.muted, align: 'center', shadow: false });
      }
      draw.text(ctx, `${score.leftWins} : ${score.rightWins}`, width / 2, 196, { font: `800 92px ${p.heading}`, color: p.title, align: 'center' });
      draw.text(ctx, score.tied ? plural(score.tied, ['remis', 'remisy', 'remisów']) : 'bez remisów', width / 2, 236,
        { font: `400 18px ${p.body}`, color: p.muted, align: 'center', shadow: false });
      // Pasek: przewagi lewej strony, remisy, przewagi prawej.
      const total = Math.max(1, score.leftWins + score.tied + score.rightWins);
      let x = 80;
      const barWidth = width - 160;
      for (const [count, color] of [[score.leftWins, p.gold], [score.tied, p.tied], [score.rightWins, p.rival]]) {
        const w = barWidth * count / total;
        ctx.globalAlpha = color === p.tied ? .35 : 1;
        ctx.fillStyle = color;
        ctx.fillRect(x, 268, w, 14);
        ctx.globalAlpha = 1;
        x += w;
      }
      ctx.strokeStyle = '#000';
      ctx.strokeRect(80.5, 268.5, barWidth - 1, 13);
      const summary = [];
      const lead = (value, format) => value > 0 ? `${left.name} +${format(value)}` : value < 0 ? `${right.name} +${format(-value)}` : 'remis';
      if (Number.isFinite(score.total)) summary.push(`${view.days ? 'Przyrost XP' : 'Total XP'}: ${lead(score.total, v => formatXP(v))}`);
      if (Number.isFinite(score.quests)) summary.push(`Questy: ${lead(score.quests, v => number.format(v))}`);
      draw.text(ctx, summary.join('   ·   '), width / 2, 316, { font: `600 19px ${p.body}`, color: p.ink, align: 'center', shadow: false, max: 1000 });
      // Trzy największe atuty każdej strony.
      const top = (a, b) => skillNames.map(name => ({ name, gap: xpOf(a, name, view) - xpOf(b, name, view) }))
        .filter(({ gap }) => Number.isFinite(gap) && gap > 0).sort((m, n) => n.gap - m.gap).slice(0, 3);
      [[top(left, right), 80, left.name], [top(right, left), width / 2 + 20, right.name]].forEach(([list, x0, owner]) => {
        draw.text(ctx, `Atuty: ${owner}`, x0, 356, { font: `700 18px ${p.body}`, color: p.muted, shadow: false, max: 480 });
        if (!list.length) draw.text(ctx, 'brak przewag', x0, 394, { font: `400 20px ${p.body}`, color: p.muted, shadow: false });
        list.forEach(({ name, gap }, i) => {
          const y = 370 + i * 56;
          draw.tile(ctx, p, x0, y, width / 2 - 100, 50);
          draw.icon(ctx, sprite, name, x0 + 10, y + 9, 32);
          draw.text(ctx, name, x0 + 52, y + 33, { font: `700 21px ${p.body}`, color: p.ink, max: 230 });
          draw.text(ctx, `+${formatXP(gap)} XP`, x0 + width / 2 - 116, y + 33, { font: `800 22px ${p.heading}`, color: p.positive, align: 'right' });
        });
      });
      draw.footer(ctx, p, link, names.length > 2 ? `Pojedynek ${names.length} graczy` : '');
    },
  };
}

function renderComparisonQuests() {
  const mode = choice('quest-view');
  const query = searchKey(get('compare-quest-search').value);
  const titles = new Map();
  for (const slot of slots) {
    for (const [id, quest] of slot.player?.quests ?? []) {
      if (!titles.has(id)) titles.set(id, quest.title);
    }
  }
  const rows = [];
  for (const [id, title] of [...titles].sort((a, b) => alphabet.compare(a[1], b[1]))) {
    if (!searchKey(title).includes(query)) continue;
    const statusOf = slot => slot.player?.quests.get(id)?.status;
    const states = visibleSlots().map(statusOf);
    const unfinished = status => status === 'NOT_STARTED' || status === 'STARTED';
    if (mode === 'diff' && !(states.includes('COMPLETED') && states.some(unfinished))) continue;
    if (mode === 'todo' && !states.every(unfinished)) continue;
    rows.push([title, slots.map(statusOf).map((status, i) => {
      const node = element('span', slots[i].loading ? 'Pobieranie…' : labels[status] ?? 'Brak danych', 'status');
      node.dataset.status = status ?? '';
      return node;
    })]);
  }
  const target = get('compare-quests');
  get('compare-quest-count').textContent = `Liczba wyników: ${number.format(rows.length)}`;
  if (rows.length) makeLongTable(target, 'Quest', rows, 15);
  else target.replaceChildren(element('p', slots.some(slot => slot.loading)
    ? 'Oczekiwanie na statusy questów…' : 'Brak potwierdzonych pozycji w tym widoku.'));
}

// Nick zapisany tak jak w grze (xDeadMou5), a nie tak, jak ktoś go wpisał.
function useGameName(slot, name) {
  if (slot.name === name || nickKey(slot.name) !== nickKey(name)) return;
  slot.name = name;
  slot.title.textContent = name;
  showNames();
  updatePairs(choice('pair'));
}

function showNames() {
  const text = slots.map(slot => slot.name).join(' vs ');
  get('compare-picked-names').textContent = text;
  if (location.hash === '#compare') document.title = `${text} · RS Helper`;
}

async function loadSlot(slot, controller, refresh = false) {
  const slow = setTimeout(() => {
    if (!controller.signal.aborted) slot.status.textContent = 'Nadal czekam na odpowiedź serwera…';
  }, 4000);
  try {
    let snapshot = refresh ? null : recentSnapshot(slot.name);
    if (!snapshot) {
      snapshot = await fetchSnapshot(slot.name, signalWithTimeout(controller.signal, 45000));
      if (controller.signal.aborted) return;
      rememberSnapshot(slot.name, snapshot);
    }
    slot.player = preparePlayer(snapshot);
    recordRecent(snapshot.playerData.name);
    useGameName(slot, snapshot.playerData.name);
    slot.status.textContent = profileStatus(snapshot);
    // Udane wczytanie widać po dacie odczytu; samo zdanie zostaje dla czytników ekranu.
    slot.status.classList.toggle('visually-hidden', slot.status.textContent.startsWith('Wczytano'));
  } catch (error) {
    if (!controller.signal.aborted) {
      const { message, hint, retry } = requestError(error);
      slot.status.textContent = hint ? `${message} ${hint}` : message;
      slot.card.dataset.state = 'error';
      if (retry) {
        const again = element('button', 'Spróbuj ponownie');
        again.type = 'button';
        again.addEventListener('click', () => retrySlot(slot, controller, again));
        slot.card.append(again);
      }
    }
  } finally {
    clearTimeout(slow);
    if (!controller.signal.aborted) {
      slot.loading = false;
      slot.skeleton.hidden = true;
      renderMetrics();
      renderComparisonQuests();
    }
  }
}

function retrySlot(slot, controller, button) {
  button.remove();
  delete slot.card.dataset.state;
  slot.loading = true;
  slot.skeleton.hidden = false;
  slot.status.textContent = `Pobieram profil ${slot.name}…`;
  renderMetrics();
  renderComparisonQuests();
  loadSlot(slot, controller);
}

function newSlot(name) {
  const card = element('div', undefined, 'player-state');
  const status = element('p');
  status.setAttribute('role', 'status');
  const skeleton = element('div', undefined, 'skeleton');
  skeleton.setAttribute('aria-hidden', 'true');
  const dates = element('p');
  const title = element('strong', name);
  card.append(title, status, dates, skeleton);
  get('player-states').append(card);
  status.textContent = `Pobieram profil ${name}…`;
  return { name, card, title, status, dates, skeleton, loading: true };
}

function startDuel(addToHistory) {
  const names = compareInputs.map(typedNick);
  if (!names[2]) names.pop();
  const invalid = names.findIndex((name, i) => !validNick(name) || names.slice(0, i).some(n => nickKey(n) === nickKey(name)));
  if (invalid >= 0) {
    editDuel(invalid);
    setCompareStatus(validNick(names[invalid]) ? 'Podaj różne nicki graczy.' : `Gracz ${invalid + 1}: ${nickProblem(names[invalid])}`);
    return;
  }
  // Ten sam pojedynek wysłany jeszcze raz to prośba o nowe dane; przy innym wystarczą świeże odczyty z tej wizyty.
  const refresh = sameDuel(names);
  const push = addToHistory && Boolean(linkedDuel()) && !refresh;
  comparisonRequest?.abort();
  comparisonRequest = new AbortController();
  setCompareStatus('');
  get('compare-results').hidden = false;
  get('player-states').replaceChildren();
  slots = names.map(newSlot);
  expandedTables.clear();
  updatePairs();
  openRopes.clear();
  renderMetrics();
  renderComparisonQuests();
  for (const slot of slots) loadSlot(slot, comparisonRequest, refresh);
  // Po starcie pojedynku formularz zwija się do jednej linijki, żeby wynik był od razu na ekranie.
  get('compare').dataset.compact = '';
  // Adres z nickami da się skopiować z paska albo odświeżyć bez wpisywania ich od nowa.
  setDuelUrl(names, push);
  showNames();
}
function editDuel(index = 0) {
  delete get('compare').dataset.compact;
  const focus = () => compareInputs[index].focus();
  focus();
  // Przy wczytywaniu strony przeglądarka przechodzi jeszcze do #compare i zabiera fokus z pola.
  if (document.readyState !== 'complete') window.addEventListener('load', () => setTimeout(focus), { once: true });
}
get('compare-form').addEventListener('submit', event => {
  event.preventDefault();
  startDuel(true);
});
for (const id of ['period', 'level-mode', 'skill-order', 'rope-measure', 'pair']) get(id).addEventListener('change', renderMetrics);
get('quest-view').addEventListener('change', () => {
  expandedTables.delete('compare-quests');
  renderComparisonQuests();
});
get('compare-edit').addEventListener('click', () => editDuel());
get('pair').addEventListener('change', renderComparisonQuests);
get('compare-quest-search').addEventListener('input', renderComparisonQuests);

if (openingDuel.length > 1) openDuel(openingDuel, false);
else if (openingDuel.length) {
  // Link z jednym nickiem: zostaje wpisać przeciwnika.
  compareInputs[0].value = openingDuel[0];
  markDuelists();
  editDuel(1);
}
// Od teraz widokami steruje skrypt, a nie wstępny stan z <head>.
if (document.documentElement.dataset.boot) document.documentElement.dataset.boot = 'done';
