'use strict';

// Members czy F2P. Jagex nie podaje wprost, czy postać ma teraz Members, ale wpisy w dzienniku gry powstają tylko
// u graczy z aktywnym Members (developer.runescape.com, Player Events API, „Privacy”). Data najnowszego wpisu mówi więc,
// kiedy postać na pewno miała Members, bez żadnej listy bossów czy skilli.
const membershipDays = 30;

// Ostatni przyrost XP widoczny w odczytach. Zwraca początek okresu, w którym XP przybyło.
function lastXPGain(readings) {
  for (let i = readings.length - 1; i > 0; i--) {
    const [then, now] = [readings[i - 1], readings[i]];
    if (skillNames.some(name => finite(now.skills?.[name]) && finite(then.skills?.[name]) && xpGain(now, then, name) > 0)) {
      return Date.parse(then.at);
    }
  }
  return null;
}

// kind: 'members' (wpis z ostatnich 30 dni), 'f2p' (domysł) albo 'unknown'.
function accountStatus(player, events) {
  const last = Math.max(...events.map(event => Date.parse(event.date)));
  const edge = Date.parse(player.current.at) - membershipDays * dayMs;
  if (last >= edge) return { kind: 'members', last };
  const seen = Number.isFinite(last) ? last : null;
  const gain = lastXPGain(player.readings);
  // Postać gra, a dziennik milczy od miesiąca.
  if (gain !== null && gain >= edge) return { kind: 'f2p', last: seen, why: 'playing' };
  const quests = [...player.quests.values()];
  if (seen === null && quests.length && !quests.some(quest => quest.members && quest.status !== 'NOT_STARTED')) return { kind: 'f2p', last: null, why: 'never' };
  return { kind: 'unknown', last: seen };
}

const accountNames = { members: 'Members', f2p: 'raczej F2P', unknown: 'nie wiadomo' };

function accountReason({ kind, last, why }) {
  if (kind === 'members') return `Ostatni wpis w dzienniku gry: ${monthDay.format(last)}. Jagex zapisuje je tylko graczom z Members.`;
  if (why === 'playing') return `XP rośnie, a dziennik gry nie ma wpisów od ponad ${membershipDays} dni. Jagex zapisuje je tylko graczom z Members.`;
  if (why === 'never') return 'Brak wpisów w dzienniku gry i questów dla Members.';
  return last === null ? 'Dziennik gry jest pusty, więc nie widać, czy postać ma Members.'
    : `Ostatni wpis w dzienniku gry: ${monthDay.format(last)}. To za dawno, żeby wiedzieć, czy postać nadal ma Members.`;
}

const isFreeAccount = player => player.account?.kind === 'f2p';

// Filtr F2P włącza się sam u postaci bez Members; wybór gracza jest ważniejszy i zostaje zapamiętany dla nicku.
const accessKey = name => 'rs-helper:quest-access:' + nickKey(name);
const accessMemory = new Map();
function questAccess(player) {
  const name = player.snapshot.playerData.name;
  let saved = accessMemory.get(nickKey(name));
  if (!saved) {
    try { saved = localStorage.getItem(accessKey(name)); } catch { /* Bez pamięci działa samo rozpoznanie. */ }
  }
  return ['all', 'F2P'].includes(saved) ? saved : isFreeAccount(player) ? 'F2P' : 'all';
}
function saveQuestAccess(player, value) {
  const name = player.snapshot.playerData.name;
  accessMemory.set(nickKey(name), value);
  try { localStorage.setItem(accessKey(name), value); } catch { /* Wybór działa do końca wizyty. */ }
}
