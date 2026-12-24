'use strict';

// Animacje przejść i danych. Każdą część można wyłączyć osobno; strona działa wtedy tak samo, tylko bez ruchu.
const motionParts = {
  views: true, // przesuwanie widoków, koło przy zmianie stylu, kafelek rosnący w okno
  data: true, // liczby i paski rosną od zera, wykres się rysuje, listy się pojawiają
};
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
const canMove = part => motionParts[part] && !calmMotion.matches && !document.hidden;
const inOldSchool = () => document.documentElement.dataset.style === 'classic';
// Styl Old School rusza się skokami, jak gra w 2007 roku; RS3 płynnie.
const pace = (smooth, steps = 6) => inOldSchool() ? `steps(${steps}, end)` : smooth;
const play = (node, frames, options) => node.animate(frames, { fill: 'backwards', duration: 300, easing: 'ease-out', ...options });
const isOnScreen = node => {
  const box = node.getBoundingClientRect();
  return box.width > 0 && box.bottom > 0 && box.top < innerHeight;
};

/* ---------- Przejścia między widokami ---------- */

// Bez View Transitions (starsze przeglądarki) zmiana dzieje się od razu, jak dawniej.
function transition(mark, update) {
  const root = document.documentElement;
  root.classList.add(mark);
  const change = document.startViewTransition(update);
  // Nowe przejście przerywa poprzednie; to nie jest błąd.
  change.ready.catch(() => {});
  change.finished.catch(() => {}).finally(() => root.classList.remove(mark));
  return change;
}
const canTransition = () => canMove('views') && typeof document.startViewTransition === 'function';

// Zwraca obietnicę, która czeka na samą zmianę treści, a nie na koniec ruchu.
function changeView(update, side = 1) {
  if (!canTransition()) return update();
  document.documentElement.style.setProperty('--vt-side', side);
  return transition('vt-view', update).updateCallbackDone;
}

function changeSkin(button, update) {
  if (!canTransition()) {
    update();
    return;
  }
  const box = button.getBoundingClientRect();
  const root = document.documentElement.style;
  root.setProperty('--vt-x', `${box.left + box.width / 2}px`);
  root.setProperty('--vt-y', `${box.top + box.height / 2}px`);
  transition('vt-skin', update);
}

// Safari nie daje fokusu klikniętym przyciskom, więc kafelek pamiętamy z samego kliknięcia.
let lastClick = null;
document.addEventListener('click', event => { lastClick = { target: event.target, at: event.timeStamp }; }, true);
function growSheet(sheet, open) {
  const source = lastClick && performance.now() - lastClick.at < 1000 ? lastClick.target : document.activeElement;
  const tile = source?.closest?.('.skill-card, .near-levels li, .cape-row li, button');
  sheet.tile = tile;
  delete sheet.dialog.dataset.grown;
  if (!tile || !canTransition() || !isOnScreen(tile)) {
    open();
    return;
  }
  sheet.dialog.dataset.grown = '';
  morph(tile, sheet.dialog, open);
}
function shrinkSheet({ dialog, tile }, close) {
  if (!dialog.open || !tile?.isConnected || !canTransition() || !isOnScreen(tile)) close();
  else morph(dialog, tile, close);
}
function morph(from, to, update) {
  from.style.viewTransitionName = 'sheet';
  transition('vt-sheet', () => {
    from.style.viewTransitionName = '';
    update();
    to.style.viewTransitionName = 'sheet';
  }).finished.catch(() => {}).finally(() => { to.style.viewTransitionName = from.style.viewTransitionName = ''; });
}

/* ---------- Dane ---------- */

// Każde nowe pokazanie danych unieważnia odliczanie poprzedniego.
let dataRound = 0;
let dataWatcher = null;
const movingParts = {
  number: '#total-level, #total-xp, #quest-points, #completed, .hero-badge b, .skill-level, .rope-value',
  bar: '.meter > span, .rope-bar > span',
  chart: '#history-chart',
  row: '#near-list > li, #skill-list > li, #expedition-body li, #cape-row > li, #chapters > li, #quest-strip > *, #quest-list > tr, #minigame-body :is(tr, li), #compare-skills > li, #compare-summary tbody tr',
};

// Elementy na ekranie ruszają od razu, a reszta dopiero, gdy ktoś do niej przewinie.
function revealData(area) {
  dataRound++;
  dataWatcher?.disconnect();
  const chart = area.querySelector(movingParts.chart);
  if (chart) chart.style.clipPath = '';
  if (!canMove('data')) return;
  const nodes = [...area.querySelectorAll(Object.values(movingParts).join(','))]
    .filter(node => node.matches(movingParts.bar) || node.getClientRects().length);
  const [now, later] = [[], []];
  for (const node of nodes) (node !== chart && isOnScreen(node) ? now : later).push(node);
  if (chart && later.includes(chart)) chart.style.clipPath = 'inset(0 100% 0 0)';
  startParts(now);
  dataWatcher = new IntersectionObserver(entries => {
    const seen = entries.filter(entry => entry.isIntersecting).map(entry => entry.target);
    for (const node of seen) dataWatcher.unobserve(node);
    startParts(seen);
  }, { rootMargin: '0px 0px -24px 0px' });
  for (const node of later) dataWatcher.observe(node);
}

