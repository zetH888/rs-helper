'use strict';

// Karta umiejętności: droga do 99 i prawdziwego limitu oraz questy, które ten skill blokuje.
let skillSheet;
let skillCardState = null;

// Progi umiejętności, które coś zmieniają: poziom wymagany przez nieukończone questy.
// only: tego jednego poziomu brakuje do questa, licząc też jego questy poprzedzające.
function skillThresholds(name, player, catalog) {
  const thresholds = new Map();
  for (const [title, { id, record }] of profileTitles(player, catalog)) {
    if (record.status === 'COMPLETED' || !knownStatus(record.status) || ['seasonal', 'removed'].includes(questKind(record.title))) continue;
    const need = missingLevels(catalog.quests[title], player).filter(level => level.name === name);
    if (!need.length) continue;
    const target = Math.max(...need.map(level => level.target));
    const route = questRoute(title, player, catalog);
    if (!thresholds.has(target)) thresholds.set(target, []);
    thresholds.get(target).push({ id, title: record.title, qp: record.qp ?? 0, only: route.levels.size === 1 });
  }
  return [...thresholds].sort(([a], [b]) => a - b)
    .map(([level, quests]) => ({ level, quests: quests.sort((a, b) => b.only - a.only || b.qp - a.qp || alphabet.compare(a.title, b.title)) }));
}

// Co daje poziom: wszystkie questy z progiem nie wyższym niż on.
const questsUpTo = (thresholds, level) => thresholds.filter(row => row.level <= level).flatMap(row => row.quests);

function skillSentence(name, threshold) {
  if (!threshold) return '';
  const only = threshold.quests.find(quest => quest.only);
  if (only) return `${name} ${threshold.level} to jedyny poziom, którego brakuje Ci do ${only.title}.`;
  const count = threshold.quests.length;
  return `${name} ${threshold.level} przybliża Cię do ${count === 1 ? threshold.quests[0].title : `${number.format(count)} questów i miniquestów`}.`;
}

function openSkillCard(name, target = null) {
  if (!profilePlayer) return;
  skillSheet ??= createSheet('skill-sheet', 'Zamknij kartę skilla');
  skillCardState = { name, target, thresholds: [] };
  renderSkillCard();
  openSheet(skillSheet);
  loadQuestCatalog().then(catalog => {
    if (skillCardState?.name !== name) return;
    skillCardState.thresholds = skillThresholds(name, profilePlayer, catalog);
    renderSkillCard();
  }).catch(() => { /* Bez katalogu karta pokazuje samą drogę do 99 i limitu. */ });
}

function skillRoad(name, xp, level) {
  const cap = skillCap(name);
  const past = level >= cap;
  // Po prawdziwym limicie zostają poziomy wirtualne, więc pasek wydłuża się do ostatniego z nich.
  const end = past ? levelCap(name) : cap;
  const progress = levelProgress(name, xp);
  const position = progress ? progress.level + (progress.next ? progress.fraction : 0) : level;
  const road = element('div', undefined, 'skill-road');
  const bar = meter(position / end, 'meter road-meter');
  const marks = [...new Set([capeLevel, cap, end])].map(mark => {
    const tick = element('span', undefined, 'road-mark');
    tick.style.left = `${mark / end * 100}%`;
    if (position >= mark) tick.dataset.done = '';
    const label = mark === capeLevel ? (mark === cap ? 'peleryna i limit' : 'peleryna') : mark === cap ? 'limit' : 'wirtualny';
    tick.append(element('b', String(mark)), element('small', label));
    return tick;
  });
  // 99 i 110 stoją blisko siebie, więc podpis 99 odsuwa się w lewo.
  marks[0].dataset.side = 'left';
  road.append(bar, ...marks);
  return road;
}

