const PAGES_ORIGIN = 'https://zeth888.github.io';
const JAGEX = 'https://secure.runescape.com';
const JAGEX_USER_AGENT = 'RS Helper (https://github.com/zetH888/rs-helper)';
const ADVENTURERS_LOG = '/m=adventurers-log/api/v1';
const UPSTREAM_TIMEOUT_MS = 8_000;
const SUCCESS_TTL = 300;
const ERROR_TTL = 45;
const ERROR = {
  invalid_name: 400,
  player_not_found: 404,
  profile_private: 403,
  rate_limited: 429,
  upstream_error: 502,
  upstream_timeout: 504,
};

function nickname(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9 _-]{1,12}$/.test(value) ||
      !/[A-Za-z0-9]/.test(value)) return null;
  // Dla Jagexa spacja, podkreślenie i myślnik w nicku to ten sam znak.
  return value.trim().replace(/[ _-]+/g, ' ').trim().toLowerCase();
}

function allowedOrigin(origin, env) {
  if (origin === PAGES_ORIGIN) return origin;
  if (env.ALLOW_LOCALHOST === 'true' && /^https?:\/\/localhost(?::\d+)?$/.test(origin ?? '')) {
    return origin;
  }
  return null;
}

function reply(payload, status, origin, { cache = 'BYPASS', retryAfter } = {}) {
  const headers = {
    'Cache-Control': 'no-store',
    'X-Cache': cache,
    Vary: 'Origin',
  };
  if (retryAfter) headers['Retry-After'] = retryAfter;
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Expose-Headers'] = 'X-Cache, Retry-After';
  }
  return Response.json(payload, { status, headers });
}

