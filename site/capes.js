'use strict';

// Gablota peleryn: najwyżej dwie zdobyte i jedna następna, bez pustych miejsc. Reszta po dotknięciu.
// Kształt rysujemy sami; umiejętność rozpoznaje się po jej ikonie, a nie po samym kolorze.
const masterXP = name => name === 'Invention' ? 80_618_654 : 104_273_167;
const capeColors = {
  Attack: ['#8f1d1d', '#f0c34a'], Constitution: ['#b9b9b9', '#c62f2f'], Mining: ['#4d5a68', '#9fc3d8'], Strength: ['#1f7a3d', '#d8372a'],
  Agility: ['#23307a', '#c9402f'], Smithing: ['#5b5148', '#f0c34a'], Defence: ['#3f5fb5', '#e8e8e8'], Herblore: ['#1f6b35', '#d9c24a'],
  Fishing: ['#5d8fb5', '#f0d890'], Ranged: ['#2d6b2a', '#b98a45'], Thieving: ['#4b2a6b', '#1c1c1c'], Cooking: ['#6a2a5c', '#e0803a'],
  Prayer: ['#e6e2d2', '#c9a83c'], Crafting: ['#7a5a35', '#d8c08a'], Firemaking: ['#c96a1f', '#f2d04a'], Magic: ['#2a2f86', '#9fd0f0'],
  Fletching: ['#1e6262', '#c9a53c'], Woodcutting: ['#3f5a28', '#a9713a'], Runecrafting: ['#b9a45a', '#5c3a86'], Slayer: ['#2a2a2a', '#b3261e'],
  Farming: ['#2f6b2f', '#d9a83c'], Construction: ['#9c8a6a', '#6a3f1f'], Hunter: ['#6b5232', '#c9b08a'], Summoning: ['#35629a', '#a8d8f0'],
  Dungeoneering: ['#3a2a22', '#c98a3a'], Divination: ['#6d5ac0', '#c9f0f0'], Invention: ['#c98a1f', '#3a6a8a'], Archaeology: ['#a8783f', '#4a8a7a'],
  Necromancy: ['#1f5a50', '#7fe0c0'],
};

function capeArt({ skill, icon, colors, next = false }) {
  const [main, trim] = colors ?? capeColors[skill] ?? ['#6b5b45', '#d8c08a'];
  const box = element('span', undefined, 'cape-art');
  if (next) box.dataset.next = '';
  box.setAttribute('aria-hidden', 'true');
  box.style.setProperty('--cape', main);
  box.style.setProperty('--trim', trim);
  // Rysunek jest stały, a kolory pochodzą z tabeli powyżej.
  box.innerHTML = `<svg viewBox="0 0 64 76" width="64" height="76" focusable="false">
    <path class="cape-cloth" d="M20 8h24l5 8 9 52-11-4-7 6-8-5-8 5-7-6-11 4 9-52z"/>
    <path class="cape-shade" d="M24 20l-6 44M40 20l6 44M32 22v45"/>
    <path class="cape-collar" d="M18 6h28l4 10c-10 6-26 6-36 0z"/></svg>`;
  if (skill) box.append(skillLabel(skill));
  else box.append(gameIcon(icon, 24));
  return box;
}

function capeCollection({ player, skills }) {
  const earned = [];
  const next = [];
  const quest = questCape(player);
  const known = skills.filter(skill => finite(skill.xp));
  const missing99 = known.filter(skill => !hasCape(skill));
  const max = { id: 'max', name: 'Max Cape', icon: 'trophy', colors: ['#3a1f1f', '#e8b84a'], note: '99 w każdym skillu' };
  const quests = { id: 'quest', name: 'Quest Cape', icon: 'scroll', colors: ['#c8d8e8', '#3fb8d8'], note: 'wszystkie questy' };
  if (skills.length === skillNames.length && skills.every(hasCape)) earned.push(max);
  else if (known.length === skillNames.length) next.push({ ...max, fraction: (known.length - missing99.length) / known.length, left: `${known.length - missing99.length} z ${known.length} skilli` });
  if (quest.done) earned.push(quests);
  else if (quest.quests.length) {
    const main = quest.quests.filter(item => questKind(item.title) === 'quest').length;
    next.push({ ...quests, fraction: main ? 1 - quest.left.length / main : 0, left: `jeszcze ${plural(quest.left.length, ['quest', 'questy', 'questów'])}` });
  }
  const byXP = [...known].sort((a, b) => b.xp - a.xp);
  for (const skill of byXP.filter(item => item.xp >= masterXP(item.name))) earned.push({ id: `master:${skill.name}`, skill: skill.name, name: `${skill.name}: master cape`, note: `${formatXP(masterXP(skill.name))} XP` });
  for (const skill of byXP.filter(hasCape)) if (skill.xp < masterXP(skill.name)) earned.push({ id: skill.name, skill: skill.name, name: `${skill.name} ${capeLevel}`, note: 'Zdobyta' });
  const road = (skill, target, name, level) => ({ id: name, skill: skill.name, name, level, remaining: target - skill.xp, fraction: skill.xp / target, left: `Brakuje ${formatXP(target - skill.xp)} XP` });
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
  get('cape-row').replaceChildren(...earned.slice(0, 2).map(cape => capeCard(cape)), ...(next ? [capeCard(next, true)] : []));
  get('cape-all').hidden = earned.length <= 2 && !dreams.length;
}

function openCapes() {
  capeSheet ??= createSheet('cape-sheet', 'Zamknij Gablotę');
  const { earned, next, dreams } = capeCollection(capesContext);
  capeSheet.title.textContent = 'Gablota peleryn';
  const nodes = [];
  const list = (cards, soon) => {
    const row = element('ul', undefined, 'cape-list');
    row.append(...cards.map(cape => capeCard(cape, soon)));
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
  const button = get('metal-toggle');
  const metal = metalFor(player.current.levels);
  const on = metal && metalOn();
  button.hidden = !metal;
  if (on) {
    card.dataset.metal = metal.name.toLowerCase().replace(' ', '-');
    card.style.setProperty('--metal-hi', metal.hi);
    card.style.setProperty('--metal-lo', metal.lo);
  } else delete card.dataset.metal;
  if (!metal) return;
  button.setAttribute('aria-pressed', String(Boolean(on)));
  const missing = metal.next ? `${plural(metal.missing, ['poziom', 'poziomy', 'poziomów'])} do ramy ${metal.next.name}` : 'najwyższy metal';
  button.replaceChildren(element('b', metal.name), document.createTextNode(on ? ` · ${missing}` : ' · rama wyłączona'));
  button.title = `Rama z metalu Twojej postaci: średni poziom skilli od ${metal.level}. Kliknij, aby ją ${on ? 'wyłączyć' : 'włączyć'}.`;
  // Przekucie: jednorazowa animacja, gdy od ostatniej wizyty przybył metal.
  const old = before && metalFor(before);
  if (on && old && old.index < metal.index) {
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
