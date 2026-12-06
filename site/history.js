'use strict';

function createHistoryView() {
  const historyDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short' });
  const historyTime = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', timeStyle: 'short' });
  let historySkill = '';
  let historyNames = [];
  let historyStart = '';
  function chooseHistorySkill(name) {
    historySkill = name;
    get('history-total').setAttribute('aria-pressed', String(!name));
    const pick = get('history-pick');
    pick.textContent = name || 'Umiejętności';
    pick.setAttribute('aria-label', name ? 'Zmień umiejętność: ' + name : 'Wybierz umiejętność');
    renderHistory();
  }

  function renderHistorySkills() {
    const query = searchKey(get('history-skill-search').value);
    const names = historyNames.filter(name => searchKey(name).includes(query));
    get('history-skill-empty').hidden = names.length > 0;
    get('history-skill-results').replaceChildren(...names.map(name => {
      const button = element('button');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(name === historySkill));
      button.append(skillLabel(name));
      button.addEventListener('click', () => {
        chooseHistorySkill(name);
        get('history-skills').close();
      });
      return button;
    }));
  }

  let history = [];
  function recordHistory(player, skills) {
    const { snapshot, current } = player;
    const archived = snapshot.archiveHistory?.length > 0;
    const shared = Array.isArray(snapshot.history);
    history = player.readings;
    if (!archived && !shared && nickKey(snapshot.playerData.name) === 'vicky y') {
      try {
        localStorage.setItem('rs-helper:vicky-y:xp-history', JSON.stringify(history.slice(-180)));
      } catch { /* The chart still works without persistent storage. */ }
    }
    get('history-source').textContent = archived
      ? 'Historia postaci jest zapisywana w repozytorium GitHub.'
      : shared
      ? 'Wspólne odczyty Jagex zapisywane od rozpoczęcia śledzenia.'
      : 'Odczyty z tego profilu są zapisywane w przeglądarce podczas wizyt.';
    historyNames = skills.map(skill => skill.name).sort(alphabet.compare);
    get('history-pick').disabled = historyNames.length === 0;
    chooseHistorySkill(historyNames.includes(historySkill) ? historySkill : '');
  }

  function renderHistory() {
    const skill = historySkill;
    const available = history.map(point => ({
      at: Date.parse(point.at), xp: skill ? point.skills[skill] : point.total,
    })).filter(point => Number.isFinite(point.xp));
    const start = get('history-from');
    start.disabled = !available.length;
    start.min = available.length ? historyDay.format(available[0].at) : '';
    start.max = available.length ? historyDay.format(available.at(-1).at) : '';
    const effectiveStart = available.length && historyStart ? (historyStart < start.min ? start.min : historyStart > start.max ? start.max : historyStart) : start.min;
    start.value = effectiveStart;
    get('history-all').disabled = !available.length || !historyStart;
    const points = available.filter(point => historyDay.format(point.at) >= effectiveStart);
    const canvas = get('history-chart');
    const plot = get('history-plot');
    const summary = get('history-summary');
    plot.hidden = canvas.hidden = points.length < 2;
    if (canvas.hidden) {
      summary.removeAttribute('title');
      summary.textContent = points.length
        ? 'Jeden odczyt w tym zakresie · ' + date.format(points[0].at)
        : 'Brak odczytów dla tej serii.';
      return;
    }
    const first = points[0];
    const last = points.at(-1);
    const gain = Math.floor(last.xp) - Math.floor(first.xp);
    const signed = gain > 0 ? '+' + formatXP(gain) : formatXP(gain);
    summary.textContent = `${signed} XP · ${date.format(first.at)} – ${date.format(last.at)} · ${points.length} odczytów`;
    summary.title = `${number.format(gain)} XP`;
    canvas.setAttribute('aria-label', `Wykres ${skill || 'łącznego XP'}. ${summary.textContent}`);
    const min = Math.min(...points.map(point => point.xp));
    const max = Math.max(...points.map(point => point.xp));
    const range = max - min;
    const axisDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeZone: 'Europe/Warsaw' });
    const ticks = range ? [max, Math.round((max + min) / 2), min] : [min];
    const compact = ticks.map(formatXP);
    const tickLabels = new Set(compact).size === ticks.length ? compact : [...new Set(ticks)].map(xp => number.format(xp));
    get('history-scale').replaceChildren(...tickLabels.map(label => element('span', label + ' XP')));
    get('history-dates').replaceChildren(...[first.at, last.at].map(at => element('span', (historyDay.format(first.at) === historyDay.format(last.at) ? historyTime : axisDate).format(at))));
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 24 || height < 24) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = 12 + (width - 24) * (point.at - first.at) / (last.at - first.at || 1);
      const y = range ? height - 12 - (height - 24) * (point.xp - min) / range : height / 2;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--chart').trim();
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  get('history-from').addEventListener('change', event => {
    historyStart = event.target.value;
    renderHistory();
  });
  get('history-all').addEventListener('click', () => {
    historyStart = '';
    renderHistory();
  });
  get('history-total').addEventListener('click', () => chooseHistorySkill(''));
  get('history-pick').addEventListener('click', () => {
    get('history-skill-search').value = '';
    renderHistorySkills();
    get('history-skills').showModal();
  });
  get('history-skill-search').addEventListener('input', renderHistorySkills);
  window.addEventListener('resize', renderHistory);

  return { update: recordHistory, render: renderHistory, reset() { historyStart = ''; historySkill = ''; } };
}
