'use strict';

// Ostatnio sprawdzane postacie: lista tylko w tej przeglądarce, od najnowszej. Trafia na nią postać,
// której profil naprawdę się wczytał, więc literówki jej nie zaśmiecają.
const recentKey = 'rs-helper:recent';
const recentLimit = 8;
let recentNames = [];

function readRecent() {
  try {
    const saved = JSON.parse(localStorage.getItem(recentKey)) ?? [];
    recentNames = saved.filter(name => typeof name === 'string' && validNick(name)).slice(0, recentLimit);
  } catch { /* Bez pamięci przeglądarki lista działa do końca wizyty. */ }
  return recentNames;
}

function saveRecent(names) {
  recentNames = names.slice(0, recentLimit);
  try {
    if (recentNames.length) localStorage.setItem(recentKey, JSON.stringify(recentNames));
    else localStorage.removeItem(recentKey);
  } catch { /* Lista zniknie po zamknięciu karty. */ }
  renderRecent();
}

const withoutRecent = name => readRecent().filter(other => nickKey(other) !== nickKey(name));
const recordRecent = name => { if (validNick(name)) saveRecent([name, ...withoutRecent(name)]); };

function renderRecent() {
  get('recent-players').hidden = get('duel-recent').hidden = !recentNames.length;
  get('recent-list').replaceChildren(...recentNames.map(name => {
    const item = element('li');
    // Prawdziwy link: postać można też otworzyć w nowej karcie.
    const link = element('a', name);
    link.href = '?nick=' + encodeURIComponent(name);
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      get('player-name').value = name;
      openRecent(name);
    });
    const remove = element('button', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Usuń z listy: ${name}`);
    remove.title = 'Usuń z listy';
    remove.addEventListener('click', () => {
      const index = recentNames.indexOf(name);
      saveRecent(withoutRecent(name));
      // Fokus zostaje na liście, żeby klawiaturą dało się usunąć kilka postaci z rzędu.
      const buttons = get('recent-list').querySelectorAll('button');
      (buttons[Math.min(index, buttons.length - 1)] ?? get('player-name')).focus();
    });
    item.append(link, remove);
    return item;
  }));
  get('duel-recent-list').replaceChildren(...recentNames.map(name => {
    const button = element('button', name);
    button.type = 'button';
    button.addEventListener('click', () => toggleDuelist(name));
    return button;
  }));
  markDuelists();
}

// W pojedynku postać z listy wchodzi w pierwsze wolne pole, a dotknięta drugi raz z niego wychodzi.
const duelInputs = () => [1, 2, 3].map(number => get(`nick-${number}`));
const duelistInput = name => duelInputs().find(input => nickKey(input.value) === nickKey(name));
function toggleDuelist(name) {
  const picked = duelistInput(name);
  const target = picked ?? duelInputs().find(input => !input.value.trim());
  if (target) target.value = picked ? '' : name;
  markDuelists();
}
function markDuelists() {
  const full = duelInputs().every(input => input.value.trim());
  for (const button of get('duel-recent-list').children) {
    const picked = Boolean(duelistInput(button.textContent));
    button.setAttribute('aria-pressed', String(picked));
    button.disabled = full && !picked;
  }
}

function setupRecent() {
  readRecent();
  renderRecent();
  get('recent-clear').addEventListener('click', () => {
    saveRecent([]);
    get('player-name').focus();
  });
  get('compare-form').addEventListener('input', markDuelists);
  // Druga otwarta karta dopisała albo usunęła postać.
  window.addEventListener('storage', event => {
    if (event.key !== recentKey && event.key !== null) return;
    if (event.newValue === null) recentNames = [];
    readRecent();
    renderRecent();
  });
}