function fail(code) {
  return { status: ERROR[code], payload: { error: code } };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readUpstream(fetchUpstream, path, signal, hiscores = false) {
  try {
    const response = await fetchUpstream(JAGEX + path, {
      headers: { Accept: 'application/json', 'User-Agent': JAGEX_USER_AGENT },
      redirect: 'manual',
      signal,
    });
    if (response.status >= 300 && response.status < 400) return { error: 'upstream_error' };
    if (response.status === 429) return { error: 'rate_limited' };
    if (response.status === 504) return { error: 'upstream_timeout' };
    if (hiscores && response.status === 404) return { error: 'player_not_found' };

    const data = await response.json();
    if (data?.error === 'PROFILE_PRIVATE' || data?.error === 'PLAYER_PROFILE_PRIVATE') {
      return { error: 'profile_private' };
    }
    if (!hiscores && (data?.error === 'PLAYER_NOT_MEMBER' || data?.error === 'PLAYER_NOT_FOUND')) {
      // The Log's 404 can also mean hidden; Hiscores establishes whether we can show skills.
      return { data: {} };
    }
    if (!response.ok || !isObject(data) || data.error) return { error: 'upstream_error' };
    return { data };
  } catch {
    return { error: signal.aborted ? 'upstream_timeout' : 'upstream_error' };
  }
}

function hiscoreSkills(entries) {
  if (!Array.isArray(entries)) return null;
  const skills = entries.filter(skill => skill?.id !== 0);
  if (!skills.length || skills.some(skill => !Number.isInteger(skill?.id) ||
      typeof skill.name !== 'string' || !Number.isInteger(skill.level) || !Number.isInteger(skill.xp))) {
    return null;
  }
  return Object.fromEntries(skills.map(skill => {
    const entry = { level: Math.max(0, skill.level), fine_xp: Math.max(0, skill.xp) * 10 };
    // Jagex marks an unranked skill with -1; the site shows a rank only when there is one.
    if (Number.isInteger(skill.rank) && skill.rank > 0) entry.rank = skill.rank;
    return [skill.name, entry];
  }));
}

// HiScores leave out many real characters. The Adventurer's Log still returns all their skills, without ranks.
function logSkills(skills) {
  if (!isObject(skills)) return null;
  const entries = Object.entries(skills);
  if (!entries.length || entries.some(([, skill]) => !Number.isInteger(skill?.level) || !Number.isFinite(skill.fine_xp))) return null;
  return Object.fromEntries(entries.map(([name, skill]) =>
    [name, { level: Math.max(0, skill.level), fine_xp: Math.max(0, skill.fine_xp) }]));
}

// Overall rank and minigame scores, which the site shows on the profile and in duels.
// Older pages ignore this field, so it can be added without breaking them.
function hiscoreExtras(data) {
  const overall = Array.isArray(data.skills) ? data.skills.find(skill => skill?.id === 0) : null;
  const ranked = value => Number.isInteger(value) && value > 0 ? value : null;
  const activities = (Array.isArray(data.activities) ? data.activities : [])
    .filter(activity => Number.isInteger(activity?.id) && typeof activity.name === 'string' &&
      Number.isInteger(activity.score) && activity.score >= 0)
    .map(activity => ({ id: activity.id, name: activity.name, rank: ranked(activity.rank), score: activity.score }));
  return {
    overall: overall && Number.isInteger(overall.level) && Number.isInteger(overall.xp)
      ? { rank: ranked(overall.rank), level: overall.level, xp: overall.xp } : null,
    activities,
  };
}

async function lookup(name, fetchUpstream, timeoutMs) {
  const encoded = encodeURIComponent(name);
  const signal = AbortSignal.timeout(timeoutMs);
  const [hiscores, profile, events] = await Promise.all([
    readUpstream(fetchUpstream, '/m=hiscore/index_lite.json?player=' + encoded, signal, true),
    readUpstream(fetchUpstream, ADVENTURERS_LOG + '/playerData/' + encoded + '?includeSkills=true&includeQuests=true', signal),
    readUpstream(fetchUpstream, ADVENTURERS_LOG + '/playerEvents/' + encoded, signal),
  ]);
  const unlisted = hiscores.error === 'player_not_found';
  if (hiscores.error && !unlisted) return fail(hiscores.error);
  if (unlisted && profile.error) return fail(profile.error);
  const skills = unlisted ? logSkills(profile.data.skills) : hiscoreSkills(hiscores.data.skills);
  if (unlisted && !skills) return fail('player_not_found');
  if (!skills) return fail('upstream_error');
  if (!Object.values(skills).some(skill => skill.fine_xp >= 10)) return fail('player_not_found');
  if (profile.error || events.error) return fail(profile.error ?? events.error);

  const data = profile.data;
  const log = events.data;
  if (data.name !== undefined && (nickname(data.name) !== name ||
      (!isObject(data.quests) && !Array.isArray(data.quests)))) return fail('upstream_error');
  if (log.name !== undefined && (nickname(log.name) !== name || !Array.isArray(log.events))) {
    return fail('upstream_error');
  }

  return {
    status: 200,
    payload: {
      playerData: { ...data, name: data.name ?? log.name ?? name, skills },
      playerEvents: log,
      // null: the character is not in the HiScores at all.
      hiscores: unlisted ? null : hiscoreExtras(hiscores.data),
      updatedAtUtc: new Date().toISOString(),
    },
  };
}

function cacheEntry(request, name) {
  const key = new URL(request.url);
  // v2: odpowiedzi z rangami i minigrami; stare wpisy bez nich nie wracają z pamięci.
  key.pathname = '/_cache/player-v2';
  key.search = '';
  key.searchParams.set('nick', name);
  return new Request(key);
}

export function createWorker(options = {}) {
  return {
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      const origin = allowedOrigin(request.headers.get('Origin'), env);
      if (url.pathname !== '/api/player') return reply({ error: 'route_not_found' }, 404, origin);
      if (request.method === 'OPTIONS') {
        if (!origin) return reply({ error: 'origin_not_allowed' }, 403, origin);
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Max-Age': '600',
            Vary: 'Origin',
          },
        });
      }
      if (request.method !== 'GET') return reply({ error: 'method_not_allowed' }, 405, origin);

      const name = nickname(url.searchParams.get('nick'));
      if (!name || url.searchParams.getAll('nick').length !== 1) {
        const { status, payload } = fail('invalid_name');
        return reply(payload, status, origin);
      }

      if (env.PLAYER_LIMIT) {
        const key = request.headers.get('CF-Connecting-IP') ?? 'local';
        const { success } = await env.PLAYER_LIMIT.limit({ key });
        if (!success) {
          const { status, payload } = fail('rate_limited');
          return reply(payload, status, origin, { retryAfter: '60' });
        }
      }

      const cache = options.cache ?? globalThis.caches?.default;
      const key = cacheEntry(request, name);
      const hit = await cache?.match(key).catch(() => undefined);
      if (hit) {
        const { payload, status } = await hit.json();
        return reply(payload, status, origin, { cache: 'HIT', retryAfter: status === 429 ? '45' : undefined });
      }

      const result = await lookup(name, options.fetchUpstream ?? ((input, init) => globalThis.fetch(input, init)),
        options.timeoutMs ?? UPSTREAM_TIMEOUT_MS);
      const ttl = result.status === 200 ? SUCCESS_TTL : ERROR_TTL;
      if (cache) {
        // Store the status inside a cacheable response, with no request-specific CORS headers.
        await cache.put(key, Response.json(result, {
          headers: { 'Cache-Control': 'public, max-age=' + ttl },
        })).catch(() => {});
      }
      return reply(result.payload, result.status, origin,
        { cache: 'MISS', retryAfter: result.status === 429 ? String(ttl) : undefined });
    },
  };
}

export default createWorker();
