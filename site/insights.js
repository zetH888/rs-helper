'use strict';

// Short, concrete conclusions drawn from the profile, shown above the detailed sections.
const maxTarget = name => name === 'Invention' ? inventionXP[119] : standardXP[98];

function insightCard(icon, title, ...content) {
  const card = element('article', undefined, 'insight');
  const heading = element('h3');
  heading.append(gameIcon(icon, 22), document.createTextNode(title));
  card.append(heading, ...content);
  return card;
}

function insightList(rows) {
  const list = element('ul', undefined, 'insight-list');
  list.append(...rows.map(cells => {
    const item = element('li');
    item.append(...cells);
    return item;
  }));
  return list;
}

const insightValue = (text, className = 'insight-value') => element('span', text, className);
const insightNote = text => element('p', text, 'insight-note');

// Kolejność wybrana przez Vicky: skille z co najmniej 75% drogi do następnego poziomu,
// od najwyższego poziomu (przy remisie wyższy procent); resztę miejsc dopełnia najwyższy procent.
// Skille na maksie (99, Invention 120) nie mają już prawdziwych awansów, więc ich tu nie ma.
const nearLevelShare = .75;

function nearestLevels(skills, count = 3) {
  const open = skills.filter(skill => !isMaxed(skill) && finite(skill.xp))
    .map(skill => ({ skill, progress: levelProgress(skill.name, skill.xp) }))
    .filter(({ progress }) => progress?.next);
  const close = open.filter(({ progress }) => progress.fraction >= nearLevelShare)
    .sort((a, b) => b.progress.level - a.progress.level || b.progress.fraction - a.progress.fraction);
  const rest = open.filter(({ progress }) => progress.fraction < nearLevelShare)
    .sort((a, b) => b.progress.fraction - a.progress.fraction || b.progress.level - a.progress.level);
  return [...close, ...rest].slice(0, count);
}

function nextLevelsInsight(skills, player) {
  const near = nearestLevels(skills);
  if (!near.length) return nearest200mInsight(skills, player);
  return insightCard('target', 'Najbliższe awanse', insightList(near.map(({ skill, progress }) => {
    const share = insightValue(`${Math.floor(progress.fraction * 100)}%`, 'insight-target');
    share.title = `${formatXP(progress.remaining)} XP do poziomu ${progress.next}`;
    return [skillLabel(skill.name), insightValue(`${progress.level} → ${progress.next}`, 'insight-target'), share, insightValue(`${formatXP(progress.remaining)} XP`)];
  })), insightNote('Najpierw skille z co najmniej 75% drogi do następnego poziomu, od najwyższego poziomu.'));
}

function weekInsight(player, skills) {
  const now = Date.parse(player.current.at);
  const base = player.readings.find(row => Date.parse(row.at) >= now - 7 * dayMs && Object.keys(row.skills ?? {}).length);
  if (!base || Date.parse(base.at) >= now) {
    // Bez historii lepiej pokazać, czym gracz może się pochwalić już dziś: rangi z HiScores.
    return rankInsight(player, skills) ?? insightCard('chart', 'Ostatnie 7 dni', insightNote('Za mało zapisanych odczytów, by policzyć przyrosty.'));
  }
  const gains = skills.map(skill => ({ name: skill.name, gain: (player.current.skills[skill.name] ?? 0) - (base.skills[skill.name] ?? Infinity) }))
    .filter(({ gain }) => Number.isFinite(gain) && gain >= 1)
    .sort((a, b) => b.gain - a.gain);
  const total = gains.reduce((sum, { gain }) => sum + gain, 0);
  const days = new Set();
  const rows = player.readings.filter(row => Date.parse(row.at) >= Date.parse(base.at) && finite(row.total));
  rows.forEach((row, i) => {
    if (i && row.total > rows[i - 1].total) days.add(new Date(row.at).toISOString().slice(0, 10));
  });
  if (!gains.length) {
    return insightCard('chart', 'Ostatnie 7 dni', insightValue('0 XP', 'insight-headline'), insightNote('Brak zdobytego XP od ' + shortDate.format(Date.parse(base.at)) + '.'));
  }
  return insightCard('chart', 'Ostatnie 7 dni',
    insightValue(`+${formatXP(total)} XP`, 'insight-headline positive'),
    insightList(gains.slice(0, 3).map(({ name, gain }) => [skillLabel(name), insightValue(`+${formatXP(gain)}`, 'insight-value positive')])),
    insightNote(`XP zdobywane w ${days.size} z 7 dni · ${gains.length} umiejętności z przyrostem.`));
}

