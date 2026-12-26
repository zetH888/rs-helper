'use strict';

// Przeciąganie liny: jeden wiersz na umiejętność, ikona w środku, paski na boki. Dokładne liczby po dotknięciu.
// Używa tego pojedynek graczy i wyścig „Ty kontra Ty” (w kodzie: ghost).
const openRopes = new Set();

function ropeRow({ key, name, left, right, format, owners, detail }) {
  const item = element('li', undefined, 'rope-row');
  item.dataset.skill = name;
  const button = element('button', undefined, 'rope-pull');
  button.type = 'button';
  const best = Math.max(left ?? 0, right ?? 0);
  const side = (value, other, where) => {
    const box = element('span', undefined, 'rope-side');
    box.dataset.side = where;
    if (finite(value) && finite(other) && value > other) box.dataset.winner = '';
    const bar = element('span', undefined, 'rope-bar');
    const fill = element('span');
    fill.style.width = `${finite(value) && best > 0 ? Math.max(value > 0 ? 1.5 : 0, value / best * 100) : 0}%`;
    bar.append(fill);
    box.append(element('span', finite(value) ? format(value) : '—', 'rope-value'), bar);
    return box;
  };
  button.append(side(left, right, 'left'), skillLabel(name), side(right, left, 'right'));
  button.setAttribute('aria-label', `${name}: ${owners[0]} ${finite(left) ? format(left) : 'brak danych'}, ${owners[1]} ${finite(right) ? format(right) : 'brak danych'}`);
  item.append(button);
  if (!detail) {
    button.disabled = true;
    return item;
  }
  const show = open => {
    button.setAttribute('aria-expanded', String(open));
    item.querySelector('.rope-detail')?.remove();
    if (open) {
      const box = element('div', undefined, 'rope-detail');
      box.append(element('strong', name), ...detail());
      item.append(box);
    }
  };
  show(openRopes.has(key));
  button.addEventListener('click', () => {
    const open = !openRopes.has(key);
    if (open) openRopes.add(key); else openRopes.delete(key);
    show(open);
  });
  return item;
}

function ropeHead(left, right) {
  const head = element('div', undefined, 'rope-head');
  head.append(element('b', left), element('b', right));
  return head;
}

/* ---------- Ty kontra Ty: własne tempo z poprzedniego, równie długiego okresu ---------- */

// XP w danej chwili, z prostej między sąsiednimi odczytami. Przy zbyt dużej dziurze w historii nie zgadujemy.
function xpAt(readings, time, value, maxGap) {
  let before = null;
  for (const row of readings) {
    const xp = value(row);
    if (!finite(xp)) continue;
    const at = Date.parse(row.at);
    if (at === time) return xp;
    if (at > time) {
      if (!before || at - before.at > maxGap) return null;
      return before.xp + (xp - before.xp) * (time - before.at) / (at - before.at);
    }
    before = { at, xp };
  }
  return null;
}

function ghostRace(player, days) {
  const now = Date.parse(player.current.at);
  const start = now - days * dayMs;
  const earlier = start - days * dayMs;
  const maxGap = Math.max(2, days / 5) * dayMs;
  const total = row => row.total;
  const [base, ghostBase] = [xpAt(player.readings, start, total, maxGap), xpAt(player.readings, earlier, total, maxGap)];
  const end = xpAt(player.readings, now, total, maxGap);
  if (base === null || ghostBase === null || end === null) return null;
  const mine = Math.floor(end - base);
  const ghost = Math.floor(base - ghostBase);
  // Po przerwie w grze wyścigu nie ma i nic tego nie komentuje.
  if (mine < 1 || ghost < 1) return null;
  const line = (from, floor) => Array.from({ length: days + 1 }, (_, day) => {
    const xp = xpAt(player.readings, from + day * dayMs, total, maxGap);
    return xp === null ? null : { day, xp: Math.max(0, xp - floor) };
  }).filter(Boolean);
  const skills = skillNames.map(name => {
    const [a, b, c] = [earlier, start, now].map(time => xpAt(player.readings, time, row => row.skills?.[name], maxGap));
    return a === null || b === null || c === null ? null : { name, mine: Math.max(0, Math.floor(c - b)), ghost: Math.max(0, Math.floor(b - a)) };
  }).filter(row => row && (row.mine || row.ghost));
  return { days, start, earlier, now, mine, ghost, lines: { mine: line(start, base), ghost: line(earlier, ghostBase) }, skills };
}

