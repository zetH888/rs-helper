'use strict';

// Obliczenia dla Wyprawy i karty umiejętności: etap postaci, tempo, Quest Cape i przyrosty.
// Wszystko jest liczone w przeglądarce z odczytu gracza i z historii, którą już mamy.

const difficultyNames = new Map([
  [0, 'Novice'], [1, 'Intermediate'], [2, 'Experienced'], [3, 'Master'], [4, 'Grandmaster'], [250, 'Special'],
]);
const difficultyRank = difficulty => difficulty === 250 ? 5 : finite(difficulty) ? difficulty : 9;
const longDate = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', year: 'numeric' });
const warsawDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short' });
const warsawTime = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const maxXP = 200_000_000;

const levelXP = (name, level) => (name === 'Invention' ? inventionXP : standardXP)[level - 1];
const levelCap = name => name === 'Invention' ? 150 : 120;
// Następny ważny próg umiejętności: 99, a dalej jej prawdziwy limit.
const milestoneLevel = (name, xp) => virtualLevel(name, xp) >= capeLevel ? skillCap(name) : capeLevel;

// Etap postaci decyduje o tonie rad: świeża, w drodze albo zmaksowana.
function playerTier(player, skills) {
  if (skills.length && skills.every(hasCape)) return 'maxed';
  const total = completeTotal(player.current.levels);
  const qp = player.snapshot.playerData.qp;
  if ((finite(total) && total < 500) || (finite(qp) && qp < 15 && !(total >= 900))) return 'fresh';
  return 'mid';
}

/* ---------- Przyrosty ---------- */

// Odczyt bazowy dla okresu: 0 = od północy (czas polski), 7 i 30 = dni wstecz.
// partial mówi, że historia zaczyna się później niż początek okresu.
function gainBase(player, days) {
  const now = Date.parse(player.current.at);
  const rows = player.readings.filter(row => Date.parse(row.at) < now && Object.keys(row.skills ?? {}).length);
  if (!rows.length) return null;
  if (days === 0) {
    const today = warsawDay.format(now);
    const base = rows.filter(row => warsawDay.format(Date.parse(row.at)) < today).at(-1);
    // Odczyt sprzed kilku dni zaliczyłby do dzisiejszego dnia całe XP z przerwy.
    return base && warsawDay.format(Date.parse(base.at)) === warsawDay.format(now - dayMs) ? { row: base, partial: false } : null;
  }
  const target = now - days * dayMs;
  const base = rows.find(row => Date.parse(row.at) >= target - dayMs / 4) ?? null;
  if (!base) return null;
  return { row: base, partial: Date.parse(base.at) > target + dayMs / 2 };
}

function skillGains(player, skills, days) {
  const base = gainBase(player, days);
  if (!base) return { base: null, gains: new Map() };
  const gains = new Map();
  for (const { name } of skills) {
    const now = player.current.skills[name];
    const then = base.row.skills[name];
    if (!finite(now) || !finite(then)) continue;
    gains.set(name, {
      xp: Math.max(0, Math.floor(now) - Math.floor(then)),
      levels: Math.max(0, (virtualLevel(name, now) ?? 0) - (virtualLevel(name, then) ?? 0)),
    });
  }
  return { base, gains };
}

/* ---------- Poziom docelowy i tempo ---------- */

const goalKey = name => 'rs-helper:goal:' + nickKey(name);

// Cel zapisany przed Wyprawami; expeditions.js zamienia go na wyprawę po poziom.
function loadGoal(name) {
  try {
    const saved = JSON.parse(localStorage.getItem(goalKey(name)));
    if (skillNames.includes(saved?.skill) && Number.isInteger(saved.level)) return saved;
  } catch { /* Bez zapisu nie ma czego przenosić. */ }
  return null;
}

// Domyślny cel: najbliższe 99 albo prawdziwy limit powyżej 99, a przy niskich poziomach najbliższa okrągła dziesiątka.
function defaultGoal(skills) {
  const open = skills.filter(skill => !isMaxed(skill) && finite(skill.xp));
  if (!open.length) {
    const below = skills.filter(skill => finite(skill.xp) && skill.xp < maxXP).sort((a, b) => b.xp - a.xp)[0];
    return below ? { skill: below.name, level: 0 } : null;
  }
  const best = open.map(skill => ({ skill, remaining: levelXP(skill.name, milestoneLevel(skill.name, skill.xp)) - skill.xp }))
    .sort((a, b) => a.remaining - b.remaining)[0].skill;
  const level = virtualLevel(best.name, best.xp);
  return { skill: best.name, level: level >= 70 ? milestoneLevel(best.name, best.xp) : Math.floor(level / 10) * 10 + 10 };
}

// level 0 oznacza 200m XP, czyli koniec umiejętności.
const goalTarget = goal => goal.level ? levelXP(goal.skill, goal.level) : maxXP;
const goalName = goal => goal.level ? `${goal.skill} ${goal.level}` : `${goal.skill} 200m XP`;

