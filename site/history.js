'use strict';

function createHistoryView() {
  const historyDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short' });
  const historyTime = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', timeStyle: 'short' });
  let historySkill = '';
  let historyNames = [];
  let historyStart = '';
  function chooseHistorySkill(name, leaveGhost = true) {
    historySkill = name;
    if (leaveGhost) ghostOn = false;
    get('history-total').setAttribute('aria-pressed', String(!name));
    const pick = get('history-pick');
    pick.textContent = name || 'Skille';
    pick.setAttribute('aria-label', name ? name + ': zmień skill' : 'Skille: wybierz skill');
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

  // Wyścig „Ty kontra Ty” jest tylko na życzenie i tylko wtedy, gdy historia obejmuje dwa równe okresy, a w ostatnim przybyło XP.
  let ghostOn = false;
  let ghostDays = 7;
  let currentPlayer = null;
  function renderGhost() {
    const races = currentPlayer ? [7, 30].map(days => ghostRace(currentPlayer, days)).filter(Boolean) : [];
    const toggle = get('history-ghost');
    toggle.hidden = !races.length;
    if (!races.length) ghostOn = false;
    toggle.setAttribute('aria-pressed', String(ghostOn));
    get('history-total').setAttribute('aria-pressed', String(!ghostOn && !historySkill));
    const race = races.find(({ days }) => days === ghostDays) ?? races[0];
    get('ghost').hidden = !ghostOn;
    for (const node of document.querySelectorAll('#history .history-range, #history-summary, #history-source')) node.hidden = ghostOn;
    if (!ghostOn) return;
    const body = get('ghost-body');
    const periods = get('ghost-days');
    // Przy jednym możliwym okresie wystarczy podpis, wybór pojawia się przy dwóch.
    if (races.length < 2) periods.replaceChildren(element('span', `${race.days} dni`));
    else periods.replaceChildren(...races.map(({ days }) => {
      const button = element('button', `${days} dni`);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(days === race.days));
      button.addEventListener('click', () => {
        ghostDays = days;
        renderGhost();
        periods.querySelector('[aria-pressed=true]')?.focus();
      });
      return button;
    }));
    const width = body.clientWidth;
    if (width > 24) body.replaceChildren(...ghostNodes(race, width));
  }

  let history = [];
  function recordHistory(player, skills) {
    const { snapshot, current } = player;
    const archived = snapshot.archiveHistory?.length > 0;
    const shared = Array.isArray(snapshot.history);
    history = player.readings;
    currentPlayer = player;
    if (!archived && !shared && nickKey(snapshot.playerData.name) === 'vicky y') {
      try {
        localStorage.setItem('rs-helper:vicky-y:xp-history', JSON.stringify(history.slice(-180)));
      } catch { /* The chart still works without persistent storage. */ }
    }
    get('history-source').textContent = archived
      ? 'Historia tej postaci zapisuje się automatycznie, także między Twoimi wizytami.'
      : shared
      ? 'Wspólne odczyty Jagex zapisywane od rozpoczęcia śledzenia.'
      : 'Odczyty z tego profilu są zapisywane w przeglądarce podczas wizyt.';
    historyNames = skills.map(skill => skill.name).sort(alphabet.compare);
    get('history-pick').disabled = historyNames.length === 0;
    chooseHistorySkill(historyNames.includes(historySkill) ? historySkill : '', false);
  }

  function renderHistory() {
    renderGhost();
    if (ghostOn) {
      get('history-plot').hidden = true;
      return;
    }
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
    // Zakres dat ma sens dopiero przy odczytach z co najmniej dwóch dni.
    start.closest('.history-range').hidden = start.min === start.max;
    get('history-all').disabled = !available.length || !historyStart;
    const points = available.filter(point => historyDay.format(point.at) >= effectiveStart);
    const canvas = get('history-chart');
    const plot = get('history-plot');
    const summary = get('history-summary');
    plot.hidden = canvas.hidden = points.length < 2;
    if (canvas.hidden) {
      summary.removeAttribute('title');
      // Pierwsza wizyta: mówimy, kiedy pojawi się wykres, bo zakresu dat jeszcze nie ma.
      summary.textContent = available.length === 1
        ? `Pierwszy odczyt: ${date.format(points[0].at)}. Wykres pojawi się po następnym.`
        : points.length
        ? 'Jeden odczyt w tym zakresie · ' + date.format(points[0].at)
        : 'Brak odczytów dla tej serii.';
      return;
    }
    const first = points[0];
    const last = points.at(-1);
    const gain = Math.floor(last.xp) - Math.floor(first.xp);
    const signed = gain > 0 ? '+' + formatXP(gain) : formatXP(gain);
    summary.replaceChildren(element('strong', `${signed} XP`, gain > 0 ? 'gain' : undefined),
      document.createTextNode(` · ${date.format(first.at)} – ${date.format(last.at)} · ${plural(points.length, ['odczyt', 'odczyty', 'odczytów'])}`));
    summary.title = `${number.format(gain)} XP`;
    canvas.setAttribute('aria-label', `Wykres ${skill || 'Total XP'}. ${summary.textContent}`);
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
    chart = null;
    rememberChart(null);
    get('history-tip').hidden = true;
    if (width < 24 || height < 24) return;
    const pad = 14;
    const coords = points.map(point => ({
      x: pad + (width - 2 * pad) * (point.at - first.at) / (last.at - first.at || 1),
      y: range ? height - pad - (height - 2 * pad) * (point.xp - min) / range : height / 2,
    }));
    chart = { points, coords, width, height, pad, gridY: range ? [pad, height / 2, height - pad] : [height / 2] };
    rememberChart(chart);
    drawChart(-1);
  }

  let chart = null;
  function drawChart(highlight) {
    if (!chart) return;
    const canvas = get('history-chart');
    const { points, coords, width, height, pad, gridY } = chart;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    const style = getComputedStyle(canvas);
    const color = style.getPropertyValue('--chart').trim();
    ctx.strokeStyle = style.getPropertyValue('--line').trim();
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    for (const y of gridY) {
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + .5);
      ctx.lineTo(width, Math.round(y) + .5);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const line = new Path2D();
    coords.forEach(({ x, y }, index) => index ? line.lineTo(x, y) : line.moveTo(x, y));
    const area = new Path2D(line);
    area.lineTo(coords.at(-1).x, height);
    area.lineTo(coords[0].x, height);
    area.closePath();
    const fill = ctx.createLinearGradient(0, pad, 0, height);
    fill.addColorStop(0, /^#[\da-f]{6}$/i.test(color) ? color + '55' : 'transparent');
    fill.addColorStop(1, /^#[\da-f]{6}$/i.test(color) ? color + '00' : 'transparent');
    ctx.fillStyle = fill;
    ctx.fill(area);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke(line);
    const dots = points.length <= 60;
    ctx.fillStyle = color;
    coords.forEach(({ x, y }, index) => {
      if (!dots && index !== highlight && index !== coords.length - 1) return;
      ctx.beginPath();
      ctx.arc(x, y, index === highlight ? 5 : 2.5, 0, 2 * Math.PI);
      ctx.fill();
    });
    if (highlight >= 0) {
      const { x } = coords[highlight];
      ctx.strokeStyle = color;
      ctx.globalAlpha = .45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + .5, 0);
      ctx.lineTo(Math.round(x) + .5, height);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function showTip(event) {
    if (!chart) return;
    const rect = get('history-chart').getBoundingClientRect();
    const x = event.clientX - rect.left;
    let index = 0;
    chart.coords.forEach((point, i) => {
      if (Math.abs(point.x - x) < Math.abs(chart.coords[index].x - x)) index = i;
    });
    drawChart(index);
    const point = chart.points[index];
    const previous = chart.points[index - 1];
    const tip = get('history-tip');
    tip.replaceChildren(element('time', date.format(point.at)), element('b', number.format(Math.floor(point.xp)) + ' XP'));
    if (previous) {
      const gain = Math.floor(point.xp) - Math.floor(previous.xp);
      tip.append(element('span', `${gain > 0 ? '+' : ''}${formatXP(gain)} od poprzedniego`, gain > 0 ? 'gain' : undefined));
    }
    tip.hidden = false;
    const { x: left, y: top } = chart.coords[index];
    tip.style.left = `${Math.min(Math.max(left, tip.offsetWidth / 2), chart.width - tip.offsetWidth / 2)}px`;
    tip.style.top = `${top}px`;
    tip.classList.toggle('below', top - tip.offsetHeight - 12 < 0);
  }
  function hideTip() {
    get('history-tip').hidden = true;
    drawChart(-1);
  }
  get('history-chart').addEventListener('pointermove', showTip);
  get('history-chart').addEventListener('pointerdown', showTip);
  get('history-chart').addEventListener('pointerleave', hideTip);

  get('history-from').addEventListener('change', event => {
    historyStart = event.target.value;
    renderHistory();
  });
  get('history-all').addEventListener('click', () => {
    historyStart = '';
    renderHistory();
  });
  get('history-total').addEventListener('click', () => chooseHistorySkill(''));
  get('history-ghost').addEventListener('click', () => {
    ghostOn = !ghostOn;
    renderHistory();
  });
  get('history-pick').addEventListener('click', () => {
    get('history-skill-search').value = '';
    renderHistorySkills();
    get('history-skills').showModal();
  });
  get('history-skills').addEventListener('click', event => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  get('history-skill-search').addEventListener('input', renderHistorySkills);
  window.addEventListener('resize', renderHistory);

  return { update: recordHistory, render: renderHistory, reset() { historyStart = ''; historySkill = ''; ghostOn = false; } };
}