function ghostChart(race, width) {
  const ns = 'http://www.w3.org/2000/svg';
  const height = 190;
  const pad = { x: 10, top: 26, bottom: 24 };
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'ghost-chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Ty kontra Ty, ${race.days} dni. Teraz ${formatXP(race.mine)} XP, wcześniej ${formatXP(race.ghost)} XP.`);
  const add = (tag, attributes, text) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    svg.append(node);
  };
  const max = Math.max(race.mine, race.ghost, 1);
  const x = day => pad.x + (width - 2 * pad.x) * day / race.days;
  const y = xp => height - pad.bottom - (height - pad.top - pad.bottom) * xp / max;
  for (const share of [0, .5, 1]) add('line', { x1: 0, x2: width, y1: y(max * share), y2: y(max * share), class: 'ghost-grid' });
  const label = {};
  for (const who of ['ghost', 'mine']) {
    const points = race.lines[who];
    add('polyline', { points: points.map(({ day, xp }) => `${x(day).toFixed(1)},${y(xp).toFixed(1)}`).join(' '), class: `ghost-line ${who}` });
    const last = points.at(-1);
    add('circle', { cx: x(last.day), cy: y(last.xp), r: 4, class: `ghost-dot ${who}` });
    label[who] = y(last.xp) - 9;
  }
  // Podpisy przy końcach linii nie nachodzą na siebie.
  const upper = label.mine < label.ghost ? 'mine' : 'ghost';
  const lower = upper === 'mine' ? 'ghost' : 'mine';
  if (label[lower] - label[upper] < 17) label[lower] = label[upper] + 30;
  add('text', { x: width - pad.x, y: label.mine, 'text-anchor': 'end', class: 'ghost-label mine' }, `Teraz ${formatXP(race.mine)} XP`);
  add('text', { x: width - pad.x, y: label.ghost, 'text-anchor': 'end', class: 'ghost-label ghost' }, `Wcześniej ${formatXP(race.ghost)} XP`);
  add('text', { x: pad.x, y: height - 7, class: 'ghost-axis' }, 'start');
  add('text', { x: width - pad.x, y: height - 7, 'text-anchor': 'end', class: 'ghost-axis' }, `dzień ${race.days}`);
  return svg;
}

function ghostNodes(race, width) {
  const nodes = [ghostChart(race, width)];
  // Zaczynamy od wygranych; o reszcie strona nic nie mówi, liczby są niżej.
  const wins = race.skills.filter(row => row.mine > row.ghost).sort((a, b) => (b.mine - b.ghost) - (a.mine - a.ghost));
  if (wins.length || race.mine > race.ghost) {
    const box = element('div', undefined, 'ghost-win');
    const best = wins[0];
    if (best) box.append(skillLabel(best.name));
    const words = element('div');
    if (race.mine > race.ghost) words.append(element('strong', `Prowadzisz o ${formatXP(race.mine - race.ghost)} XP`));
    else words.append(element('strong', `${best.name}: szybciej niż wcześniej`));
    if (best) words.append(element('p', `${race.mine > race.ghost ? `Najwięcej w ${best.name}: ` : ''}${formatXP(best.mine)} XP zamiast ${formatXP(best.ghost)}`));
    box.append(words);
    nodes.push(box);
  }
  const rows = [...race.skills].sort((a, b) => (b.mine > b.ghost) - (a.mine > a.ghost) || Math.max(b.mine, b.ghost) - Math.max(a.mine, a.ghost));
  const make = list => {
    const rope = element('ul', undefined, 'rope');
    rope.append(...list.map(row => ropeRow({ key: `ghost:${row.name}`, name: row.name, left: row.mine, right: row.ghost, format: formatXP, owners: ['Teraz', 'Wcześniej'] })));
    return rope;
  };
  nodes.push(ropeHead('Teraz', 'Wcześniej'), make(rows.slice(0, 6)));
  if (rows.length > 6) {
    const more = element('details', undefined, 'rope-more');
    more.append(element('summary', `Pozostałe skille (${rows.length - 6})`), make(rows.slice(6)));
    nodes.push(more);
  }
  nodes.push(element('p', `Wcześniej: ${shortDate.format(race.earlier)} – ${shortDate.format(race.start)}. Teraz: ${shortDate.format(race.start)} – ${shortDate.format(race.now)}.`, 'footnote'));
  return nodes;
}