// Tempo z ostatnich 14 dni historii. Mniej niż 2 dni odczytów to za mało na uczciwą prognozę.
function skillPace(player, skill) {
  const now = Date.parse(player.current.at);
  const current = player.current.skills[skill];
  const rows = player.readings.filter(row => finite(row.skills?.[skill]) && Date.parse(row.at) < now);
  if (!finite(current) || !rows.length) return { state: 'none' };
  const base = rows.filter(row => Date.parse(row.at) <= now - 14 * dayMs).at(-1) ?? rows[0];
  const days = (now - Date.parse(base.at)) / dayMs;
  if (days < 2) return { state: 'short', since: Date.parse(rows[0].at) };
  const perDay = (current - base.skills[skill]) / days;
  return { state: perDay > 0 ? 'ok' : 'idle', perDay, days, since: Date.parse(base.at) };
}

function goalForecast(player, goal) {
  const xp = player.current.skills[goal.skill];
  const target = goalTarget(goal);
  const remaining = Math.max(0, target - (xp ?? 0));
  const pace = skillPace(player, goal.skill);
  const eta = pace.state === 'ok' && remaining > 0 ? Date.parse(player.current.at) + remaining / pace.perDay * dayMs : null;
  const startXP = goal.level ? levelXP(goal.skill, Math.max(1, Math.min(goal.level - 1, virtualLevel(goal.skill, xp) ?? 1))) : 0;
  return { xp, target, remaining, pace, eta, fraction: target > startXP ? (xp - startXP) / (target - startXP) : 1 };
}

/* ---------- Szlak do Quest Cape ---------- */

function questCape(player) {
  const quests = [...player.quests].map(([id, quest]) => ({ ...quest, id }));
  const { qp, qp_max: max } = player.snapshot.playerData;
  // Quest Cape wymaga wszystkich questów, także tych za 0 QP. Podquesty liczy się razem z ich questem głównym.
  const left = quests.filter(quest => quest.status !== 'COMPLETED' && questKind(quest.title) === 'quest');
  const missingQP = finite(qp) && finite(max) ? Math.max(0, max - qp) : null;
  return { quests, qp, max, missingQP, left, done: quests.length > 0 && !left.length && !missingQP };
}

// Następne kroki: gotowe do startu, najpierw te, które otwierają najwięcej dalszych questów.
// Świeża postać dostaje najłatwiejsze, a darmowe przed płatnymi.
function questSteps(player, unlocks, tier, count = 3) {
  const ready = [...player.quests].map(([id, quest]) => ({ ...quest, id, unlocks: unlocks?.get(id) ?? null }))
    .filter(quest => readyToStart(quest) && countsForQuestCape(quest));
  const byEase = (a, b) => difficultyRank(a.difficulty) - difficultyRank(b.difficulty) ||
    Number(Boolean(a.members)) - Number(Boolean(b.members)) || (b.qp ?? 0) - (a.qp ?? 0);
  const byUnlocks = (a, b) => (b.unlocks ?? 0) - (a.unlocks ?? 0) || byEase(a, b);
  // Graczowi F2P polecamy questy, które naprawdę może zacząć; gdy takich nie ma, zostają wszystkie.
  const free = isFreeAccount(player) ? ready.filter(quest => quest.members === false) : [];
  return (free.length ? free : ready).sort(tier === 'fresh' ? byEase : byUnlocks).slice(0, count);
}

/* ---------- Wspólne elementy ---------- */

const questJump = quest => () => openQuestCard(quest.id);

const smoothScroll = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

