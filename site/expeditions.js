'use strict';

// Wyprawa: gracz wybiera cel, a strona pokazuje następny krok. Droga powstaje z katalogu questów,
// a cel, nagrodę i głos postaci dopisujemy tu ręcznie, żeby odświeżenie katalogu ich nie skasowało.
// Nagrody sprawdzone na runescape.wiki 23.12.2026.

// „Gielinor Cię pamięta”: zleceniodawca pojawia się tylko u gracza, który ukończył quest z tą postacią.
// Teksty są własnym głosem strony, a nie cytatami z gry, i nie zgadują, jakich wyborów dokonał gracz.
const patrons = {
  azzanadra: { name: 'Azzanadra', met: 'Desert Treasure' },
  arianwyn: { name: 'Arianwyn', met: "Mourning's End Part I" },
  cook: { name: 'Kucharz z Lumbridge', met: "Cook's Assistant" },
  lucien: { name: 'Lucien', met: 'Temple of Ikov' },
  tzhaar: { name: 'TzHaar-Hur-Brekt', met: 'TokTz-Ket-Dill' },
  wise: { name: 'Wise Old Man', met: 'Swan Song' },
  duke: { name: 'Duke Horacio', met: "Cook's Assistant" },
  martin: { name: 'Martin the Master Gardener', met: 'A Fairy Tale I - Growing Pains' },
  terry: { name: 'Terry Balando', met: 'The Dig Site' },
};

// lines: pierwsza kwestia na daleką drogę, druga, gdy zostały najwyżej trzy questy.
const questExpeditions = [
  { id: 'prifddinas', root: "Plague's End", title: 'Otwórz bramy Prifddinas', reward: 'Miasto elfów z jednymi z najlepszych miejsc do skillowania.',
    patron: 'arianwyn', lines: ['Elfy nie zapominają przyjaciół. Droga do Prifddinas jest długa, ale znasz już jej początek.', 'Prifddinas jest bliżej, niż myślisz. Zostało kilka kroków.'] },
  { id: 'ancient-curses', root: 'The Temple at Senntisten', title: 'Naucz się Ancient Curses', reward: 'Nowa księga prayerów.',
    patron: 'azzanadra', lines: ['Zawdzięczam Ci wolność. W Senntisten czeka coś, co pomoże Tobie.', 'Świątynia w Senntisten jest już blisko. Chodź.'] },
  { id: 'culinaromancer', root: 'Recipe for Disaster: Defeating the Culinaromancer', title: 'Pokonaj Culinaromancera', reward: 'Pełny dostęp do jego skrzyni, w tym do najlepszych metal gloves.',
    patron: 'cook', lines: ['Znów mam kłopot w kuchni. Tym razem większy niż brak jajka i mleka.', 'Goście prawie uratowani. Zostaje jeszcze ten, który zepsuł przyjęcie.'] },
  { id: 'fight-kiln', root: 'The Elder Kiln', title: 'Wejdź do Fight Kiln', reward: 'Arena, na której zdobywa się TokHaar-Kal.',
    checks: ['Fight Kiln wpuszcza po jednorazowym oddaniu fire cape z TzHaar Fight Cave.'],
    patron: 'tzhaar', lines: ['JalYt pomógł TzHaar. Teraz TzHaar ma dla JalYt większe wyzwanie.', 'JalYt pomógł TzHaar. Kiln czeka na JalYt.'] },
  { id: 'animate-dead', root: 'City of Senntisten', title: 'Naucz się Animate Dead', reward: 'Czar obronny dla magów (od Magic 84) i trzy inne czary Ancient Magicks.',
    patron: 'azzanadra', lines: ['Pod ziemią koło Varrock leżą rzeczy starsze niż ta era. Pokażę Ci drogę.', 'Senntisten znów woła. Tym razem całe miasto.'] },
  { id: 'while-guthix-sleeps', root: 'While Guthix Sleeps', title: 'Stań do walki w While Guthix Sleeps', reward: 'Tormented demons, elite black armour i 4 × 100 tys. XP.',
    patron: 'lucien', lines: ['Pamiętam nasze spotkanie sprzed Temple of Ikov. Jeszcze usłyszysz moje imię.', 'Nasze drogi znów się przetną. Szybciej, niż chcesz.'] },
  { id: 'crandor', root: 'Dragon Slayer', title: 'Pokonaj smoczycę z Crandor', reward: 'Rune platebody i wstęp na całą wyspę Crandor.',
    patron: 'duke', lines: ['Kto pomaga mojemu kucharzowi, poradzi sobie i ze smokiem. Tarczę dostaniesz ode mnie.', 'Tarcza przeciw smoczemu ogniowi czeka w zamku.'] },
  { id: 'fairy-rings', root: 'A Fairy Tale II - Cure a Queen', title: 'Otwórz fairy rings', reward: 'Sieć teleportów po całym Gielinorze.',
    patron: 'martin', lines: ['Moje rośliny odżyły dzięki Tobie. Wróżkom też przydałaby się pomoc.', 'Wróżki potrzebują pomocy. Moje rośliny mówią, że warto.'] },
  { id: 'ancient-magicks', root: 'Desert Treasure', title: 'Zdobądź Ancient Magicks', reward: 'Druga księga czarów: krew, lód, dym i cień.',
    patron: 'terry', lines: ['Na pustyni znaleziono coś, czego nie umiem przeczytać. Przyda mi się ktoś z Twoim doświadczeniem.', 'Tabliczka z pustyni nadal czeka na wyjaśnienie.'] },
  { id: 'sunshine', root: 'The World Wakes', title: 'Zdobądź Sunshine i Death’s Swiftness', reward: 'Dwie z najmocniejszych ultimate abilities, dla Magic i Ranged.',
    // Quest nie wymaga poziomów, ale walczy się w nim z silnymi przeciwnikami.
    combat: 70 },
];

