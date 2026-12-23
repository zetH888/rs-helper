'use strict';

const capeTarget = name => (name === 'Invention' ? inventionXP : standardXP)[capeLevel - 1];

// Kolejność wybrana przez Vicky: skille z co najmniej 75% drogi do następnego poziomu,
// od najwyższego poziomu (przy remisie wyższy procent); resztę miejsc dopełnia najwyższy procent.
// Skille na prawdziwym limicie (99, 110 albo 120) nie mają już awansów, więc ich tu nie ma.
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

// Pasek „Najbliższe awanse” nad umiejętnościami: ikona, poziom i procent; dotknięcie otwiera kartę skilla.
function renderNearLevels(skills) {
  const near = nearestLevels(skills);
  const strip = get('near-levels');
  strip.hidden = !near.length;
  get('near-list').replaceChildren(...near.map(({ skill, progress }) => {
    const item = element('li');
    const button = actionButton('', () => openSkillCard(skill.name), 'near-level');
    const share = `${Math.floor(progress.fraction * 100)}%`;
    button.append(skillLabel(skill.name), element('span', `${progress.level} → ${progress.next}`, 'near-target'),
      element('b', share), meter(progress.fraction, 'meter near-meter'));
    button.title = `${formatXP(progress.remaining)} XP do poziomu ${progress.next}`;
    item.append(button);
    return item;
  }));
}
