'use strict';

// Members czy F2P. Jagex nie podaje wprost, czy postać ma teraz Members. Sam świeży wpis w dzienniku gry niczego nie
// dowodzi: od 12.12.2026 mają je też konta, które grają za darmo (sprawdzone na klanach F2P 26.12.2026). Rozstrzyga to, czego darmowe konto nie zrobi:
// skille i questy dla Members. Darmowe konto dochodzi w tych skillach najwyżej do podanych poziomów
// (rs.runescape.com/news/19771-what-happens-at-the-end-of-the-free-membership-trial).
const freeSkillCaps = {
  Agility: 5, Herblore: 5, Thieving: 5, Slayer: 5, Farming: 5, Hunter: 5, Summoning: 5, Divination: 5, Invention: 5,
  Construction: 20, Archaeology: 20, Necromancy: 20,
};
const membershipDays = 30;
// Od 2 do 12 grudnia 2026 każdy mógł grać jak Members bez płacenia, więc tamte postępy nic nie mówią o koncie.
const freeTrial = [Date.parse('2026-12-02T13:00:00Z'), Date.parse('2026-12-12T13:00:00Z')];
const inFreeTrial = time => time >= freeTrial[0] && time < freeTrial[1];
const beyondFree = (skill, level) => skill in freeSkillCaps && finite(level) && level > freeSkillCaps[skill];

// Wpis, który powstaje tylko w grze z Members: awans lub próg XP ponad darmowy limit albo ukończony quest dla Members.
function membersEvent({ type, text = '', details = '' }, memberQuests) {
  const level = type === 'rs_plog_levelup_count' && details.match(/^I levelled my (.+?) skill, I am now level (\d+)\.$/);
  if (level) return beyondFree(level[1], Number(level[2]));
  const xp = type === 'rs_plog_xp_milestone' && text.match(/^(\d+)XP in (.+?)\.?$/);
  if (xp) return beyondFree(xp[2], virtualLevel(xp[2], Number(xp[1])));
  const quest = type === 'rs_plog_quest' && text.match(/^Quest complete: (.+?)\.*$/);
  return Boolean(quest) && memberQuests.has(searchKey(quest[1]));
}

// Ostatni przyrost XP widoczny w odczytach, dla podanych skilli. Zwraca początek okresu, w którym XP przybyło.
function lastXPGain(readings, names) {
  for (let i = readings.length - 1; i > 0; i--) {
    const [then, now] = [readings[i - 1], readings[i]];
    if (names.some(name => finite(now.skills?.[name]) && finite(then.skills?.[name]) && xpGain(now, then, name) > 0)) {
      return Date.parse(then.at);
    }
  }
  return null;
}

// kind: 'members' (robi coś, na co darmowe konto nie pozwala), 'likely', 'f2p' (oba to domysły) albo 'unknown'.
function accountStatus(player, events) {
  const edge = Date.parse(player.current.at) - membershipDays * dayMs;
  const quests = [...player.quests.values()].filter(quest => quest.members);
  const memberQuests = new Set(quests.map(quest => searchKey(quest.title)));
  const newest = list => list.length ? Math.max(...list.map(event => Date.parse(event.date))) : null;
  const proof = newest(events.filter(event => !inFreeTrial(Date.parse(event.date)) && membersEvent(event, memberQuests)));
  if (proof !== null && proof >= edge) return { kind: 'members', last: proof };
  // Przed okresem próbnym dziennik zapisywał się tylko graczom z Members, więc tam wystarczy każdy wpis.
  const old = newest(events.filter(event => Date.parse(event.date) < freeTrial[0]));
  if (old !== null && old >= edge) return { kind: 'members', last: old, why: 'log' };
  const { levels } = player.current;
  const names = Object.keys(freeSkillCaps);
  const trained = names.filter(name => beyondFree(name, levels[name]));
  const gain = lastXPGain(player.readings, trained);
  if (gain !== null && gain >= edge && !inFreeTrial(gain)) return { kind: 'members', last: gain, why: 'xp' };
  // Same questy rozpoczęte nie wystarczą: gra sama rozpoczyna niektóre miniquesty także darmowym kontom.
  if (!trained.length && !quests.some(quest => quest.status === 'COMPLETED')) {
    return { kind: names.some(name => finite(levels[name])) ? 'f2p' : 'unknown', last: null };
  }
  const last = newest(events);
  return last !== null && last >= edge ? { kind: 'likely', last } : { kind: 'unknown', last };
}

const accountNames = { members: 'Members', likely: 'raczej Members', f2p: 'raczej F2P', unknown: 'nie wiadomo' };

function accountReason({ kind, last, why }) {
  if (why === 'xp') return 'Przybywa XP w skillu dla Members, ponad limit darmowych kont.';
  if (why === 'log') return `Wpis w dzienniku gry: ${monthDay.format(last)}. Wtedy zapisywał się tylko graczom z Members.`;
  if (kind === 'members') return `Postęp w skillach lub questach dla Members: ${monthDay.format(last)}.`;
  if (kind === 'likely') return `Postać rozwinęła skille lub questy dla Members i grała ${monthDay.format(last)}, ale nie widać, czy ma Members teraz.`;
  if (kind === 'f2p') return 'Żaden skill dla Members nie przekracza limitu darmowych kont i żaden quest dla Members nie jest ukończony.';
  return last === null ? 'Dziennik gry jest pusty, więc nie widać, czy postać ma teraz Members.'
    : `Postać miała kiedyś Members, ale od dawna nie widać jej postępów. Ostatni wpis w dzienniku gry: ${monthDay.format(last)}.`;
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