const hardFights = new Map(questExpeditions.filter(({ combat }) => combat).map(({ id, combat }) => [id, combat]));

const expeditionKey = name => 'rs-helper:expedition:' + nickKey(name);
let expeditionMemory = new Map();

function savedExpedition(name) {
  if (expeditionMemory.has(nickKey(name))) return expeditionMemory.get(nickKey(name));
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(expeditionKey(name))); } catch { /* Bez zapisu gracz wybierze od nowa. */ }
  // Cel ustawiony przed wprowadzeniem Wypraw staje się wyprawą po poziom.
  const goal = saved ? null : loadGoal(name);
  if (goal) saved = { id: 'skill', ...goal };
  const valid = saved?.id === 'skill' ? skillNames.includes(saved.skill) && Number.isInteger(saved.level)
    : ['quest-cape', 'max-cape'].includes(saved?.id) || questExpeditions.some(({ id }) => id === saved?.id);
  return valid ? saved : null;
}

function saveExpedition(name, choice) {
  expeditionMemory.set(nickKey(name), choice);
  try {
    if (choice) localStorage.setItem(expeditionKey(name), JSON.stringify(choice));
    else localStorage.removeItem(expeditionKey(name));
    localStorage.removeItem(goalKey(name));
  } catch { /* Wybór działa do końca wizyty. */ }
}

/* ---------- Droga ---------- */

const stepLevel = (player, name, target) => {
  if (name === 'QP') {
    const qp = player.snapshot.playerData.qp;
    return { kind: 'qp', key: 'QP', name, from: qp, target, fraction: qp / target };
  }
  const xp = player.current.skills[name] ?? 0;
  const goal = goalTarget({ skill: name, level: target });
  // Pasek zaczyna się od obecnego poziomu z początku drogi, więc widać ruch także między awansami.
  const from = player.current.levels[name] ?? virtualLevel(name, xp);
  const start = target ? levelXP(name, Math.max(1, target - 10)) : 0;
  return { kind: 'level', key: `level:${name}`, name, from, target, remaining: Math.max(0, goal - xp), fraction: Math.max(.02, (xp - start) / (goal - start)) };
};

