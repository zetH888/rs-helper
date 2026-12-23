'use strict';

// Minigry i aktywności z HiScores. Nazwy zostają takie jak w grze, dopisek mówi, co liczy wynik.
const activityInfo = new Map([
  [0, ['Bounty Hunter', 'zabite cele']],
  [1, ['Bounty Hunter', 'zabici łotrzy']],
  [2, ['Dominion Tower', 'punkty']],
  [3, ['The Crucible', 'punkty']],
  [4, ['Castle Wars', 'rozegrane gry']],
  [5, ['Barbarian Assault', 'atakujący']],
  [6, ['Barbarian Assault', 'obrońca']],
  [7, ['Barbarian Assault', 'zbieracz']],
  [8, ['Barbarian Assault', 'uzdrowiciel']],
  [9, ['Duel Tournament', 'punkty']],
  [10, ['Mobilising Armies', 'punkty']],
  [11, ['Conquest', 'punkty']],
  [12, ['Fist of Guthix', 'punkty']],
  [13, ['Gielinor Games', 'wyścig surowców']],
  [14, ['Gielinor Games', 'atletyka']],
  [17, ['World Event 2', 'wkład dla Armadyla']],
  [18, ['World Event 2', 'wkład dla Bandosa']],
  [19, ['World Event 2', 'zabójstwa PvP dla Armadyla']],
  [20, ['World Event 2', 'zabójstwa PvP dla Bandosa']],
  [21, ['Heist', 'prestiż strażnika']],
  [22, ['Heist', 'prestiż złodzieja']],
  [23, ['Cabbage Facepunch Bonanza', 'średnia z 5 gier']],
  [24, ['Przewrócone krowy', 'sztuk']],
  [25, ['Zabite szczury', 'sztuk']],
  [26, ['RuneScore', 'punkty osiągnięć']],
  [27, ['Clue scrolls', 'łatwe']],
  [28, ['Clue scrolls', 'średnie']],
  [29, ['Clue scrolls', 'trudne']],
  [30, ['Clue scrolls', 'elitarne']],
  [31, ['Clue scrolls', 'mistrzowskie']],
  [32, ['Leagues', 'Catalyst']],
  [33, ['Leagues II', 'Equilibrium']],
]);
const runeScoreId = 26;
const clueIds = [27, 28, 29, 30, 31];

function activityLabel(item) {
  const [title, detail] = activityInfo.get(item.id) ?? [item.name, ''];
  return { title, detail };
}

const rankText = rank => rank ? '#' + number.format(rank) : 'bez rangi';

// Pozycje warte pokazania: z wynikiem albo z rangą. Kolejność jak w HiScores.
function playedActivities(hiscores) {
  return (hiscores?.activities ?? []).filter(item => item.score > 0 || item.rank);
}

function activityName(item) {
  const { title, detail } = activityLabel(item);
  return detail && !['punkty', 'sztuk'].includes(detail) ? `${title}: ${detail}` : title;
}

// Panel na profilu: RuneScore, clue scrolls i lista minigier, w których gracz coś osiągnął.
function renderMinigames(current) {
  const panel = get('minigames');
  const link = document.querySelector('#profile-nav a[href="#minigames"]');
  const played = playedActivities(current.hiscores);
  panel.hidden = !current.hiscores;
  if (link) link.hidden = panel.hidden;
  if (panel.hidden) return;
  const body = get('minigame-body');
  if (!played.length) {
    body.replaceChildren(element('p', 'Ta postać nie ma jeszcze wyników w minigrach ani clue scrolls w HiScores.', 'insight-note'));
    return;
  }
  const parts = [];
  const score = played.find(item => item.id === runeScoreId);
  const clues = clueIds.map(id => current.hiscores.activities.find(item => item.id === id)).filter(Boolean);
  const highlights = element('div', undefined, 'minigame-highlights');
  if (score) {
    const tile = element('div', undefined, 'minigame-score');
    tile.append(element('span', 'RuneScore', 'minigame-label'), element('b', number.format(score.score)),
      element('small', rankText(score.rank)));
    highlights.append(tile);
  }
  if (clues.some(item => item.score > 0)) {
    const box = element('div', undefined, 'minigame-clues');
    box.append(element('span', `Clue scrolls · ${number.format(clues.reduce((sum, item) => sum + item.score, 0))}`, 'minigame-label'));
    const row = element('ul', undefined, 'clue-row');
    for (const item of clues) {
      const cell = element('li');
      cell.dataset.tier = item.id;
      cell.title = `${activityName(item)}: ${number.format(item.score)} · ${rankText(item.rank)}`;
      // Pięć kratek obok siebie mieści na telefonie cztery cyfry; większe liczby są skrócone, a całość jest w dymku.
      cell.append(element('b', item.score >= 10_000 ? formatXP(item.score) : number.format(item.score)), element('small', item.id === 31 ? 'mistrz.' : activityLabel(item).detail));
      row.append(cell);
    }
    box.append(row);
    highlights.append(box);
  }
  if (highlights.childElementCount) parts.push(highlights);
  const rest = played.filter(item => item.id !== runeScoreId && !clueIds.includes(item.id));
  if (rest.length) {
    const list = element('ul', undefined, 'minigame-list');
    for (const item of rest) {
      const { title, detail } = activityLabel(item);
      const row = element('li');
      const name = element('span', undefined, 'minigame-name');
      name.append(element('strong', title));
      if (detail) name.append(element('small', detail));
      row.append(name, element('b', number.format(item.score)), element('small', rankText(item.rank), 'minigame-rank'));
      list.append(row);
    }
    parts.push(list);
  }
  parts.push(element('p', 'Wyniki i rangi z oficjalnych HiScores. „Bez rangi” znaczy, że wynik jest za niski na ranking albo Jagex go nie podaje.', 'footnote'));
  body.replaceChildren(...parts);
}
