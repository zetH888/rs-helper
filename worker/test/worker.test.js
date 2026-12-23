import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createWorker } from '../src/index.js';

const fixtures = JSON.parse(readFileSync(new URL('../../tests/fixtures/vps-structures.json', import.meta.url)));
const ORIGIN = 'https://zeth888.github.io';
const testUrl = new URL('https://worker.example/api/player');

function request(nick = 'Vicky_y', { origin = ORIGIN, ...init } = {}) {
  const url = new URL(testUrl);
  url.searchParams.set('nick', nick);
  return new Request(url, { ...init, headers: { Origin: origin, ...init.headers } });
}

function mockUpstream(sample = fixtures.demo.payload, results = {}) {
  const calls = [];
  const { playerData, playerEvents } = sample;
  const { skills, ...profile } = playerData;
  const data = {
    hiscores: { skills: [{ id: 0, name: 'Overall', level: 2, xp: 3 },
      ...Object.entries(skills).map(([name, skill], index) => ({
        id: index + 1, name, level: skill.level, xp: skill.fine_xp / 10,
      }))] },
    profile,
    events: playerEvents,
  };
  return {
    calls,
    fetchUpstream: async (target, init) => {
      const url = new URL(target);
      calls.push({ url, init });
      const endpoint = url.pathname.startsWith('/m=hiscore/') ? 'hiscores'
        : url.pathname.includes('/playerData/') ? 'profile' : 'events';
      if (results[endpoint]) return results[endpoint](init);
      return Response.json(data[endpoint]);
    },
  };
}

function mockCache() {
  const responses = new Map();
  return {
    responses,
    match: async key => responses.get(key.url)?.clone(),
    put: async (key, response) => responses.set(key.url, response.clone()),
  };
}

test('sprawdza ścieżkę, metodę i nick przed odpytywaniem Jagex', async () => {
  const upstream = mockUpstream();
  const worker = createWorker(upstream);
  for (const name of ['', 'bad!', '___', 'przyklad-1234', 'Vicky\ny']) {
    const response = await worker.fetch(request(name));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: fixtures.invalid.error });
  }
  assert.equal((await worker.fetch(new Request('https://worker.example/'))).status, 404);
  assert.equal((await worker.fetch(request('Vicky_y', { method: 'POST' }))).status, 405);
  assert.equal((await worker.fetch(new Request(testUrl + '?nick=a&nick=b'))).status, 400);
  assert.equal(upstream.calls.length, 0);
});

test('zwraca dane VPS i zachowuje jednostki XP dla dwóch postaci', async () => {
  for (const [nick, fixture] of [['Vicky_y', fixtures.demo], ['Player Two', fixtures.public]]) {
    const upstream = mockUpstream(fixture.payload);
    const response = await createWorker(upstream).fetch(request(nick));
    assert.equal(response.status, fixture.status);
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ['playerData', 'playerEvents', 'hiscores', 'updatedAtUtc']);
    assert.deepEqual(body.hiscores, { overall: { rank: null, level: 2, xp: 3 }, activities: [] });
    assert.deepEqual(body.playerData, fixture.payload.playerData);
    assert.deepEqual(body.playerEvents, fixture.payload.playerEvents);
    assert.ok(Number.isFinite(Date.parse(body.updatedAtUtc)));
    assert.equal(upstream.calls.length, 3);
    const signals = upstream.calls.map(call => call.init.signal);
    assert.ok(signals.every(signal => signal === signals[0]));
    assert.ok(upstream.calls.every(call => call.init.redirect === 'manual'));
    assert.equal(upstream.calls[0].url.searchParams.get('player'), nick.toLowerCase().replace('_', ' '));
    assert.equal(upstream.calls[1].url.searchParams.get('includeQuests'), 'true');
  }
});