// Quest można zacząć, gdy nie blokują go inne pozycje z drogi ani poziomy, a Jagex nie mówi inaczej.
function questStep({ title, id, record, entry }, player, route) {
  // Status samouczka jest nieznany; gdy Jagex pozwala zacząć questa, samouczek go nie wstrzymuje i trafia tylko do „Sprawdź w grze”.
  const waits = (entry.requires ?? []).filter(required => route.left.some(item => item.title === required) ||
    route.unknown.includes(required) && record.eligible !== true);
  const levels = missingLevels(entry, player);
  const started = record.status === 'STARTED';
  return { kind: 'quest', key: `quest:${id}`, id, title: record.title, catalogTitle: title, entry, started, waits, levels,
    ready: !waits.length && !levels.length && (started || record.eligible !== false) };
}

function questPlan(expedition, player, catalog) {
  const route = questRoute(expedition.root, player, catalog);
  const byTitle = profileTitles(player, catalog);
  if (!byTitle.has(expedition.root)) return null;
  const quests = route.left.map(item => questStep(item, player, route));
  // Najpierw rozpoczęte, potem te, na które czeka najwięcej innych kroków tej drogi.
  const waiting = title => quests.filter(step => step.waits.includes(title)).length;
  const order = (a, b) => b.started - a.started || waiting(b.catalogTitle) - waiting(a.catalogTitle) || alphabet.compare(a.title, b.title);
  const ready = quests.filter(step => step.ready).sort(order);
  const levels = [...route.levels].map(([name, target]) => stepLevel(player, name, target))
    .sort((a, b) => (a.remaining ?? Infinity) - (b.remaining ?? Infinity));
  // Zablokowane idą w kolejności drogi: najgłębsze najpierw, cel na końcu.
  const blocked = quests.filter(step => !step.ready).reverse();
  // Warunki, których strona nie policzy (np. 125 Kudos), mogą zatrzymać drogę tak samo jak poziom.
  const conditions = quests.flatMap(step => (step.entry.manual ?? [])
    .filter(text => !text.startsWith('Przedmioty') && !step.started && !conditionMet(text, player, catalog)).map(text => `${step.title}: ${text}`));
  const patron = patrons[expedition.patron];
  const known = patron && [...player.quests.values()].some(quest => quest.title === patron.met && quest.status === 'COMPLETED');
  return {
    ...expedition, ready, levels, steps: [...ready, ...levels, ...blocked], left: quests.length, done: route.done,
    finished: byTitle.get(expedition.root).record.status === 'COMPLETED',
    goalLabel: byTitle.get(expedition.root).record.title, members: byTitle.get(expedition.root).record.members,
    checks: [...conditions, ...route.unknown.map(title => `${title}: Jagex nie podaje, czy masz to za sobą.`), ...(expedition.checks ?? [])],
    patron: known ? patron : null, line: known ? expedition.lines[quests.length <= 3 ? 1 : 0] : '',
  };
}

function questCapePlan({ player, unlocks, tier }) {
  const cape = questCape(player);
  if (!cape.quests.length) return null;
  const steps = questSteps(player, unlocks, tier, 8).map(quest => ({
    kind: 'quest', key: `quest:${quest.id}`, id: quest.id, title: quest.title, ready: true, started: false, waits: [], levels: [], unlocks: quest.unlocks }));
  const started = cape.left.filter(quest => quest.status === 'STARTED').slice(0, 3).map(quest => ({
    kind: 'quest', key: `quest:${quest.id}`, id: quest.id, title: quest.title, ready: true, started: true, waits: [], levels: [] }));
  const patron = patrons.wise;
  const known = cape.quests.some(quest => quest.title === patron.met && quest.status === 'COMPLETED');
  return { id: 'quest-cape', title: 'Zdobądź Quest Cape', reward: 'Peleryna za wszystkie questy, także te za 0 QP.', goalLabel: 'Quest Cape',
    ready: [...steps, ...started], levels: [], steps: [...steps, ...started], left: cape.left.length, checks: [], finished: cape.done,
    done: cape.quests.filter(quest => questKind(quest.title) === 'quest' && quest.status === 'COMPLETED').length,
    patron: known ? patron : null, line: known ? 'Peleryna wisi u mnie w Draynor. Przyjdź, gdy lista questów będzie pusta.' : '' };
}