function startParts(nodes) {
  nodes.map(node => [node, node.getBoundingClientRect()])
    .sort(([, a], [, b]) => a.top - b.top || a.left - b.left)
    .forEach(([node], i) => movePart(node, Math.min(i * 12, 600)));
}

function movePart(node, delay) {
  if (node.matches(movingParts.chart)) drawLine(node, delay);
  else if (node.matches(movingParts.number)) countUp(node, delay);
  else if (node.matches(movingParts.bar)) {
    if (node.style.width) play(node, [{ width: '0%' }, { width: node.style.width }], { delay, duration: 850, easing: pace('cubic-bezier(.2, .8, .2, 1)', 8) });
  } else {
    play(node, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { delay, duration: 320, easing: pace('ease-out', 4) });
  }
}

// „177,2m”, „2320”, „#287 235”: liczba i jej zapis, żeby licznik pokazywał te same formaty co strona.
function readNumber(text) {
  const match = text.match(/^(\D*?)(\d[\d\s]*(?:,\d+)?)(.*)$/s);
  if (!match) return null;
  const digits = match[2].split(',')[1]?.length ?? 0;
  const format = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return {
    value: Number(match[2].replace(/\s/g, '').replace(',', '.')),
    show: value => match[1] + format.format(value) + match[3],
  };
}
function countUp(node, delay) {
  const text = [...node.childNodes].find(child => child.nodeType === Node.TEXT_NODE && child.data.trim());
  const goal = text?.data;
  const number = goal && readNumber(goal);
  if (!number) return;
  const round = dataRound;
  const start = performance.now() + delay;
  let written = text.data = number.show(0);
  const step = now => {
    // Strona wpisała w międzyczasie nową wartość, więc licznik ustępuje.
    if (text.data !== written) return;
    let part = round === dataRound ? Math.min(1, Math.max(0, (now - start) / 900)) : 1;
    if (inOldSchool()) part = Math.floor(part * 12) / 12;
    written = text.data = part >= 1 ? goal : number.show(number.value * (1 - (1 - part) ** 3));
    if (part < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Wykres: linia rysuje się za świecącym punktem.
let shownChart = null;
function rememberChart(chart) {
  shownChart = chart;
}
function drawLine(canvas, delay = 0) {
  canvas.style.clipPath = '';
  const chart = shownChart;
  if (!chart || canvas.hidden || !canMove('data')) return;
  const round = dataRound;
  const { coords, width } = chart;
  const [from, to] = [coords[0].x, coords.at(-1).x];
  const dot = element('div', undefined, 'chart-spark');
  dot.setAttribute('aria-hidden', 'true');
  canvas.style.clipPath = 'inset(0 100% 0 0)';
  const start = performance.now() + delay;
  const step = now => {
    let part = Math.max(0, (now - start) / 1000);
    if (part >= 1 || round !== dataRound || chart !== shownChart) {
      canvas.style.clipPath = '';
      if (part < 1 || !dot.isConnected) dot.remove();
      else dot.animate([{ opacity: 1 }, { opacity: 0, scale: 2.4 }], { duration: 420 }).finished.catch(() => {}).finally(() => dot.remove());
      return;
    }
    part = inOldSchool() ? Math.floor(part * 24) / 24 : part < .5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2;
    const x = from + (to - from) * part;
    const next = Math.max(1, coords.findIndex(point => point.x >= x));
    const [a, b] = [coords[next - 1], coords[next]];
    const share = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x || 1)));
    canvas.style.clipPath = `inset(0 ${width - x}px 0 0)`;
    // Osobna właściwość translate: scale przy gaśnięciu powiększa wtedy kropkę w miejscu, a w transform mnożyłoby też jej przesunięcie.
    dot.style.translate = `${x}px ${a.y + (b.y - a.y) * share}px`;
    if (!dot.isConnected) canvas.parentElement.append(dot);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Filtry i strony listy questów, seria na wykresie i widok skilli pokazują nową treść tym samym ruchem.
// Zdarzenia słuchamy na dokumencie, czyli już po tym, jak strona narysowała zmianę.
function showAgain(selector, step) {
  if (!canMove('data')) return;
  [...document.querySelectorAll(selector)].filter(isOnScreen).forEach((row, i) => movePart(row, i * step));
}
document.addEventListener('change', event => {
  if (event.target.closest('#quest-filters')) showAgain('#quest-list > tr', 22);
});
document.addEventListener('click', event => {
  const button = event.target.closest?.('button');
  if (!button) return;
  if (button.matches('#previous, #next')) showAgain('#quest-list > tr', 22);
  else if (button.matches('[data-skill-view]')) showAgain('#skill-list > li, #skill-gains tr', 14);
  else if (button.matches('#history-total, #history-all, #history-skill-results button')) drawLine(get('history-chart'));
});