test('dopuszcza Pages i włączony localhost oraz wystawia nagłówek X-Cache', async () => {
  const worker = createWorker(mockUpstream());
  const pages = await worker.fetch(request('Vicky_y', { method: 'OPTIONS' }));
  assert.equal(pages.status, 204);
  assert.equal(pages.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.match(pages.headers.get('Access-Control-Allow-Methods'), /GET/);
  const local = request('Vicky_y', { method: 'OPTIONS', origin: 'http://localhost:8000' });
  assert.equal((await worker.fetch(local)).status, 403);
  const development = await worker.fetch(local, { ALLOW_LOCALHOST: 'true' });
  assert.equal(development.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8000');
  const denied = await worker.fetch(request('Vicky_y', { origin: 'https://localhost.example' }),
    { ALLOW_LOCALHOST: 'true' });
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
  const pagesGet = await worker.fetch(request());
  assert.equal(pagesGet.headers.get('Vary'), 'Origin');
  assert.match(pagesGet.headers.get('Access-Control-Expose-Headers'), /X-Cache/);
});

test('współdzieli cache dla równoważnych nicków bez przenoszenia CORS', async () => {
  const cache = mockCache();
  const upstream = mockUpstream();
  const worker = createWorker({ ...upstream, cache });
  const first = await worker.fetch(request('Vicky_y'));
  const second = await worker.fetch(request('VICKY Y', { origin: 'https://other.example' }));
  assert.equal(first.headers.get('X-Cache'), 'MISS');
  assert.equal(second.headers.get('X-Cache'), 'HIT');
  assert.equal(second.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(first.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await second.json(), await first.json());
  assert.equal(upstream.calls.length, 3);
  assert.equal([...cache.responses.values()][0].headers.get('Cache-Control'), 'public, max-age=300');
});

test('traktuje myślnik w nicku tak jak spację', async () => {
  const response = await createWorker(mockUpstream(fixtures.demo.payload)).fetch(request('VICKY-Y'));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).playerData.name, fixtures.demo.payload.playerData.name);
});

test('zwraca rozróżnialne błędy Jagex i krótko je cache’uje', async () => {
  const cases = [
    [404, fixtures.missing.error, { hiscores: () => new Response('', { status: 404 }) }],
    [403, 'profile_private', { profile: () => Response.json({ error: 'PROFILE_PRIVATE' }, { status: 403 }) }],
    [429, 'rate_limited', { events: () => new Response('', { status: 429 }) }],
    [502, 'upstream_error', { profile: () => new Response('HTML', { status: 502 }) }],
    [502, 'upstream_error', { profile: () => new Response(null, { status: 302 }) }],
    [502, 'upstream_error', { events: () => Response.json({ error: 'INTERNAL_ERROR' }, { status: 500 }) }],
    [502, 'upstream_error', { hiscores: () => Response.json({ skills: [{ id: 1 }] }) }],
    [504, 'upstream_timeout', { profile: () => new Response('', { status: 504 }) }],
  ];
  for (const [status, error, responses] of cases) {
    const cache = mockCache();
    const upstream = mockUpstream(fixtures.demo.payload, responses);
    const worker = createWorker({ ...upstream, cache });
    const first = await worker.fetch(request());
    assert.equal(first.status, status);
    assert.deepEqual(await first.json(), { error });
    const hit = await worker.fetch(request());
    assert.equal(hit.headers.get('X-Cache'), 'HIT');
    assert.deepEqual(await hit.json(), { error });
    assert.equal(upstream.calls.length, 3);
    assert.equal([...cache.responses.values()][0].headers.get('Cache-Control'), 'public, max-age=45');
  }
});

test('udostępnia publiczne statystyki przy niejednoznacznym 404 dziennika', async () => {
  const unavailable = () => Response.json({ error: 'PLAYER_NOT_FOUND' }, { status: 404 });
  const upstream = mockUpstream(fixtures.demo.payload, { profile: unavailable, events: unavailable });
  const response = await createWorker(upstream).fetch(request());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.playerData.skills, fixtures.demo.payload.playerData.skills);
  assert.deepEqual(body.playerEvents, {});
});

test('bierze skille z dziennika, gdy postaci nie ma w HiScores', async () => {
  const { skills, ...profile } = fixtures.demo.payload.playerData;
  const upstream = mockUpstream(fixtures.demo.payload, {
    hiscores: () => new Response('<html>', { status: 404 }),
    profile: () => Response.json({ ...profile, skills }),
  });
  const response = await createWorker(upstream).fetch(request());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.hiscores, null);
  assert.deepEqual(Object.keys(body.playerData.skills), Object.keys(skills));
  for (const [name, skill] of Object.entries(skills)) {
    assert.equal(body.playerData.skills[name].level, skill.level);
    assert.equal(body.playerData.skills[name].fine_xp, skill.fine_xp);
  }
  assert.deepEqual(body.playerEvents, fixtures.demo.payload.playerEvents);
  assert.equal(upstream.calls.find(({ url }) => url.pathname.includes('/playerData/')).url.searchParams.get('includeSkills'), 'true');
});

test('przerywa oczekiwanie po terminie upstreamu', async () => {
  let timer;
  const upstream = mockUpstream(fixtures.demo.payload, {
    events: ({ signal }) => new Promise((resolve, reject) => {
      timer = setTimeout(() => resolve(Response.json({})), 200);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  });
  const response = await createWorker({ ...upstream, timeoutMs: 10 }).fetch(request());
  clearTimeout(timer);
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), { error: 'upstream_timeout' });
});

test('ogranicza ruch według IP bez wykonywania odczytu upstreamu', async () => {
  const upstream = mockUpstream();
  const worker = createWorker(upstream);
  const response = await worker.fetch(request('Vicky_y', { headers: { 'CF-Connecting-IP': '192.0.2.1' } }),
    { PLAYER_LIMIT: { limit: async ({ key }) => {
      assert.equal(key, '192.0.2.1');
      return { success: false };
    } } });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '60');
  assert.equal(response.headers.get('X-Cache'), 'BYPASS');
  assert.equal(upstream.calls.length, 0);
});

test('dodaje rangi umiejętności, rangę ogólną i minigry z HiScores', async () => {
  const upstream = mockUpstream(fixtures.demo.payload, {
    hiscores: () => Response.json({
      skills: [
        { id: 0, name: 'Overall', rank: 6861, level: 3232, xp: 5709998811 },
        { id: 1, name: 'Attack', rank: 367, level: 120, xp: 200000000 },
        { id: 2, name: 'Defence', rank: -1, level: 1, xp: 0 },
      ],
      activities: [
        { id: 2, name: 'Dominion Tower', rank: 155, score: 26445855 },
        { id: 4, name: 'Castle Wars Games', rank: -1, score: 277 },
        { id: 9, name: 'Broken', rank: 1 },
      ],
    }),
  });
  const body = await (await createWorker(upstream).fetch(request())).json();
  assert.deepEqual(body.playerData.skills.Attack, { level: 120, fine_xp: 2_000_000_000, rank: 367 });
  assert.deepEqual(body.playerData.skills.Defence, { level: 1, fine_xp: 0 });
  assert.deepEqual(body.hiscores, {
    overall: { rank: 6861, level: 3232, xp: 5709998811 },
    activities: [
      { id: 2, name: 'Dominion Tower', rank: 155, score: 26445855 },
      { id: 4, name: 'Castle Wars Games', rank: null, score: 277 },
    ],
  });
});