function maxCapePlan({ player, skills }) {
  if (skills.length !== skillNames.length) return null;
  const steps = skills.filter(skill => !hasCape(skill) && finite(skill.xp)).map(skill => stepLevel(player, skill.name, capeLevel))
    .sort((a, b) => a.remaining - b.remaining);
  const total = steps.reduce((sum, step) => sum + step.remaining, 0);
  return { id: 'max-cape', title: 'Zdobądź Max Cape', reward: '99 w każdym z 29 skilli.', goalLabel: 'Max Cape', ready: [], levels: steps, steps,
    left: 0, done: 0, checks: [], finished: !steps.length, note: `${skills.length - steps.length} z ${skills.length} skilli ma 99. Brakuje łącznie ${formatXP(total)} XP.` };
}

function skillPlan({ skill, level }, player, catalog = null) {
  const xp = player.current.skills[skill];
  if (!finite(xp)) return null;
  const step = stepLevel(player, skill, level);
  const forecast = goalForecast(player, { skill, level });
  let note = skill === 'Invention' && !xp ? inventionLock(player.current.levels) : '';
  if (forecast.eta) note = `Ostatnio ${formatXP(forecast.pace.perDay)} XP dziennie. W tym tempie około ${longDate.format(forecast.eta)}.`;
  return { id: 'skill', skill, level, title: `Wbij ${goalName({ skill, level })}`, goalLabel: goalName({ skill, level }),
    reward: level === capeLevel ? `Peleryna ${skill}.` : level === 120 ? `Master cape ${skill}.` : level && level === skillCap(skill) ? 'Prawdziwy limit tego skilla.' : level ? skillReward(skill, level, player, catalog) : 'Limit XP jednego skilla.',
    ready: [], levels: [step], steps: [step], left: 0, done: 0, checks: [], finished: forecast.remaining <= 0, note };
}

// Po co ten poziom: questy, które na niego czekają.
function skillReward(skill, level, player, catalog) {
  const quests = catalog ? questsUpTo(skillThresholds(skill, player, catalog), level) : [];
  if (!quests.length) return 'Poziom wybrany przez Ciebie.';
  return quests.length === 1 ? `Czeka na niego ${quests[0].title}.`
    : `Czeka na niego ${plural(quests.length, ['quest', 'questy', 'questów'])}, w tym ${quests[0].title}.`;
}

function planFor(choice, context) {
  if (choice.id === 'skill') return skillPlan(choice, context.player, context.catalog);
  if (choice.id === 'quest-cape') return questCapePlan(context);
  if (choice.id === 'max-cape') return maxCapePlan(context);
  const expedition = questExpeditions.find(({ id }) => id === choice.id);
  return context.catalog ? questPlan(expedition, context.player, context.catalog) : null;
}

/* ---------- Propozycje ---------- */

function openQuestPlans(context) {
  if (!context.catalog) return [];
  return questExpeditions.map(expedition => questPlan(expedition, context.player, context.catalog)).filter(plan => plan && !plan.finished)
    // Najbliższa droga na górze, a cel od kogoś, kogo gracz zna, dostaje pierwszeństwo.
    .map(plan => ({ plan, cost: plan.left + plan.levels.reduce((sum, step) => sum + Math.max(0, step.target - step.from) / 5, 0) - (plan.patron ? 4 : 0)
      + (hardFights.has(plan.id) && !(context.player.current.combat >= hardFights.get(plan.id)) ? 100 : 0)
      // Wyprawy dla Members zostają na liście, bo F2P to tylko domysł, ale schodzą na dół.
      + (isFreeAccount(context.player) && plan.members ? 1000 : 0) }))
    .sort((a, b) => a.cost - b.cost).map(({ plan }) => plan);
}

// Skill, którego jeden próg otwiera najwięcej, licząc koszt w XP. Bez katalogu albo bez takich progów: najbliższy cel.
function suggestedSkill({ player, skills, catalog }) {
  let best = null;
  if (catalog) {
    const counts = new Map();
    for (const [title, { record }] of profileTitles(player, catalog)) {
      if (record.status === 'COMPLETED' || !countsForQuestCape(record) || isFreeAccount(player) && record.members) continue;
      for (const { name, target } of missingLevels(catalog.quests[title], player)) {
        if (name === 'QP') continue;
        const key = `${name}:${target}`;
        counts.set(key, { name, target, count: (counts.get(key)?.count ?? 0) + 1 });
      }
    }
    for (const { name, target, count } of counts.values()) {
      const remaining = levelXP(name, target) - (player.current.skills[name] ?? 0);
      const score = count / Math.sqrt(Math.max(1000, remaining));
      if (!best || score > best.score) best = { id: 'skill', skill: name, level: target, score, count };
    }
  }
  if (best) return best;
  const goal = defaultGoal(skills);
  return goal && { id: 'skill', ...goal };
}

