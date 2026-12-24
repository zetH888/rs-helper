'use strict';

// Animacje przejść i danych. Każdą część można wyłączyć osobno; strona działa wtedy tak samo, tylko bez ruchu.
const motionParts = {
  views: true, // przesuwanie widoków, koło przy zmianie stylu, kafelek rosnący w okno
  teleport: true, // krąg teleportu przy wyszukiwaniu gracza
  data: true, // XP dropy, hitsplaty, rosnące liczby i paski, rysowany wykres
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

function changeView(update, side = 1) {
  if (!canTransition()) {
    update();
    return;
  }
  document.documentElement.style.setProperty('--vt-side', side);
  transition('vt-view', update);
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

/* ---------- Teleport ---------- */

// Krąg kręci się, gdy czekamy na dane gracza, a po ich przyjściu ekran odsłania się spod światła.
// Niczego nie opóźnia: strona pod spodem zmienia się od razu, a kliknięcia przechodzą przez płótno.
const teleport = (() => {
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const arriveMs = 620;
  const longestWait = 8000;
  let canvas = null;
  let ctx;
  let pixel;
  let motes;
  let phase;
  let phaseStart;
  let begin;
  let power = 0;
  let frame = 0;

  function close() {
    cancelAnimationFrame(frame);
    canvas?.remove();
    canvas = null;
  }
  function enter(next) {
    phase = next;
    phaseStart = performance.now();
  }
  function depart() {
    if (!canMove('teleport')) return;
    close();
    pixel = inOldSchool();
    const scale = pixel ? 1 / 5 : 1;
    canvas = element('canvas');
    canvas.id = 'motion-stage';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.classList.toggle('pixel', pixel);
    canvas.width = Math.ceil(innerWidth * scale);
    canvas.height = Math.ceil(innerHeight * scale);
    ctx = canvas.getContext('2d');
    document.body.append(canvas);
    motes = Array.from({ length: pixel ? 70 : 90 }, () => ({ angle: Math.random() * 6.283, start: Math.random(), speed: .4 + Math.random(), tone: Math.random() }));
    begin = performance.now();
    power = 0;
    enter('waiting');
    frame = requestAnimationFrame(step);
  }
  // true: ekran jest zasłonięty i zaraz się odsłoni, więc dane mogą chwilę poczekać z ruchem.
  function arrive() {
    if (!canvas || phase !== 'waiting') return false;
    power = 1;
    enter('arriving');
    paint(1, 0);
    return true;
  }
  function leave() {
    if (canvas && phase === 'waiting') enter('leaving');
  }
  function step(now) {
    const spent = Math.max(0, now - phaseStart);
    const time = (now - begin) / 1000;
    if (phase === 'waiting') {
      power = Math.min(1, spent / 450);
      paint(0, time);
      if (spent > longestWait) enter('leaving');
    } else if (phase === 'arriving') {
      // Pierwsza chwila to samo światło, potem profil wyłania się spod niego.
      const left = 1 - Math.min(1, Math.max(0, (spent - 90) / (arriveMs - 90)));
      power = left ** 1.5;
      paint(left ** 1.6, time);
      if (left <= 0) return close();
    } else {
      power = Math.max(0, power - .06);
      paint(0, time);
      if (power <= 0) return close();
    }
    frame = requestAnimationFrame(step);
  }

  function cover(amount, w, h, cx) {
    if (amount <= 0) return;
    if (!pixel || amount >= 1) {
      ctx.fillStyle = pixel ? '#05030c' : `rgba(7, 12, 18, ${amount})`;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    // Czerń schodzi kwadracik po kwadraciku, na końcu od brzegów.
    ctx.fillStyle = '#05030c';
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const edge = Math.hypot((x - cx) / w, (y - h / 2) / h);
        if (amount * 1.7 - .7 + edge * .7 > (bayer[(y / 2 % 4) * 4 + (x / 2 % 4)] + .5) / 16) ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  function paint(covered, time) {
    const { width: w, height: h } = canvas;
    const cx = w / 2;
    const cy = h * .66;
    const r = Math.min(w, h) * .36;
    ctx.clearRect(0, 0, w, h);
    cover(covered, w, h, cx);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (!pixel) {
      paintBeam(cx, cy, r);
      paintCircle(cx, cy, r, time);
    }
    for (const mote of motes) {
      const life = (mote.start + time * mote.speed * .9) % 1;
      const spin = mote.angle + time * 5 + life * 5;
      const reach = r * (pixel ? 1.15 - life * .9 : .95 - life * .45);
      const x = cx + Math.cos(spin) * reach;
      const y = cy + Math.sin(spin) * reach * .32 - life * h * .6;
      const glow = power * Math.sin(life * Math.PI);
      if (pixel) {
        if (glow < .2) continue;
        ctx.fillStyle = mote.tone > .66 ? '#ffffff' : mote.tone > .33 ? '#b99bff' : '#6f7dff';
        const size = mote.tone > .5 ? 2 : 1;
        ctx.fillRect(Math.round(x), Math.round(y), size, size + 1);
      } else {
        ctx.fillStyle = mote.tone > .5 ? `rgba(255, 220, 130, ${glow})` : `rgba(160, 220, 255, ${glow})`;
        ctx.fillRect(x, y, 2 + mote.tone * 2, 5 + mote.speed * 9);
      }
    }
    ctx.restore();
  }
  function paintBeam(cx, cy, r) {
    const beam = r * (.25 + .95 * power);
    // W trakcie czekania światło jest słabe, żeby napis o pobieraniu dało się przeczytać.
    const strength = (phase === 'arriving' ? .62 : .16) * power;
    const light = ctx.createLinearGradient(cx - beam, 0, cx + beam, 0);
    light.addColorStop(0, 'rgba(90, 180, 255, 0)');
    light.addColorStop(.5, `rgba(190, 232, 255, ${strength})`);
    light.addColorStop(1, 'rgba(90, 180, 255, 0)');
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(cx - beam, 0);
    ctx.lineTo(cx + beam, 0);
    ctx.lineTo(cx + beam, cy);
    ctx.ellipse(cx, cy, beam, beam * .32, 0, 0, Math.PI);
    ctx.fill();
  }
  // Krąg lodestone: dwa pierścienie i runy, które zapalają się po kolei.
  function paintCircle(cx, cy, r, time) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, .32);
    ctx.strokeStyle = `rgba(255, 207, 90, ${power})`;
    for (const [size, line, turn] of [[1, 5, 1], [.74, 3, -1]]) {
      ctx.lineWidth = line;
      ctx.beginPath();
      ctx.arc(0, 0, r * size, turn * time * 1.4, turn * time * 1.4 + 6.283 * Math.min(1, power * 1.15));
      ctx.stroke();
    }
    ctx.lineWidth = 4;
    for (let i = 0; i < 12 && i / 12 <= power; i++) {
      ctx.save();
      ctx.rotate(i / 12 * 6.283 + time * .7);
      ctx.translate(r * .87, 0);
      ctx.beginPath();
      ctx.moveTo(-9, -12);
      ctx.lineTo(9, 0);
      ctx.lineTo(-9, 12);
      if (i % 2) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  return { depart, arrive, leave };
})();

/* ---------- Dane ---------- */

// Każde nowe pokazanie danych unieważnia odliczanie poprzedniego.
let dataRound = 0;
let dataWatcher = null;
const movingParts = {
  number: '#total-level, #total-xp, #quest-points, #completed, .hero-badge b, .rope-value',
  bar: '.meter > span, .rope-bar > span',
  chart: '#history-chart',
  row: '#near-list > li, #skill-list > li, #expedition-body li, #cape-row > li, #chapters > li, #quest-strip > *, #quest-list > tr, #minigame-body :is(tr, li), #compare-skills > li, #compare-summary tbody tr',
};

// Elementy na ekranie ruszają od razu, a reszta dopiero, gdy ktoś do niej przewinie.
function revealData(area, delay = 0) {
  dataRound++;
  dataWatcher?.disconnect();
  settleDrops();
  const chart = area.querySelector(movingParts.chart);
  if (chart) chart.style.clipPath = '';
  if (!canMove('data')) return;
  const nodes = [...area.querySelectorAll(Object.values(movingParts).join(','))]
    .filter(node => node.matches(movingParts.bar) || node.getClientRects().length);
  const [now, later] = [[], []];
  for (const node of nodes) (node !== chart && isOnScreen(node) ? now : later).push(node);
  if (chart && later.includes(chart)) chart.style.clipPath = 'inset(0 100% 0 0)';
  if (area.id === 'profile') dropXP(delay + 150);
  startParts(now, delay);
  const ready = performance.now() + delay;
  dataWatcher = new IntersectionObserver(entries => {
    const seen = entries.filter(entry => entry.isIntersecting).map(entry => entry.target);
    for (const node of seen) dataWatcher.unobserve(node);
    startParts(seen, Math.max(0, ready - performance.now()));
  }, { rootMargin: '0px 0px -24px 0px' });
  for (const node of later) dataWatcher.observe(node);
}

function startParts(nodes, delay) {
  // Hitsplaty czytają wartości, zanim liczniki zaczną od zera.
  hitsplats(nodes.filter(node => node.matches('.rope-row')), delay + 300);
  nodes.map(node => [node, node.getBoundingClientRect()])
    .sort(([, a], [, b]) => a.top - b.top || a.left - b.left)
    .forEach(([node], i) => movePart(node, delay + Math.min(i * 12, 600)));
}

function movePart(node, delay) {
  if (node.matches(movingParts.chart)) drawLine(node, delay);
  else if (node.matches(movingParts.number)) countUp(node, delay);
  else if (node.matches(movingParts.bar)) {
    if (node.style.width) play(node, [{ width: '0%' }, { width: node.style.width }], { delay, duration: 500, easing: pace('cubic-bezier(.2, .8, .2, 1)', 8) });
  } else {
    play(node, [{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: inOldSchool() ? 'none' : 'scale(1.03)', offset: .7 }, { opacity: 1, transform: 'none' }],
      { delay, duration: 240, easing: pace('ease-out', 3) });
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
    unit: { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[match[3].trim()] ?? 1,
    show: value => match[1] + format.format(value) + match[3],
  };
}
function countUp(node, delay) {
  if (dropsFor === node) return;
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
    let part = round === dataRound ? Math.min(1, Math.max(0, (now - start) / 500)) : 1;
    if (inOldSchool()) part = Math.floor(part * 12) / 12;
    written = text.data = part >= 1 ? goal : number.show(number.value * (1 - (1 - part) ** 3));
    if (part < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Wykres: linia rysuje się za świecącym punktem, który niesie zdobyte XP.
let shownChart = null;
function rememberChart(chart) {
  shownChart = chart;
}
function drawLine(canvas, delay = 0) {
  canvas.style.clipPath = '';
  const chart = shownChart;
  if (!chart || canvas.hidden || !canMove('data')) return;
  const round = dataRound;
  const { coords, points, width } = chart;
  const [from, to] = [coords[0].x, coords.at(-1).x];
  const dot = element('div', undefined, 'chart-spark');
  dot.setAttribute('aria-hidden', 'true');
  const label = element('b');
  dot.append(label);
  canvas.style.clipPath = 'inset(0 100% 0 0)';
  const start = performance.now() + delay;
  const step = now => {
    let part = Math.max(0, (now - start) / 1200);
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
    const xp = points[next - 1].xp + (points[next].xp - points[next - 1].xp) * share - points[0].xp;
    canvas.style.clipPath = `inset(0 ${width - x}px 0 0)`;
    dot.style.transform = `translate(${x}px, ${a.y + (b.y - a.y) * share}px)`;
    dot.classList.toggle('early', x < 110);
    label.textContent = `+${formatXP(Math.max(0, xp))} XP`;
    if (!dot.isConnected) canvas.parentElement.append(dot);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* XP dropy: prawdziwe przyrosty z ostatnich 7 dni wpadają do Total XP, a licznik rusza z wartości sprzed nich. */
let dropsFor = null;
let settleDrops = () => {};
function weekGains({ current, readings }) {
  const since = Date.parse(current.at) - 7 * dayMs;
  const base = readings.find(row => finite(row.total) && Date.parse(row.at) >= since);
  if (!base || !finite(current.total)) return [];
  return skillNames
    .map(name => ({ name, xp: finite(current.skills[name]) && finite(base.skills?.[name]) ? Math.floor(current.skills[name] - base.skills[name]) : 0 }))
    .filter(row => row.xp >= 100).sort((a, b) => a.xp - b.xp).slice(-8);
}
function dropXP(delay) {
  const total = get('total-xp');
  const gains = profilePlayer ? weekGains(profilePlayer) : [];
  if (!gains.length || !isOnScreen(total)) return;
  const goal = total.textContent;
  let xp = profilePlayer.current.total - gains.reduce((sum, row) => sum + row.xp, 0);
  let written = formatXP(xp);
  total.textContent = written;
  dropsFor = total;
  // Warstwa przycina dropy, żeby przy krawędzi telefonu nie poszerzały strony.
  const layer = element('div', undefined, 'xp-drops');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.height = `${document.documentElement.scrollHeight}px`;
  document.body.append(layer);
  settleDrops = () => {
    settleDrops = () => {};
    dropsFor = null;
    layer.remove();
    if (total.textContent === written) total.textContent = goal;
  };
  const settle = settleDrops;
  const trend = get('xp-trend');
  if (!trend.hidden) play(trend, [{ opacity: 0 }, { opacity: 1 }], { delay: delay + gains.length * 170 + 760, duration: 260 });
  const box = total.getBoundingClientRect();
  const end = { x: box.left + scrollX + Math.min(box.width, 90) / 2, y: box.top + scrollY };
  const cards = [...document.querySelectorAll('.skill-card')];
  gains.forEach((row, i) => {
    const drop = element('div', undefined, 'xp-drop');
    drop.append(skillLabel(row.name), element('span', `+${number.format(row.xp)}`));
    layer.append(drop);
    // Gdy kafelek skilla jest na ekranie, drop leci z niego; inaczej wznosi się obok licznika jak w grze.
    const card = cards.find(item => item.querySelector('.skill-label')?.textContent.trim() === row.name);
    const near = card && isOnScreen(card) ? card.getBoundingClientRect() : null;
    const from = near ? { x: near.left + scrollX, y: near.top + scrollY } : { x: end.x - 20 + (i % 2) * 34, y: end.y + 190 };
    const middle = near ? { x: (from.x + end.x) / 2, y: Math.min(from.y, end.y) - 34 } : { x: from.x, y: (from.y + end.y) / 2 };
    const start = delay + i * 170;
    if (near) play(card, [{ boxShadow: '0 0 0 2px var(--yellow)' }, { boxShadow: '0 0 0 2px transparent' }], { delay: start, duration: 700, fill: 'none', easing: pace('ease-out', 3) });
    drop.animate([
      { transform: `translate(${from.x}px, ${from.y}px)`, opacity: 0 },
      { transform: `translate(${from.x}px, ${from.y - 16}px)`, opacity: 1, offset: .18 },
      { transform: `translate(${middle.x}px, ${middle.y}px)`, opacity: 1, offset: .62 },
      { transform: `translate(${end.x}px, ${end.y}px) scale(.7)`, opacity: 0 },
    ], { duration: 900, delay: start, fill: 'both', easing: pace('cubic-bezier(.4, 0, .5, 1)', 14) }).finished.then(() => {
      drop.remove();
      if (settle !== settleDrops) return;
      xp += row.xp;
      if (i === gains.length - 1) settleDrops();
      else if (total.textContent === written) total.textContent = written = formatXP(xp);
      play(total, [{ color: 'var(--positive)', transform: 'scale(1.1)', transformOrigin: 'left center' }, { transformOrigin: 'left center' }], { duration: 220, easing: pace('ease-out', 2) });
    }).catch(() => {});
  });
}

// Pojedynek: kto przegrywa w danym skillu, dostaje hitsplat z różnicą.
function hitsplats(rows, delay) {
  const value = side => {
    const read = readNumber(side.querySelector('.rope-value').textContent);
    return read ? read.value * read.unit : NaN;
  };
  const round = dataRound;
  rows.forEach((row, i) => {
    const [left, right] = row.querySelectorAll('.rope-side');
    const gap = left && right ? value(left) - value(right) : NaN;
    if (!gap) return;
    const splat = element('span', row.querySelector('.rope-value').textContent.includes('%') ? `${precise.format(Math.abs(gap))}%` : formatXP(Math.abs(gap)), 'hitsplat');
    splat.setAttribute('aria-hidden', 'true');
    setTimeout(() => {
      if (round !== dataRound || !row.isConnected) return;
      (gap > 0 ? right : left).append(splat);
      splat.animate([
        { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(1.15)', opacity: 1, offset: .15 },
        { transform: 'translate(-50%, -50%)', opacity: 1, offset: .75 },
        { transform: 'translate(-50%, -80%)', opacity: 0 },
      ], { duration: 900, easing: pace('ease-out', 9) }).finished.catch(() => {}).finally(() => splat.remove());
    }, delay + i * 110);
  });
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
