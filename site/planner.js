'use strict';

// Etap 2: Przewodnik, szlak do Quest Cape, cel z przewidywaną datą i przyrosty umiejętności.
// Wszystko jest liczone w przeglądarce z odczytu gracza i z historii, którą już mamy.

const difficultyNames = new Map([
  [0, 'Nowicjusz'], [1, 'Średni'], [2, 'Doświadczony'], [3, 'Mistrz'], [4, 'Arcymistrz'], [250, 'Specjalny'],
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
    return base ? { row: base, partial: false } : null;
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

/* ---------- Cel z datą ---------- */

const goalKey = name => 'rs-helper:goal:' + nickKey(name);

function loadGoal(name) {
  try {
    const saved = JSON.parse(localStorage.getItem(goalKey(name)));
    if (skillNames.includes(saved?.skill) && Number.isInteger(saved.level)) return saved;
  } catch { /* Bez zapisu zostaje cel domyślny. */ }
  return null;
}

function saveGoal(name, goal) {
  try {
    if (goal) localStorage.setItem(goalKey(name), JSON.stringify(goal));
    else localStorage.removeItem(goalKey(name));
  } catch { /* Cel działa do końca wizyty. */ }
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
  return ready.sort(tier === 'fresh' ? byEase : byUnlocks).slice(0, count);
}

/* ---------- Wspólne elementy ---------- */

// Quest otwiera się od razu ze szczegółami, a fokus przechodzi na niego, więc klawiatura i czytnik nie gubią miejsca.
const questJump = quest => () => questView.show(quest.id);

const smoothScroll = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

function showGoal() {
  const card = get('goal-card');
  if (!card) return;
  card.scrollIntoView({ behavior: smoothScroll(), block: 'center' });
  card.querySelector('.goal-toggle')?.focus({ preventScroll: true });
}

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

/* ---------- Przewodnik ---------- */

function guideTips({ player, skills, tier, unlocks, goal, forecast }) {
  const tips = [];
  const name = player.snapshot.playerData.name;
  const steps = questSteps(player, unlocks, tier, 1);
  const started = [...player.quests].map(([id, quest]) => ({ ...quest, id }))
    .filter(quest => quest.status === 'STARTED' && countsForQuestCape(quest))
    .sort((a, b) => difficultyRank(a.difficulty) - difficultyRank(b.difficulty));
  const week = skillGains(player, skills, 7);
  const weekTotal = [...week.gains.values()].reduce((sum, gain) => sum + gain.xp, 0);
  const quest = steps[0];
  const questTip = () => {
    if (!quest) return null;
    const parts = [difficultyNames.get(quest.difficulty)?.toLowerCase(), quest.members === false ? 'darmowy' : null, quest.qp ? `${quest.qp} QP` : null].filter(Boolean);
    const text = tier === 'fresh'
      ? `Masz wszystko, czego trzeba do questa ${quest.title} (${parts.join(', ')}). To dobry pierwszy krok.`
      : quest.unlocks
      ? `${quest.title} czeka gotowy do startu i otwiera drogę do ${quest.unlocks === 1 ? 'jeszcze jednego questa' : plural(quest.unlocks, ['kolejnego questa', 'kolejnych questów', 'kolejnych questów'])}.`
      : `Możesz od razu zacząć ${quest.title} (${parts.join(', ')}).`;
    return { text, action: ['Pokaż quest', questJump(quest)] };
  };

  if (tier === 'fresh') {
    tips.push(questTip());
    const milestones = [10, 20, 30, 40, 50];
    const near = skills.filter(skill => finite(skill.xp) && virtualLevel(skill.name, skill.xp) < 50)
      .map(skill => {
        const next = milestones.find(level => level > virtualLevel(skill.name, skill.xp));
        return { skill, next, remaining: levelXP(skill.name, next) - skill.xp };
      }).sort((a, b) => a.remaining - b.remaining)[0];
    if (near) tips.push({ text: `Do ${near.next} poziomu ${near.skill.name} brakuje tylko ${formatXP(near.remaining)} XP. Pierwsze progi wpadają szybko.` });
    if (started[0]) tips.push({ text: `Quest ${started[0].title} jest już rozpoczęty. Warto go dokończyć.`, action: ['Pokaż quest', questJump(started[0])] });
    else tips.push({ text: 'Ustaw sobie cel w karcie „Cel”. Gdy uzbiera się historia, podam przewidywaną datę.', action: ['Pokaż cel', showGoal] });
  } else if (tier === 'maxed') {
    const cape = questCape(player);
    tips.push({ text: cape.done
      ? 'Masz 99 we wszystkich umiejętnościach i wszystkie questy. Max Cape i Quest Cape są Twoje.'
      : 'Masz 99 we wszystkich umiejętnościach, więc Max Cape jest Twoja.' +
        (cape.left.length ? ` Do Quest Cape brakuje jeszcze ${plural(cape.left.length, ['questa', 'questów', 'questów'])}.` : '') });
    const near200 = skills.filter(skill => finite(skill.xp) && skill.xp < maxXP).sort((a, b) => b.xp - a.xp)[0];
    if (near200) tips.push({ text: `Najbliżej 200m XP jest ${near200.name}: brakuje ${formatXP(maxXP - near200.xp)} XP.` });
    tips.push(questTip());
  } else {
    if (goal && forecast) {
      if (forecast.remaining <= 0) {
        tips.push({ text: `Cel ${goalName(goal)} osiągnięty. Czas wybrać następny.`, action: ['Zmień cel', () => openGoalEditor()] });
      } else if (forecast.eta) {
        tips.push({ text: `${goalName(goal)}: przy obecnym tempie około ${longDate.format(forecast.eta)}. Brakuje ${formatXP(forecast.remaining)} XP.`, action: ['Pokaż cel', showGoal] });
      } else {
        tips.push({ text: `Do ${goalName(goal)} brakuje ${formatXP(forecast.remaining)} XP.` });
      }
    }
    tips.push(questTip() ?? (started[0] ? { text: `Dokończ ${started[0].title}, bo jest już rozpoczęty.`, action: ['Pokaż quest', questJump(started[0])] } : null));
    if (week.base && !week.base.partial && weekTotal === 0) {
      tips.push({ text: `Od ${shortDate.format(Date.parse(week.base.row.at))} postać ${name} nie zdobyła XP. Krótka sesja wystarczy, żeby wykres znów ruszył.` });
    } else {
      // Ta sama kolejność co w karcie „Najbliższe awanse”, ale tylko skill naprawdę blisko awansu.
      const close = nearestLevels(skills, 1).find(({ progress }) => progress.fraction >= nearLevelShare);
      if (close) tips.push({ text: `${close.skill.name} ${close.progress.level} ma już ${Math.floor(close.progress.fraction * 100)}% drogi do poziomu ${close.progress.next}. Brakuje ${formatXP(close.progress.remaining)} XP.` });
    }
  }
  return tips.filter(Boolean).slice(0, 3);
}

const guideGreeting = { fresh: 'Witaj w Gielinorze! Oto od czego zacząć.', mid: 'Dobrze znów Cię widzieć. Oto co warto zrobić teraz.', maxed: 'Niewiele zostało do zdobycia, ale coś jeszcze jest.' };

function renderGuide(context) {
  const tips = guideTips(context);
  const panel = get('guide');
  panel.hidden = !tips.length;
  get('guide-greeting').textContent = guideGreeting[context.tier];
  get('guide-tips').replaceChildren(...tips.map(tip => {
    const item = element('li');
    item.append(element('p', tip.text));
    if (tip.action) item.append(actionButton(tip.action[0], tip.action[1], 'guide-action'));
    return item;
  }));
}

/* ---------- Karta celu ---------- */

let goalEditorOpener = () => {};
// Edytor celu zostaje otwarty, gdy karta rysuje się od nowa (np. po odświeżeniu danych w tle).
let goalEditing = false;
const focusGoalToggle = () => get('goal-card')?.querySelector('.goal-toggle')?.focus();
function openGoalEditor() { goalEditorOpener(); }

function goalCard(context, onChange) {
  const { player, skills, goal, forecast } = context;
  const card = insightCard('target', 'Cel');
  card.id = 'goal-card';
  if (!goal) {
    const complete = skills.length && skills.every(skill => finite(skill.xp) && skill.xp >= maxXP);
    if (complete) {
      card.append(insightValue('Komplet 200m XP', 'insight-headline positive'),
        insightNote('Każda umiejętność ma 200m XP, więcej się nie da. Zostają rangi, minigry i questy.'));
    } else {
      card.append(insightNote('Brak danych XP, z których dałoby się wybrać cel.'));
    }
    return card;
  }
  const { remaining, pace, eta } = forecast;
  const headline = element('div', undefined, 'goal-head');
  headline.append(skillLabel(goal.skill), insightValue(goal.level ? `→ ${goal.level}` : '→ 200m XP', 'insight-target'));
  card.append(headline, meter(remaining > 0 ? forecast.fraction : 1, 'meter insight-meter'));
  if (remaining <= 0) {
    card.append(insightValue('Cel osiągnięty!', 'insight-headline positive'));
  } else {
    card.append(insightValue(eta ? `ok. ${longDate.format(eta)}` : `${formatXP(remaining)} XP`, 'insight-headline'));
    const facts = [];
    if (eta) facts.push(`Brakuje ${formatXP(remaining)} XP.`);
    if (pace.state === 'ok') facts.push(`Tempo: ${formatXP(pace.perDay)} XP dziennie z ostatnich ${Math.round(pace.days)} dni. Data zakłada, że tak zostanie.`);
    else if (pace.state === 'idle') facts.push(`Od ${shortDate.format(pace.since)} brak przyrostu w ${goal.skill}, więc nie da się przewidzieć daty.`);
    else if (pace.state === 'short') facts.push(`Historia zaczyna się ${shortDate.format(pace.since)}. Datę podam, gdy zbiorą się co najmniej 2 dni odczytów.`);
    else facts.push('Brak historii XP tej postaci, więc nie da się jeszcze przewidzieć daty.');
    if (pace.state !== 'ok' && !player.snapshot.archiveHistory?.length) facts.push('Ta postać nie jest śledzona automatycznie. Odczyty zbierają się podczas Twoich wizyt.');
    card.append(insightNote(facts.join(' ')));
  }

  const editor = element('form', undefined, 'goal-editor');
  editor.setAttribute('aria-label', 'Zmień cel');
  editor.hidden = !goalEditing;
  const select = element('select');
  select.id = 'goal-skill';
  select.append(...[...skills].sort((a, b) => alphabet.compare(a.name, b.name)).map(skill => {
    const option = element('option', skill.name);
    option.value = skill.name;
    option.selected = skill.name === goal.skill;
    return option;
  }));
  const level = element('input');
  level.type = 'number';
  level.id = 'goal-level';
  level.inputMode = 'numeric';
  level.min = 2;
  const suggested = () => milestoneLevel(select.value, player.current.skills[select.value]);
  const syncLimits = () => {
    level.max = levelCap(select.value);
    level.placeholder = String(suggested());
  };
  syncLimits();
  level.value = goal.level || '';
  select.addEventListener('change', syncLimits);
  const skillField = element('label', 'Umiejętność');
  skillField.append(select);
  const levelField = element('label', 'Poziom');
  levelField.append(level);
  const save = element('button', 'Zapisz cel');
  save.type = 'submit';
  const reset = actionButton('Cel domyślny', () => {
    saveGoal(player.snapshot.playerData.name, null);
    goalEditing = false;
    onChange();
    focusGoalToggle();
  });
  const fields = element('div', undefined, 'goal-fields');
  fields.append(skillField, levelField);
  const buttons = element('div', undefined, 'goal-buttons');
  buttons.append(save, reset);
  editor.append(fields, buttons);
  editor.addEventListener('submit', event => {
    event.preventDefault();
    const value = Number(level.value || suggested());
    const target = Math.max(2, Math.min(levelCap(select.value), Math.round(value)));
    saveGoal(player.snapshot.playerData.name, { skill: select.value, level: target });
    goalEditing = false;
    onChange();
    focusGoalToggle();
  });
  const toggle = actionButton('Zmień cel', () => {
    editor.hidden = !editor.hidden;
    goalEditing = !editor.hidden;
    toggle.setAttribute('aria-expanded', String(!editor.hidden));
    if (!editor.hidden) select.focus();
  }, 'insight-link goal-toggle');
  toggle.setAttribute('aria-expanded', String(goalEditing));
  toggle.setAttribute('aria-controls', 'goal-editor');
  editor.id = 'goal-editor';
  goalEditorOpener = () => {
    card.scrollIntoView({ block: 'center' });
    if (editor.hidden) toggle.click();
  };
  card.append(toggle, editor);
  return card;
}

/* ---------- Karta szlaku do Quest Cape ---------- */

function questCapeCard({ player, unlocks, tier }) {
  const cape = questCape(player);
  const card = insightCard('scroll', 'Szlak do Quest Cape');
  if (!cape.quests.length) {
    card.append(insightNote('Brak danych o questach tej postaci.'));
    return card;
  }
  if (cape.done) {
    card.append(insightValue('Komplet questów!', 'insight-headline positive'), insightNote('Wszystkie questy ukończone. Peleryna jest Twoja.'));
    return card;
  }
  card.append(insightValue(cape.missingQP ? `${number.format(cape.missingQP)} QP do celu`
    : plural(cape.left.length, ['quest do celu', 'questy do celu', 'questów do celu']), 'insight-headline'));
  if (finite(cape.qp) && cape.max) card.append(meter(cape.qp / cape.max, 'meter insight-meter'));
  const steps = questSteps(player, unlocks, tier);
  if (steps.length) {
    card.append(element('p', 'Następny krok', 'insight-sub'));
    card.append(insightList(steps.map(quest => {
      const tags = element('span', undefined, 'insight-tags');
      // Świeża postać wybiera po trudności, reszta po tym, ile quest otwiera.
      const badge = tier === 'fresh' || !quest.unlocks ? difficultyBadge(quest.difficulty) : unlockBadge(quest.unlocks);
      if (badge) tags.append(badge);
      return [actionButton(quest.title, questJump(quest)), tags];
    })));
  }
  card.append(insightNote(`Do ukończenia: ${plural(cape.left.length, ['quest', 'questy', 'questów'])}, także te za 0 QP. ` +
    (unlocks ? (tier === 'fresh' ? 'Kolejność: od najłatwiejszych.' : 'Kolejność: najpierw te, które otwierają najwięcej dalszych questów.') : 'Wczytuję mapę powiązań questów…')));
  return card;
}

/* ---------- Pierwsze progi (świeża postać) ---------- */

function firstMilestonesCard(skills) {
  const steps = [10, 20, 30, 40, 50, 60, 70, 80, 90, 99];
  const near = skills.filter(skill => finite(skill.xp) && virtualLevel(skill.name, skill.xp) < 99)
    .map(skill => {
      const next = steps.find(level => level > virtualLevel(skill.name, skill.xp));
      return { skill, next, remaining: levelXP(skill.name, next) - skill.xp };
    }).sort((a, b) => a.remaining - b.remaining).slice(0, 3);
  return insightCard('trophy', 'Pierwsze progi',
    insightList(near.map(({ skill, next, remaining }) => [skillLabel(skill.name), insightValue(`→ ${next}`, 'insight-target'), insightValue(`${formatXP(remaining)} XP`)])),
    insightNote('Najbliższe okrągłe poziomy. Każda dziesiątka otwiera nowe questy, przedmioty i miejsca.'));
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
  const caption = element('caption', 'Zdobyte XP w umiejętnościach', 'visually-hidden');
  const head = element('tr');
  const nameHead = element('th', 'Umiejętność');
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
    if (!base) return `${label}: ${days === 0 ? 'brak odczytu sprzed północy' : 'brak historii'}`;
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
let plannerUnlocks = null;

function renderPlanner() {
  if (!plannerState) return;
  const { player, skills } = plannerState;
  const tier = playerTier(player, skills);
  const name = player.snapshot.playerData.name;
  const goal = loadGoal(name) ?? defaultGoal(skills);
  const forecast = goal ? goalForecast(player, goal) : null;
  const context = { player, skills, tier, unlocks: plannerUnlocks, goal, forecast };
  renderGuide(context);
  get('insights').hidden = !skills.length;
  get('insight-grid').replaceChildren(
    goalCard(context, renderPlanner), nextLevelsInsight(skills, player), weekInsight(player, skills), questCapeCard(context), tier === 'fresh' ? firstMilestonesCard(skills) : maxInsight(skills, player));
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
  plannerState = { player, skills };
  if (!samePlayer) {
    plannerUnlocks = null;
    goalEditing = false;
  }
  renderPlanner();
  loadQuestCatalog().then(catalog => {
    if (plannerState?.player !== player) return;
    plannerUnlocks = questUnlocks(player, catalog);
    questView.setUnlocks(plannerUnlocks);
    renderPlanner();
  }).catch(() => { /* Bez katalogu kolejność opiera się na trudności. */ });
}