function suggestedCape(context) {
  const { skills, player } = context;
  // Najbliższe 99 pokazuje już Gablota, więc wyprawa prowadzi do Max Cape albo Quest Cape.
  const next = skills.filter(skill => !hasCape(skill) && finite(skill.xp)).length;
  if (next && next <= 5 && skills.length === skillNames.length) return { id: 'max-cape' };
  if (!questCape(player).done && player.quests.size) return { id: 'quest-cape' };
  return next ? { id: 'max-cape' } : null;
}

function suggestions(context) {
  const cards = [];
  const quest = openQuestPlans(context)[0];
  if (quest) cards.push({ choice: { id: quest.id }, plan: quest, icon: 'scroll' });
  const found = suggestedSkill(context);
  const cape = capeCollection(context).next;
  // Cel bez questów, który stoi już w Gablocie, byłby powtórką, chyba że bez questów nie ma nic innego.
  const skill = cards.length && found && !found.count && found.skill === cape?.skill && found.level === cape?.level ? null : found;
  const plan = skill && skillPlan(skill, context.player);
  if (plan) cards.push({ choice: { id: 'skill', skill: skill.skill, level: skill.level }, icon: 'stats',
    plan: { ...plan, reward: skill.count ? `Ten poziom blokuje ${plural(skill.count, ['quest', 'questy', 'questów'])}.` : plan.reward } });
  const capeChoice = suggestedCape(context);
  const capePlan = capeChoice && planFor(capeChoice, context);
  if (capePlan && !cards.some(card => card.plan.title === capePlan.title)) cards.push({ choice: capeChoice, plan: capePlan, icon: 'trophy' });
  return cards;
}

// „3 questy · Dungeoneering 75” albo „526k XP”, czyli ile drogi zostało.
function planDistance(plan) {
  if (plan.note && plan.id === 'max-cape') return `${plural(plan.steps.length, ['skill', 'skille', 'skilli'])} do 99`;
  if (plan.id === 'skill') return `${formatXP(plan.steps[0].remaining)} XP`;
  const parts = [plural(plan.left, ['quest', 'questy', 'questów'])];
  if (plan.id === 'quest-cape') return parts[0];
  if (!plan.levels.length) parts.push('poziomy masz');
  else if (plan.levels.length <= 2) parts.push(...plan.levels.map(step => `${step.name} ${step.target}`));
  else parts.push(`${plural(plan.levels.length, ['poziom', 'poziomy', 'poziomów'])} do wbicia`);
  return parts.join(' · ');
}

/* ---------- Widok ---------- */

let expeditionContext = null;
let expeditionList = false;
let expeditionSteps = false;

function startExpedition(choice) {
  saveExpedition(expeditionContext.player.snapshot.playerData.name, choice);
  expeditionList = expeditionSteps = false;
  renderPlanner();
}

function showExpedition() {
  const panel = get('expedition');
  panel.scrollIntoView({ behavior: smoothScroll(), block: 'start' });
  get('expedition-title').focus({ preventScroll: true });
}

function patronNode(plan) {
  const box = element('div', undefined, 'patron');
  const face = element('span', plan.patron.name.charAt(0), 'patron-face');
  face.setAttribute('aria-hidden', 'true');
  const text = element('div');
  const name = element('p', undefined, 'patron-name');
  name.append(element('b', plan.patron.name), element('small', `pamięta Cię z ${plan.patron.met}`));
  text.append(name, element('p', plan.line, 'patron-line'));
  box.append(face, text);
  return box;
}

