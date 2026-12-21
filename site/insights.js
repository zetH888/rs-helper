'use strict';

// Short, concrete conclusions drawn from the profile, shown above the detailed sections.
const maxTarget = name => name === 'Invention' ? inventionXP[119] : standardXP[98];

function insightCard(icon, title, ...content) {
  const card = element('article', undefined, 'insight');
  const heading = element('h3');
  heading.append(pixelIcon(icon, 22), document.createTextNode(title));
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

function nextLevelsInsight(skills) {
  const near = skills.map(skill => ({ skill, progress: levelProgress(skill.name, skill.xp) }))
    .filter(({ progress }) => progress?.next)
    .sort((a, b) => a.progress.remaining - b.progress.remaining)
    .slice(0, 3);
  if (!near.length) return insightCard('target', 'Najbliższe awanse', insightNote('Brak danych o XP umiejętności.'));
  return insightCard('target', 'Najbliższe awanse', insightList(near.map(({ skill, progress }) => [
    skillLabel(skill.name),
    insightValue(`→ ${progress.next}`, 'insight-target'),
    insightValue(`${formatXP(progress.remaining)} XP`),
  ])), insightNote('Najmniej brakującego XP do kolejnego poziomu.'));
}

function weekInsight(player, skills) {
  const now = Date.parse(player.current.at);
  const base = player.readings.find(row => Date.parse(row.at) >= now - 7 * dayMs && Object.keys(row.skills ?? {}).length);
  if (!base || Date.parse(base.at) >= now) {
    return insightCard('chart', 'Ostatnie 7 dni', insightNote('Za mało zapisanych odczytów, by policzyć przyrosty.'));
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

function maxInsight(skills) {
  const maxed = skills.filter(isMaxed).length;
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

function questInsight(player) {
  const quests = [...player.quests.values()];
  const ready = quests.filter(quest => quest.status === 'NOT_STARTED' && quest.eligible)
    .sort((a, b) => (b.qp ?? 0) - (a.qp ?? 0) || (a.difficulty ?? 9) - (b.difficulty ?? 9) || alphabet.compare(a.title, b.title));
  const started = quests.filter(quest => quest.status === 'STARTED').length;
  const readyQP = ready.reduce((sum, quest) => sum + (finite(quest.qp) ? quest.qp : 0), 0);
  const open = title => () => {
    get('quest-search').value = title;
    get('quest-search').dispatchEvent(new Event('input'));
    get('quests').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const rows = ready.slice(0, 3).map(quest => {
    const button = element('button', quest.title, 'insight-link');
    button.type = 'button';
    button.addEventListener('click', open(quest.title));
    return [button, insightValue(`+${number.format(quest.qp ?? 0)} QP`)];
  });
  return insightCard('scroll', 'Questy do zrobienia',
    insightValue(`${number.format(ready.length)} gotowych`, 'insight-headline'),
    ...(rows.length ? [insightList(rows)] : []),
    insightNote(`Gotowe dają razem ${number.format(readyQP)} QP · ${number.format(started)} rozpoczętych czeka na dokończenie.`));
}

function renderInsights(player, skills) {
  get('insights').hidden = !skills.length;
  get('insight-grid').replaceChildren(
    nextLevelsInsight(skills), weekInsight(player, skills), maxInsight(skills), questInsight(player));
}
