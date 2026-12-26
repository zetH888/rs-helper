'use strict';

// Gablota peleryn: najwyżej dwie zdobyte i jedna następna, bez pustych miejsc. Reszta po dotknięciu.
// Grafiki peleryn z gry (źródło: RuneScape Wiki) leżą zmniejszone w site/capes/. Własny rysunek poniżej
// zastępuje grafikę, której brakuje: zwykła peleryna za 99, master cape, Max Cape i Quest Cape.
const masterXP = name => name === 'Invention' ? 80_618_654 : 104_273_167;
// Tkanina, pasy zwykłej peleryny i obszycie master cape.
const capeColors = {
  Attack: ['#a01c1c', '#7d0f0f', '#f2cf1d'], Constitution: ['#c4c4c8', '#a3a3a8', '#d23a3a'], Mining: ['#74756a', '#55543f', '#9cc6d8'],
  Strength: ['#129068', '#0c6547', '#c41414'], Agility: ['#4b4c93', '#37386f', '#bd4c4c'], Smithing: ['#74756a', '#55543f', '#e6c414'],
  Defence: ['#8c98c4', '#6d7bac', '#e2e2d8'], Herblore: ['#128212', '#0b5f0b', '#ecd21a'], Fishing: ['#8ba0b6', '#6c859e', '#ecd21a'],
  Ranged: ['#72902a', '#566f1e', '#c4763f'], Thieving: ['#87566f', '#643e51', '#2b2b2e'], Cooking: ['#7b3a8a', '#592a68', '#b01414'],
  Prayer: ['#d0d0d4', '#aeaeb3', '#ecd670'], Crafting: ['#94785f', '#6e533b', '#e8d01a'], Firemaking: ['#cc7a12', '#a35a0b', '#f2d21d'],
  Magic: ['#ada79f', '#8a837a', '#5557c4'], Fletching: ['#12777d', '#0d5054', '#e8b414'], Woodcutting: ['#a68c5c', '#7a6540', '#4b8d66'],
  Runecrafting: ['#b8b8bc', '#96969a', '#ecd21a'], Slayer: ['#55565a', '#1c1c1e', '#9c1212'], Farming: ['#437c49', '#155e15', '#b8cb8a'],
  Construction: ['#a49e94', '#7f786c', '#dca01a'], Hunter: ['#868068', '#625d48', '#4a3c22'], Summoning: ['#b6b7bb', '#94959a', '#ecba1a'],
  Dungeoneering: ['#94501a', '#c69c88', '#c9bfc4'], Divination: ['#6c4fb4', '#9280cc', '#49a59b'], Invention: ['#c4a53e', '#94762a', '#8fb8e8'],
  Archaeology: ['#bdbdc0', '#9a9a9d', '#55555a'], Necromancy: ['#55565a', '#1c1c1e', '#a516e4'],
};