function choiceCard({ choice, plan, icon }) {
  const item = element('li');
  const button = actionButton('', () => {
    startExpedition(choice);
    showExpedition();
  }, 'expedition-choice');
  const text = element('span', undefined, 'choice-text');
  text.append(element('b', plan.title), element('span', plan.reward));
  if (plan.patron) text.append(element('small', `Zleca ${plan.patron.name}, bo zna Cię z ${plan.patron.met}`));
  const mark = element('span', undefined, 'choice-icon');
  if (plan.skill) mark.append(skillLabel(plan.skill));
  else mark.append(gameIcon(icon, 26));
  button.append(mark, text, element('span', planDistance(plan), 'choice-distance'));
  item.append(button);
  return item;
}

function renderChoices(context, body) {
  const current = savedExpedition(context.player.snapshot.playerData.name);
  const cards = suggestions(context);
  const allDone = context.skills.length === skillNames.length && context.skills.every(skill => skill.xp >= maxXP) && questCape(context.player).done;
  const list = element('ul', undefined, 'expedition-choices');
  list.append(...cards.map(choiceCard));
  const nodes = [element('p', cards.length ? 'Wybierz, dokąd zmierzasz, a strona pokaże następny krok. Zmienisz to w każdej chwili.'
    : allDone ? '200m XP w każdym skillu i wszystkie questy. W Gielinorze nie ma już dla Ciebie wyprawy.'
    : 'Brak danych, z których dałoby się ułożyć wyprawę.', 'expedition-lead'), list];
  const taken = new Set(cards.map(({ plan }) => plan.title));
  const more = [...openQuestPlans(context).map(plan => ({ choice: { id: plan.id }, plan, icon: 'scroll' })),
    { choice: { id: 'quest-cape' }, plan: questCapePlan(context), icon: 'trophy' }, { choice: { id: 'max-cape' }, plan: maxCapePlan(context), icon: 'trophy' }]
    .filter(({ plan }) => plan && !plan.finished && !taken.has(plan.title));
  if (more.length) {
    const details = element('details', undefined, 'expedition-more');
    const all = element('ul', undefined, 'expedition-choices');
    all.append(...more.map(choiceCard));
    details.append(element('summary', `Inne wyprawy (${more.length})`), all,
      element('p', 'Dowolny poziom ustawisz w karcie skilla: dotknij go na liście skilli.', 'footnote'));
    nodes.push(details);
  }
  if (current) nodes.push(actionButton('Zostań przy obecnej', () => { expeditionList = false; renderPlanner(); showExpedition(); }, ''));
  body.replaceChildren(...nodes);
}

// Rysunek drogi: ukończone questy, kroki na dziś i cel. Wygląda jak gwiazdozbiór.
// Jest ozdobą, więc czytnik ekranu go pomija, a następny krok zawsze stoi obok zwykłym tekstem.
function routeMap(plan) {
  if (plan.left < 1 || plan.id === 'quest-cape') return null;
  const ns = 'http://www.w3.org/2000/svg';
  const make = (tag, attributes, text) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    return node;
  };
  const svg = make('svg', { viewBox: '0 0 350 140', class: 'route-map', 'aria-hidden': 'true', focusable: 'false' });
  const spots = [[20, 104], [44, 78], [28, 52], [66, 100], [58, 34], [84, 66], [96, 98], [100, 30], [122, 82], [128, 48], [146, 104], [148, 66]];
  const shown = spots.slice(0, Math.min(spots.length, plan.done));
  const hub = [168, 72];
  const goal = [318, 72];
  if (shown.length) svg.append(make('polyline', { points: [...shown, hub].map(point => point.join()).join(' '), class: 'route-done' }));
  // Najwyżej trzy najbliższe questy; gdy żaden nie jest gotowy, droga idzie prosto do celu.
  const next = plan.ready.filter(step => step.title !== plan.goalLabel).slice(0, 3);
  const rows = { 1: [72], 2: [40, 104], 3: [28, 72, 116] }[next.length] ?? [];
  const lines = rows.length ? rows.map(y => [hub, [240, y], goal]) : [[hub, goal]];
  for (const line of lines) svg.append(make('polyline', { points: line.map(point => point.join()).join(' '), class: 'route-ahead' }));
  for (const [x, y] of shown.length ? [...shown, hub] : [hub]) svg.append(make('circle', { cx: x, cy: y, r: 3.4, class: 'route-star' }));
  // Bez wspólnego początku podpisy części Recipe for Disaster różnią się od siebie.
  const short = (full, limit = 24) => {
    const text = full.replace(/^(Recipe for|Dimension of) Disaster: /, '');
    return text.length > limit ? text.slice(0, limit - 1).trimEnd() + '…' : text;
  };
  next.forEach((step, i) => {
    svg.append(make('circle', { cx: 240, cy: rows[i], r: 7, class: 'route-next' }),
      make('text', { x: 240, y: rows[i] + (rows[i] > 100 ? 20 : -12), 'text-anchor': 'middle', class: 'route-label' }, short(step.title)));
  });
  svg.append(make('path', { d: 'M318 58l4 9.5 10 .8-7.700 6.500 2.500 9.900-8.800-5.400-8.800 5.400 2.500-9.900-7.700-6.500 10-.8z', class: 'route-goal-star' }),
    make('text', { x: 346, y: 94, 'text-anchor': 'end', class: 'route-label' },
      // Gdy przed celem nie ma innych podpisów, pełna nazwa ma dość miejsca.
      short(plan.goalLabel, rows.length ? 24 : 40)));
  if (plan.done) svg.append(make('text', { x: 14, y: 132, class: 'route-count' }, plan.done === 1 ? '1 quest już za Tobą' : `${plural(plan.done, ['quest', 'questy', 'questów'])} już za Tobą`));
  return svg;
}