function actionButton(text, onClick, className = 'insight-link') {
  const button = element('button', text, className);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

function difficultyBadge(difficulty) {
  const name = difficultyNames.get(difficulty);
  if (!name) return null;
  const badge = element('span', name, 'quest-difficulty');
  badge.dataset.difficulty = difficultyRank(difficulty);
  return badge;
}

function unlockBadge(count) {
  if (!count) return null;
  const badge = element('span', `odblokowuje ${number.format(count)}`, 'quest-unlocks');
  badge.title = `${plural(count, ['nieukończony quest wymaga', 'nieukończone questy wymagają', 'nieukończonych questów wymaga'])} tego questa, bezpośrednio lub przez inne questy.`;
  return badge;
}

/* ---------- Tabela przyrostów ---------- */

const gainPeriods = [[0, 'Dziś'], [7, '7 dni'], [30, '30 dni']];
let gainSort = 7;

function renderGainTable(player, skills) {
  const container = get('skill-gains');
  // „Dziś” pasuje tylko do dzisiejszego odczytu; starszy pokazuje swoją datę.
  const readAt = Date.parse(player.current.at);
  const dayLabel = warsawDay.format(readAt) === warsawDay.format(Date.now()) ? 'Dziś' : shortDate.format(readAt);
  const periods = gainPeriods.map(([days, label]) => ({ days, label: days === 0 ? dayLabel : label, ...skillGains(player, skills, days) }));
  const table = element('table', undefined, 'gain-table');
  const caption = element('caption', 'Zdobyte XP w skillach', 'visually-hidden');
  const head = element('tr');
  const nameHead = element('th', 'Skill');
  nameHead.scope = 'col';
  head.append(nameHead, ...periods.map(({ days, label }) => {
    const cell = element('th');
    cell.scope = 'col';
    const button = actionButton(label, () => { gainSort = days; renderGainTable(player, skills); }, 'gain-sort');
    cell.setAttribute('aria-sort', gainSort === days ? 'descending' : 'none');
    cell.append(button);
    return cell;
  }));
  const thead = element('thead');
  thead.append(head);
  const sorted = periods.find(period => period.days === gainSort);
  const rows = [...skills].sort((a, b) => (sorted.gains.get(b.name)?.xp ?? -1) - (sorted.gains.get(a.name)?.xp ?? -1) || gameSkillOrder.indexOf(a.name) - gameSkillOrder.indexOf(b.name))
    .map(skill => {
      const row = element('tr');
      const name = element('th');
      name.scope = 'row';
      name.append(skillLabel(skill.name));
      row.append(name, ...periods.map(period => {
        const gain = period.gains.get(skill.name);
        const cell = element('td', !period.base ? '—' : gain?.xp ? '+' + formatXP(gain.xp) : '0');
        if (gain?.xp) cell.className = 'positive';
        if (gain?.levels) {
          const levels = element('small', `+${gain.levels} poz.`);
          cell.append(levels);
        }
        if (gain?.xp) cell.title = `+${number.format(gain.xp)} XP`;
        return cell;
      }));
      return row;
    });
  const total = element('tr', undefined, 'gain-total');
  const totalName = element('th', 'Razem');
  totalName.scope = 'row';
  total.append(totalName, ...periods.map(period => {
    const sum = [...period.gains.values()].reduce((value, gain) => value + gain.xp, 0);
    return element('td', period.base ? (sum ? '+' + formatXP(sum) : '0') : '—', sum ? 'positive' : undefined);
  }));
  const body = element('tbody');
  body.append(...rows);
  const foot = element('tfoot');
  foot.append(total);
  table.append(caption, thead, body, foot);
  const notes = periods.map(({ label, base, days }) => {
    if (!base) return `${label}: ${days === 0 ? 'brak odczytu z poprzedniego dnia' : 'brak historii'}`;
    const from = Date.parse(base.row.at);
    return `${label}: od ${warsawTime.format(from)}${base.partial ? ' (historia jest krótsza)' : ''}`;
  });
  const note = element('p', notes.join(' · '), 'footnote gain-note');
  const empty = periods.every(period => !period.base);
  container.replaceChildren(empty
    ? element('p', 'Ta postać nie ma jeszcze historii odczytów, więc przyrosty pojawią się po kolejnych wizytach.', 'footnote')
    : table, ...(empty ? [] : [note]));
}

/* ---------- Spięcie wszystkiego ---------- */

let plannerState = null;

function renderPlanner() {
  if (!plannerState) return;
  const { player, skills } = plannerState;
  const context = { ...plannerState, tier: playerTier(player, skills) };
  renderExpedition(context);
  renderNearLevels(skills);
  renderCapes(context);
  renderGainTable(player, skills);
  renderQuestCapeStrip(context);
}

function renderQuestCapeStrip({ player, unlocks, tier }) {
  const cape = questCape(player);
  const strip = get('quest-cape');
  strip.hidden = !cape.quests.length;
  if (strip.hidden) return;
  const parts = [];
  const title = element('strong', 'Szlak do Quest Cape');
  if (cape.done) parts.push(document.createTextNode(' · komplet questów!'));
  else parts.push(document.createTextNode(` · brakuje ${plural(cape.left.length, ['questa', 'questów', 'questów'])}${cape.missingQP ? ` i ${number.format(cape.missingQP)} QP` : ''}.`));
  const step = questSteps(player, unlocks, tier, 1)[0];
  strip.replaceChildren(title, ...parts);
  if (step) {
    strip.append(document.createTextNode(' Następny krok: '), actionButton(step.title, questJump(step)));
    if (step.unlocks) strip.append(document.createTextNode(` (odblokowuje ${number.format(step.unlocks)})`));
  }
}

function updatePlanner(player, skills) {
  const samePlayer = plannerState && nickKey(plannerState.player.snapshot.playerData.name) === nickKey(player.snapshot.playerData.name);
  plannerState = { player, skills, catalog: samePlayer ? plannerState.catalog : null, unlocks: samePlayer ? plannerState.unlocks : null, catalogFailed: false };
  if (!samePlayer) resetExpedition();
  renderPlanner();
  loadQuestCatalog().then(catalog => {
    if (plannerState?.player !== player) return;
    plannerState.catalog = catalog;
    plannerState.unlocks = questUnlocks(player, catalog);
    questView.setUnlocks(plannerState.unlocks, catalog);
    renderPlanner();
  }).catch(() => {
    // Bez katalogu zostają wyprawy po poziomy i peleryny.
    if (plannerState?.player !== player) return;
    plannerState.catalogFailed = true;
    renderPlanner();
  });
}