// Rysunki są stałe, a kolory pochodzą z tabeli powyżej (zmienne --cape, --stripe i --trim).
const capeShapes = {
  skill: `<path class="cape-pin" d="M3 2l25 9-3 8zM97 2l-25 9 3 8z"/>
    <path class="cape-cloth" d="M27 11h46l10 13 15 138-9 5-39 8-39-8-9-5 15-138z"/>
    <path class="cape-stripe" d="M20 24l5-5-12 146-8-2zM80 24l-5-5 12 146 8-2z"/>
    <path class="cape-dark" d="M29 40l-9 126 12 3 6-125zM71 40l9 126-12 3-6-125z"/>
    <path class="cape-light" d="M43 48h9l3 118H40z"/>
    <path class="cape-hem" d="M11 158l39 8 39-8v9l-39 8-39-8z"/>
    <path class="cape-hood" d="M27 9l8-6 5 9h20l5-9 8 6c4 18-8 33-23 33S23 27 27 9z"/>
    <path class="cape-dark" d="M33 11l7 6h20l7-6c-1 11-8 17-17 17s-16-6-17-17z"/>`,
  master: `<path class="cape-cloth" d="M20 11h60l4 58 15 79-49 26-49-26 15-79z"/>
    <path class="cape-dark" d="M20 40l-3 32-14 75 13 7 12-88zM80 40l3 32 14 75-13 7-12-88zM38 50l-3 92 6 6 3-98zM62 50l3 92-6 6-3-98z"/>
    <path class="cape-light" d="M46 50h7l2 82H45z"/>
    <path class="cape-band" d="M30 34l-1 32-7 75 28 24 28-24-7-75-1-32"/>
    <path class="cape-knot" d="M25 133l16 15 9-10 9 10 16-15M41 148l9 9 9-9"/>
    <path class="cape-hem cape-trim" d="M1 143l49 24 49-24v6l-49 26-49-26z"/>
    <path class="cape-lining" d="M19 8c9 13 53 13 62 0l-6 18c-9 10-41 10-50 0z"/>
    <path class="cape-hood" d="M18 9c6 16 18 21 32 21s26-5 32-21c3 24-13 42-32 42S15 33 18 9z"/>
    <path class="cape-dark" d="M20 20c8 17 18 21 30 21s22-4 30-21c-3 16-15 27-30 27S23 36 20 20z"/>
    <path class="cape-clasp" d="M15 6l6-5 5 6-5 7zM85 6l-6-5-5 6 5 7z"/>`,
  max: `<path class="cape-cloth" d="M24 4h52l22 144-17-3-3-61 5 74-14 2 1 8-20 6-20-6 1-8-14-2 5-74-3 61-17 3z"/>
    <path class="cape-dark" d="M24 30L8 142l9-2 8-58zM76 30l16 112-9-2-8-58zM35 40l-3 116 8 2 4-108zM65 40l3 116-8 2-4-108z"/>
    <path class="cape-light" d="M50 44l7 118H46z"/>
    <path class="cape-lining" d="M25 4h50l-7 12H32z"/>
    <path class="cape-gold" d="M24 5l16 20 10-9 10 9L76 5M19 81l7-9-4 73M81 81l-7-9 4 73M3 147l16-2M97 147l-16-2M33 164l3-34h7l-2 40 9 3 9-3-2-40h7l3 34"/>
    <path class="cape-gold cape-gem-frame" d="M50 28l5 8v24H45V36zM24 22l5 7-2 20h-8l1-20zM76 22l-5 7 2 20h8l-1-20z"/>
    <path class="cape-gem" d="M50 32l4 6-4 5-4-5zM24 25l4 5-4 5-4-5zM76 25l4 5-4 5-4-5z"/>`,
};
// Godło Quest Cape: ośmiokątny kompas.
const questEmblem = `<path fill="#5468c4" d="M43 68h14l10 10v14L57 102H43L33 92V78z"/><path fill="#d8de84" d="M44.5 71.5h11l8 8v11l-8 8h-11l-8-8v-11z"/>
    <path fill="#38c4dc" d="M45.5 74h9l6.5 6.5v9L54.500 96h-9L39 89.5v-9z"/><path fill="none" stroke="#2c3fae" stroke-width="2.6" d="M50 73v24M38 85h24M42 77l16 16M58 77L42 93"/>`;

function capeArt({ skill, shape = 'skill', colors, next = false }) {
  const [main, stripe, trim] = colors ?? capeColors[skill] ?? ['#6b5b45', '#4d4130', '#d8c08a'];
  const box = element('span', undefined, 'cape-art');
  box.dataset.shape = shape;
  if (next) box.dataset.next = '';
  box.setAttribute('aria-hidden', 'true');
  box.style.setProperty('--cape', main);
  box.style.setProperty('--stripe', stripe);
  box.style.setProperty('--trim', trim);
  const draw = () => {
    box.innerHTML = `<svg viewBox="0 0 100 178" width="60" height="107" focusable="false">${capeShapes[shape]}${skill || shape !== 'skill' ? '' : questEmblem}</svg>`;
    if (skill) box.append(skillLabel(skill));
  };
  const image = element('img');
  image.alt = '';
  image.width = 60;
  image.height = 107;
  image.decoding = 'async';
  image.addEventListener('error', draw, { once: true });
  image.src = `./capes/${skill ? skill.toLowerCase() + (shape === 'master' ? '-master' : '') : shape === 'max' ? 'max' : 'quest'}.webp`;
  box.append(image);
  return box;
}