function levelRow(step) {
  const row = actionButton('', () => step.kind === 'level' ? openSkillCard(step.name, step.target) : closeSheet(() => get('quests').scrollIntoView({ behavior: smoothScroll() })), 'route-level');
  const label = step.kind === 'level' ? skillLabel(step.name) : element('span', 'Quest Points', 'skill-label');
  row.append(label, element('span', step.target ? `${step.from} → ${step.target}` : '→ 200m XP', 'near-target'),
    element('b', step.kind === 'level' ? `${formatXP(step.remaining)} XP` : `${step.target - step.from} QP`), meter(step.fraction, 'meter near-meter'));
  return row;
}

function stepText(step) {
  if (step.kind === 'quest') return step.title;
  if (step.kind === 'qp') return `Zbierz ${step.target} QP`;
  return step.target ? `${step.name} ${step.target}` : `${step.name} 200m XP`;
}

function stepHint(step) {
  if (step.kind === 'level') return `${formatXP(step.remaining)} XP`;
  if (step.kind === 'qp') return `brakuje ${step.target - step.from}`;
  if (step.started && step.ready) return 'w toku';
  if (step.ready) return step.unlocks ? `odblokowuje ${number.format(step.unlocks)}` : 'możesz zacząć';
  const waits = step.waits.length ? `po: ${step.waits.map(title => title.replace(/ \(quest\)$/, '')).slice(0, 2).join(', ')}${step.waits.length > 2 ? '…' : ''}` : '';
  return waits || (step.levels.length ? step.levels.map(level => `${level.name} ${level.target}`).join(', ') : 'sprawdź w grze');
}