function maxInsight(skills, player) {
  const maxed = skills.filter(isMaxed).length;
  if (skills.length && maxed === skills.length) return capeOf200mInsight(skills, player);
  const missing = skills.filter(skill => !isMaxed(skill) && finite(skill.xp))
    .map(skill => ({ name: skill.name, remaining: Math.max(0, maxTarget(skill.name) - skill.xp) }))
    .sort((a, b) => a.remaining - b.remaining);
  const total = missing.reduce((sum, { remaining }) => sum + remaining, 0);
  const bar = meter(skills.length ? maxed / skills.length : 0, 'meter insight-meter');
  // Invention kończy się na 120, więc karta mówi o maksie, a nie o samym 99.
  return insightCard('trophy', 'Droga do maksa',
    insightValue(`${maxed} / ${skills.length}`, 'insight-headline'), bar,
    insightList(missing.slice(0, 3).map(({ name, remaining }) => [
      skillLabel(name), insightValue(`${formatXP(remaining)} XP`),
    ])),
    insightNote(missing.length
      ? `Maks to 99, a w Invention 120. Do maksa we wszystkich umiejętnościach brakuje ${formatXP(total)} XP.`
      : 'Wszystkie umiejętności są na maksie: 99, a Invention 120.'));
}

// Dla zmaksowanych: kolejny cel to 200m XP w każdej umiejętności.
const fullXP = 200_000_000;

function nearest200mInsight(skills, player) {
  const open = skills.filter(skill => finite(skill.xp) && skill.xp < fullXP)
    .sort((a, b) => b.xp - a.xp || alphabet.compare(a.name, b.name)).slice(0, 3);
  if (!open.length) return minigameInsight(player) ?? insightCard('trophy', 'Komplet 200m XP',
    insightValue(`${skills.length} / ${skills.length}`, 'insight-headline positive'), insightNote('Każda umiejętność ma 200m XP.'));
  return insightCard('target', 'Najbliżej 200m XP', insightList(open.map(skill => {
    const share = insightValue(`${Math.floor(skill.xp / fullXP * 100)}%`, 'insight-target');
    return [skillLabel(skill.name), share, insightValue(`${formatXP(fullXP - skill.xp)} XP`)];
  })), insightNote('Wszystkie poziomy są na maksie, więc liczymy drogę do limitu 200m XP.'));
}

function capeOf200mInsight(skills, player) {
  const done = skills.filter(skill => finite(skill.xp) && skill.xp >= fullXP).length;
  const left = skills.reduce((sum, skill) => sum + (finite(skill.xp) ? Math.max(0, fullXP - skill.xp) : 0), 0);
  if (!left) {
    // Komplet 200m pokazuje już karta celu, więc tu lepiej pochwalić się miejscami w minigrach.
    const best = playedActivities(player?.current.hiscores).filter(item => item.rank).sort((a, b) => a.rank - b.rank).slice(0, 3);
    if (best.length) {
      return insightCard('trophy', 'Najlepsze minigry', insightList(best.map(item =>
        [element('span', activityName(item)), insightValue(`#${number.format(item.rank)}`)])),
      insightNote('Najwyższe miejsca w rankingach minigier i aktywności.'));
    }
  }
  return insightCard('trophy', 'Droga do 200m', insightValue(`${done} / ${skills.length}`, 'insight-headline'),
    meter(skills.length ? done / skills.length : 0, 'meter insight-meter'),
    insightNote(left ? `Maks zdobyty we wszystkim. Do 200m XP w każdej umiejętności brakuje ${formatXP(left)} XP.`
      : 'Maks i 200m XP we wszystkich umiejętnościach.'));
}

// Najlepsze miejsca w HiScores; null, gdy Worker nie podał rang (starsza wersja).
function rankInsight(player, skills) {
  const ranked = skills.filter(skill => skill.rank).sort((a, b) => a.rank - b.rank);
  const overall = player.current.hiscores?.overall?.rank;
  if (!ranked.length && !overall) return null;
  return insightCard('trophy', 'Najlepsze rangi',
    overall ? insightValue(`#${number.format(overall)}`, 'insight-headline') : insightNote('Bez rangi ogólnej.'),
    insightList(ranked.slice(0, 3).map(skill => [skillLabel(skill.name), insightValue(`#${number.format(skill.rank)}`)])),
    insightNote(overall ? 'Miejsce w ogólnym rankingu HiScores i trzy najwyższe rangi w umiejętnościach.' : 'Trzy najwyższe rangi w umiejętnościach.'));
}

// Gdy XP się skończyło, chwalimy się minigrami: RuneScore i skrzynki wskazówek.
function minigameInsight(player) {
  const activities = player?.current.hiscores?.activities ?? [];
  const score = activities.find(item => item.id === runeScoreId);
  const clues = activities.filter(item => clueIds.includes(item.id));
  const clueTotal = clues.reduce((sum, item) => sum + item.score, 0);
  if (!score?.score && !clueTotal) return null;
  const rows = [];
  if (score?.score) rows.push([element('span', 'RuneScore'), insightValue(number.format(score.score)), insightValue(rankText(score.rank), 'insight-target')]);
  if (clueTotal) rows.push([element('span', 'Skrzynki wskazówek'), insightValue(number.format(clueTotal))]);
  const card = insightCard('trophy', 'Minigry', insightList(rows), insightNote('Szczegóły w sekcji Minigry i osiągnięcia.'));
  return card;
}