function capeCollection({ player, skills }) {
  const earned = [];
  const next = [];
  const quest = questCape(player);
  const known = skills.filter(skill => finite(skill.xp));
  const missing99 = known.filter(skill => !hasCape(skill));
  const max = { id: 'max', name: 'Max Cape', shape: 'max', colors: ['#8c3157', '#5c1c38', '#dba850'], note: '99 w każdym skillu' };
  const quests = { id: 'quest', name: 'Quest Cape', colors: ['#c9c9cd', '#a9a9ae', '#8fb4c6'], note: 'wszystkie questy' };
  if (skills.length === skillNames.length && skills.every(hasCape)) earned.push(max);
  else if (known.length === skillNames.length) next.push({ ...max, fraction: (known.length - missing99.length) / known.length, left: `${known.length - missing99.length} z ${known.length} skilli` });
  if (quest.done) earned.push(quests);
  else if (quest.quests.length) {
    const main = quest.quests.filter(item => questKind(item.title) === 'quest').length;
    next.push({ ...quests, fraction: main ? 1 - quest.left.length / main : 0, left: `jeszcze ${plural(quest.left.length, ['quest', 'questy', 'questów'])}` });
  }
  const byXP = [...known].sort((a, b) => b.xp - a.xp);
  for (const skill of byXP.filter(item => item.xp >= masterXP(item.name))) earned.push({ id: `master:${skill.name}`, skill: skill.name, shape: 'master', name: `${skill.name}: master cape`, note: `${formatXP(masterXP(skill.name))} XP` });
  for (const skill of byXP.filter(hasCape)) if (skill.xp < masterXP(skill.name)) earned.push({ id: skill.name, skill: skill.name, name: `${skill.name} ${capeLevel}`, note: 'Zdobyta' });
  const road = (skill, target, name, level) => ({ id: name, skill: skill.name, shape: level === 120 ? 'master' : 'skill', name, level, remaining: target - skill.xp, fraction: skill.xp / target, left: `Brakuje ${formatXP(target - skill.xp)} XP` });
  const capes = missing99.map(skill => road(skill, capeTarget(skill.name), `${skill.name} ${capeLevel}`, capeLevel)).sort((a, b) => a.remaining - b.remaining);
  const masters = known.filter(skill => hasCape(skill) && skill.xp < masterXP(skill.name))
    .map(skill => road(skill, masterXP(skill.name), `${skill.name}: master cape`, 120)).sort((a, b) => a.remaining - b.remaining);
  // Quest Cape prowadzi już Wyprawa i lista questów, więc w rzędzie najpierw stoi peleryna za skill.
  const first = capes[0] ?? masters[0] ?? next.find(item => item.id === 'quest');
  const dreams = [...capes.slice(1, 3), ...masters.slice(0, 1), ...next].filter(item => item !== first && item !== undefined);
  return { earned, next: first, dreams };
}

function capeCard(cape, next = false) {
  const card = element('li', undefined, 'cape-card');
  const text = element('div', undefined, 'cape-text');
  text.append(element('b', cape.name), next ? meter(cape.fraction, 'meter cape-meter') : '', element('small', next ? cape.left : cape.note));
  if (next) card.dataset.next = '';
  card.append(capeArt({ ...cape, next }), text);
  return card;
}

function gamePortrait(name) {
  const box = element('span', undefined, 'game-portrait');
  box.append(element('span', name.trim().charAt(0).toUpperCase()));
  const image = element('img');
  image.alt = '';
  image.width = image.height = 56;
  image.loading = 'lazy';
  image.referrerPolicy = 'no-referrer';
  // Bez portretu zostaje inicjał.
  image.addEventListener('error', () => image.remove(), { once: true });
  image.src = `https://secure.runescape.com/m=avatar-rs/${encodeURIComponent(name)}/chat.png`;
  box.append(image);
  return box;
}

let capesContext = null;
let capeSheet;
let portraitOf = '';

function renderCapes(context) {
  capesContext = context;
  const { earned, next, dreams } = capeCollection(context);
  const panel = get('capes');
  panel.hidden = !earned.length && !next;
  if (panel.hidden) return;
  const name = context.player.snapshot.playerData.name;
  if (portraitOf !== name) get('cape-portrait').replaceChildren(gamePortrait(name));
  portraitOf = name;
  get('cape-count').textContent = earned.length ? plural(earned.length, ['zdobyta', 'zdobyte', 'zdobytych']) : 'pierwsza w drodze';
  // Zawsze trzy miejsca: kto ma mniej niż dwie peleryny, widzi więcej najbliższych.
  const shown = earned.slice(0, 2);
  const ahead = (next ? [next, ...dreams] : []).slice(0, 3 - shown.length);
  get('cape-row').replaceChildren(...shown.map(cape => capeCard(cape)), ...ahead.map(cape => capeCard(cape, true)));
}

// Peleryna jako cel: ta sama wyprawa, którą można wybrać na karcie skilla albo w „Dokąd teraz?”.
function capeExpedition(cape) {
  if (cape.id === 'quest') return { id: 'quest-cape' };
  if (cape.id === 'max') return { id: 'max-cape' };
  return { id: 'skill', skill: cape.skill, level: cape.level };
}
function capeGoalCard(cape) {
  const card = capeCard(cape, true);
  const choice = capeExpedition(cape);
  const current = savedExpedition(capesContext.player.snapshot.playerData.name);
  if (current && ['id', 'skill', 'level'].every(key => current[key] === choice[key])) {
    card.append(element('span', 'Twoja wyprawa', 'cape-current'));
    return card;
  }
  const button = actionButton('Ustaw jako wyprawę', () => {
    startExpedition(choice);
    closeSheet(showExpedition);
  }, 'cape-goal');
  button.setAttribute('aria-label', `Ustaw jako wyprawę: ${cape.name}`);
  card.append(button);
  return card;
}