function renderActive(context, plan, choice, body) {
  const name = context.player.snapshot.playerData.name;
  const nodes = [];
  if (plan.finished) {
    nodes.push(element('p', 'Wyprawa ukończona!', 'expedition-done'), element('p', plan.reward, 'expedition-lead'),
      actionButton('Wybierz następną', () => { startExpedition(null); showExpedition(); }, 'primary'));
    body.replaceChildren(...nodes);
    return;
  }
  const step = plan.steps.find(item => item.key === choice.step && (item.kind !== 'quest' || item.ready)) ?? plan.steps[0];
  nodes.push(element('p', plan.reward, 'expedition-lead'));
  if (plan.patron) nodes.push(patronNode(plan));
  const map = routeMap(plan);
  if (map) nodes.push(map);
  if (step) {
    const now = element('div', undefined, 'expedition-now');
    const text = element('div');
    text.append(element('small', step.started ? 'Dokończ' : step.kind === 'quest' ? 'Teraz zrób' : 'Teraz wbij'), element('strong', stepText(step)));
    now.append(element('span', step.kind === 'quest' ? '1' : '↑', 'now-mark'), text);
    now.firstElementChild.setAttribute('aria-hidden', 'true');
    nodes.push(now);
  }
  // Ruch między krokami: brakujące poziomy mają własne paski, więc coś się zmienia także wtedy, gdy quest stoi.
  const levels = plan.levels.slice(0, 3);
  if (levels.length) {
    const list = element('div', undefined, 'route-levels');
    list.append(...levels.map(levelRow));
    nodes.push(list);
  }
  if (plan.note) nodes.push(element('p', plan.note, 'footnote'));
  if (plan.checks.length) {
    const checks = element('details', undefined, 'expedition-checks');
    const list = element('ul');
    list.append(...plan.checks.map(text => element('li', text)));
    checks.append(element('summary', 'Sprawdź w grze'), list);
    nodes.push(checks);
  }
  if (step?.kind === 'quest') nodes.push(actionButton('Zacznij ten krok', () => openQuestCard(step.id, plan.title), 'primary'));
  else if (step?.kind === 'level') nodes.push(actionButton(`Pokaż drogę do ${step.target || '200m XP'}`, () => openSkillCard(step.name, step.target), 'primary'));
  const actions = element('div', undefined, 'expedition-actions');
  if (plan.steps.length > 1) {
    const toggle = actionButton('Wszystkie kroki', () => { expeditionSteps = !expeditionSteps; renderPlanner(); get('expedition-steps-toggle')?.focus(); }, '');
    toggle.id = 'expedition-steps-toggle';
    toggle.setAttribute('aria-expanded', String(expeditionSteps));
    actions.append(toggle);
  }
  actions.append(actionButton('Zmień wyprawę', () => { expeditionList = true; renderPlanner(); showExpedition(); }, ''));
  nodes.push(actions);
  if (expeditionSteps && plan.steps.length > 1) {
    const list = element('ol', undefined, 'expedition-steps');
    if (plan.done) list.append(element('li', `${plural(plan.done, ['quest', 'questy', 'questów'])} już za Tobą`, 'steps-done'));
    const visible = plan.steps.slice(0, 12);
    list.append(...visible.map(item => {
      const row = element('li');
      const open = item.kind !== 'quest' || item.ready;
      const label = open ? actionButton(stepText(item), () => {
        saveExpedition(name, { ...choice, step: item.key });
        expeditionSteps = false;
        renderPlanner();
        showExpedition();
      }) : element('span', stepText(item), 'step-blocked');
      if (item === step) row.setAttribute('aria-current', 'step');
      row.append(label, element('small', stepHint(item)));
      return row;
    }));
    const rest = (plan.id === 'quest-cape' ? plan.left : plan.steps.length) - visible.length;
    if (rest > 0) list.append(element('li', `i jeszcze ${number.format(rest)}`, 'steps-done'));
    nodes.push(list);
  }
  nodes.push(actionButton('Porzuć wyprawę', () => { startExpedition(null); showExpedition(); }, 'insight-link expedition-leave'));
  body.replaceChildren(...nodes);
}

function renderExpedition(context) {
  expeditionContext = context;
  const { player, skills } = context;
  const panel = get('expedition');
  panel.hidden = !skills.length && !player.quests.size;
  document.querySelector('#profile-nav a[href="#expedition"]').hidden = panel.hidden;
  const choice = savedExpedition(player.snapshot.playerData.name);
  const plan = choice && !expeditionList ? planFor(choice, context) : null;
  const body = get('expedition-body');
  panel.dataset.state = plan ? 'active' : 'choose';
  get('expedition-eyebrow').textContent = plan ? 'Twoja wyprawa' : 'Wyprawa';
  if (choice && !plan && !expeditionList && !context.catalog && !context.catalogFailed) {
    get('expedition-title').textContent = 'Wczytuję drogę…';
    body.replaceChildren();
    return;
  }
  get('expedition-title').textContent = plan ? plan.title : 'Dokąd teraz?';
  if (plan) renderActive(context, plan, choice, body);
  else renderChoices(context, body);
}

function resetExpedition() {
  expeditionList = expeditionSteps = false;
}