function renderSkillCard() {
  const { name, thresholds } = skillCardState;
  const player = profilePlayer;
  const xp = player.current.skills[name];
  const real = player.current.levels[name];
  const { title, body } = skillSheet;
  title.replaceChildren(skillLabel(name), element('span', finite(real) ? number.format(real) : '—', 'sheet-level'));
  if (!finite(xp)) {
    body.replaceChildren(element('p', 'Jagex nie podał XP tego skilla, więc nie da się policzyć drogi.', 'footnote'));
    return;
  }
  const level = finite(real) ? real : virtualLevel(name, xp);
  const virtual = virtualLevel(name, xp);
  const top = levelCap(name);
  const next = Math.min(top, virtual + 1);
  const useful = thresholds[0];
  const parts = [];
  const sentence = (name === 'Invention' && !xp && inventionLock(player.current.levels)) || skillSentence(name, useful);
  if (sentence) parts.push(element('p', sentence, 'skill-sentence'));
  parts.push(skillRoad(name, xp, level));

  const facts = element('dl', undefined, 'skill-facts');
  const fact = (label, value, className) => {
    const box = element('div');
    box.append(element('dt', label), element('dd', value, className));
    facts.append(box);
  };
  fact('XP', number.format(Math.floor(xp)));
  for (const days of [7, 30]) {
    const { base, gains } = skillGains(player, [{ name }], days);
    const gain = gains.get(name);
    if (base && gain) fact(base.partial ? `Od ${shortDate.format(Date.parse(base.row.at))}` : `Ostatnie ${days} dni`, `${gain.xp ? '+' : ''}${formatXP(gain.xp)}`, gain.xp ? 'positive' : undefined);
  }
  if (player.current.ranks[name]) fact('Ranga', '#' + number.format(player.current.ranks[name]));
  parts.push(facts);

  if (virtual < top || xp < maxXP) {
    const finished = virtual >= top;
    const suggested = finished ? 0 : useful?.level ?? (level < capeLevel ? capeLevel : next);
    const target = skillCardState.target === null ? suggested : skillCardState.target;
    const pick = value => {
      skillCardState.target = value;
      renderSkillCard();
      body.querySelector('.skill-steps [aria-pressed=true]')?.focus();
    };
    if (!finished) {
      const steps = element('div', undefined, 'skill-steps');
      steps.setAttribute('role', 'group');
      steps.setAttribute('aria-label', 'Do jakiego poziomu');
      const marks = [...new Set([next, ...thresholds.slice(0, 2).map(row => row.level), capeLevel, skillCap(name)])]
        .filter(value => value > virtual).sort((a, b) => a - b);
      if (target && !marks.includes(target)) marks.push(target);
      steps.append(...marks.sort((a, b) => a - b).map(value => {
        const button = actionButton('', () => pick(value), 'skill-step');
        button.append(element('small', value === next && value !== capeLevel ? 'następny' : questsUpTo(thresholds, value).length && thresholds.some(row => row.level === value) ? 'questy' : value === capeLevel ? 'peleryna' : value === skillCap(name) ? 'limit' : 'wybrany'), element('b', String(value)));
        button.setAttribute('aria-pressed', String(value === target));
        return button;
      }));
      const nudge = element('div', undefined, 'skill-nudge');
      for (const [sign, label, move] of [['−', 'Poziom niżej', -1], ['+', 'Poziom wyżej', 1]]) {
        const button = actionButton(sign, () => {
          skillCardState.target = Math.max(next, Math.min(top, target + move));
          renderSkillCard();
          body.querySelector(`[aria-label="${label}"]`)?.focus();
        }, '');
        button.setAttribute('aria-label', label);
        button.disabled = target + move < next || target + move > top;
        nudge.append(button);
      }
      parts.push(element('h3', 'Co, jeśli wbiję…'), steps, nudge);
    }
    const remaining = goalTarget({ skill: name, level: target }) - xp;
    const outcome = element('div', undefined, 'skill-outcome');
    outcome.setAttribute('aria-live', 'polite');
    outcome.append(element('strong', `${target ? `${name} ${target}` : '200m XP'}: brakuje ${formatXP(Math.max(0, remaining))} XP`));
    const quests = target ? questsUpTo(thresholds, target) : [];
    if (quests.length) {
      const total = quests.length;
      outcome.append(element('p', total === 1 ? 'Przyda się w jednym queście:' : `Przyda się w ${number.format(total)} questach i miniquestach:`));
      const list = element('ul', undefined, 'skill-quests');
      list.append(...quests.slice(0, 5).map(quest => {
        const item = element('li');
        item.append(actionButton(quest.title, () => closeSheet(questJump(quest))));
        if (quest.only) item.append(element('small', 'to ostatni brakujący poziom'));
        return item;
      }));
      if (total > 5) list.append(element('li', `i jeszcze ${number.format(total - 5)}`));
      outcome.append(list);
    }
    parts.push(outcome);
    const save = actionButton(target ? `Ustaw ${target} jako wyprawę` : 'Ustaw 200m XP jako wyprawę', () => {
      startExpedition({ id: 'skill', skill: name, level: target });
      closeSheet(showExpedition);
    }, 'primary');
    parts.push(save);
  } else {
    parts.push(element('p', '200m XP. Wyżej się nie da.', 'skill-sentence'));
  }
  body.replaceChildren(...parts);
}