function openCapes() {
  capeSheet ??= createSheet('cape-sheet', 'Zamknij Gablotę');
  const { earned, next, dreams } = capeCollection(capesContext);
  capeSheet.title.textContent = 'Gablota peleryn';
  const nodes = [];
  const list = (cards, soon) => {
    const row = element('ul', undefined, 'cape-list');
    if (soon) row.dataset.goals = '';
    row.append(...cards.map(cape => soon ? capeGoalCard(cape) : capeCard(cape)));
    return row;
  };
  if (earned.length) nodes.push(element('h3', `Zdobyte (${earned.length})`), list(earned, false));
  const ahead = [next, ...dreams].filter(Boolean);
  if (ahead.length) nodes.push(element('h3', 'W drodze'), list(ahead, true));
  capeSheet.body.replaceChildren(...nodes);
  openSheet(capeSheet);
}

/* ---------- Twój metal ---------- */

// Rama karty postaci z metalu, który odpowiada średniemu poziomowi umiejętności (progi z gry: runescape.wiki/w/Metal).
const metals = [
  ['Bronze', 1, '#d08a4e', '#6b3f1c'], ['Iron', 10, '#a79f98', '#4b4642'], ['Steel', 20, '#d3d8dc', '#6a7177'],
  ['Mithril', 30, '#7c8fd6', '#2f3a72'], ['Adamant', 40, '#6fae7c', '#28502f'], ['Rune', 50, '#5fd0e6', '#1d5f70'],
  ['Orikalkum', 60, '#e0643c', '#6d2412'], ['Necronium', 70, '#a58fb0', '#43344c'], ['Bane', 80, '#7f6bff', '#2a1f86'],
  ['Elder rune', 90, '#3fe0b0', '#0d5a4a'], ['Primal', 100, '#ffd98a', '#8f2f1f'],
].map(([name, level, hi, lo]) => ({ name, level, hi, lo }));

function metalFor(levels) {
  const total = completeTotal(levels);
  if (!finite(total)) return null;
  const index = Math.max(0, metals.findLastIndex(metal => total >= metal.level * skillNames.length));
  const next = metals[index + 1];
  return { ...metals[index], index, next, missing: next ? next.level * skillNames.length - total : 0 };
}

const metalOn = () => {
  try { return localStorage.getItem('rs-helper:metal') !== 'off'; } catch { return !metalOff; }
};
let metalOff = false;

function renderMetal(player, before = null) {
  const card = get('player-card');
  const button = get('metal-info');
  const metal = metalFor(player.current.levels);
  const on = metal && metalOn();
  button.hidden = !on;
  if (on) {
    card.dataset.metal = metal.name.toLowerCase().replace(' ', '-');
    card.style.setProperty('--metal-hi', metal.hi);
    card.style.setProperty('--metal-lo', metal.lo);
  } else delete card.dataset.metal;
  if (!on) return;
  const missing = metal.next ? `${plural(metal.missing, ['poziom', 'poziomy', 'poziomów'])} do ramy ${metal.next.name}` : 'najwyższy metal';
  button.replaceChildren(element('b', metal.name), document.createTextNode(` · ${missing}`));
  button.title = 'Rama z metalu Twojej postaci. Kliknij, aby zobaczyć, skąd się bierze.';
  // Przekucie: jednorazowa animacja, gdy od ostatniej wizyty przybył metal.
  const old = before && metalFor(before);
  if (old && old.index < metal.index) {
    card.classList.add('reforged');
    card.addEventListener('animationend', () => card.classList.remove('reforged'), { once: true });
  }
}
function toggleMetal() {
  metalOff = metalOn();
  try {
    if (metalOff) localStorage.setItem('rs-helper:metal', 'off');
    else localStorage.removeItem('rs-helper:metal');
  } catch { /* Wybór działa do końca wizyty. */ }
  renderMetal(profilePlayer);
}

// Część okna „Wygląd”: skąd bierze się rama i czy ją pokazywać.
function metalSettings(player) {
  const metal = metalFor(player.current.levels);
  if (!metal) return [];
  const on = metalOn();
  const next = metal.next ? ` Do ramy ${metal.next.name} brakuje ${plural(metal.missing, ['poziomu', 'poziomów', 'poziomów'])}.` : ' To najwyższy metal.';
  const button = actionButton(on ? 'Wyłącz ramę' : 'Włącz ramę', () => {
    toggleMetal();
    renderLook();
    get('metal-toggle').focus();
  }, '');
  button.id = 'metal-toggle';
  return [element('h3', 'Rama karty postaci'),
    element('p', `Metal ramy zależy od średniego poziomu skilli. Teraz to ${metal.name}, od średniej ${metal.level}.${next}`, 'sheet-lead'), button];
}
