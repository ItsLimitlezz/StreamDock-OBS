/**
 * Exercises plugin/relay.js unmodified against a mock CTD Relay that answers
 * the routes it uses, shaped as docs/API.md in ItsLimitlezz/ctd-relay says:
 * GET /status, GET /profiles, pairing (POST /pairing, POST /pairing/:id/token),
 * RFC 9457 problem documents, and CORS (Access-Control-Allow-Origin: *).
 */
import fs from 'node:fs';
import http from 'node:http';

const D = new URL('../com.juanpena.obscontrol.sdPlugin/plugin/', import.meta.url).pathname;
new Function(fs.readFileSync(D + 'relay.js', 'utf8') +
  '\n;globalThis.RelayClient = RelayClient; globalThis.normalizeApiBase = normalizeApiBase;')();

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
}

const TOKEN = 'ctd_pat_test';
const relay = {
  session: { status: 'live', startedAt: '2026-10-29T03:00:04Z', title: 'Miami or Bust', testMode: false, viewers: 214 },
  destinations: [
    { id: 'tw', name: 'Twitch', platform: 'twitch', enabled: true, phase: 'live', live: true, down: false,
      stats: { bitrateKbps: 6010 }, viewers: 200, watchUrl: 'https://www.twitch.tv/example' },
    { id: 'ig', name: 'Instagram', platform: 'instagram', enabled: true, phase: 'recovering', live: false, down: true,
      message: 'Instagram ended the live (copyright). Starting a new one…', stats: null, viewers: null },
    { id: 'kk', name: 'Kick', platform: 'kick', enabled: false, phase: 'idle', live: false, down: false }
  ],
  pairApproved: false,
  pairDenied: false,
  seen: []
};

function problem(res, status, code, detail) {
  res.writeHead(status, { 'content-type': 'application/problem+json', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify({ title: code, status, code, detail }));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let body = '';
  for await (const chunk of req) body += chunk;
  relay.seen.push(`${req.method} ${url.pathname}${url.search}`);
  const json = (status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify(obj));
  };
  const authed = req.headers.authorization === `Bearer ${TOKEN}`;

  if (url.pathname === '/api/v1/pairing' && req.method === 'POST') {
    const b = JSON.parse(body);
    relay.lastPairRequest = b;
    return json(201, { pairingId: 'p1', pollSecret: 's3cret', code: 'KQ7-2MX', expiresIn: 600, interval: 0.05,
      approveUrl: 'https://relay.example/settings?tab=api&pair=p1' });
  }
  if (url.pathname === '/api/v1/pairing/p1/token' && req.method === 'POST') {
    if (JSON.parse(body).pollSecret !== 's3cret') return problem(res, 410, 'expired', 'Unknown pairing.');
    if (relay.pairDenied) return problem(res, 403, 'denied', 'Denied.');
    if (!relay.pairApproved) return json(202, { status: 'pending' });
    return json(200, { status: 'approved', token: TOKEN, profileId: null, scopes: ['status:read'] });
  }

  if (!authed) return problem(res, 401, 'unauthenticated', 'Unknown or revoked token.');
  if (url.pathname === '/api/v1/status') {
    return json(200, { session: relay.session, feeds: [], destinations: relay.destinations, platforms: [] });
  }
  if (url.pathname === '/api/v1/profiles') {
    return json(200, { items: [{ id: 'default', name: 'Miami or Bust' }, { id: 'dpr', name: 'DPRTMNT' }] });
  }
  problem(res, 404, 'not_found', 'Nope.');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- address normalising ----------
console.log('\naddress normalising');
check('bare host:port gets http and /api/v1', normalizeApiBase('192.168.1.20:30080') === 'http://192.168.1.20:30080/api/v1');
check('full api url kept', normalizeApiBase('https://relay.example/api/v1/') === 'https://relay.example/api/v1');
check('dock url trimmed to the api', normalizeApiBase('http://nas.local:30080/dock#token=x') === 'http://nas.local:30080/api/v1');
check('empty stays empty', normalizeApiBase('  ') === '');

// ---------- pairing ----------
console.log('\npairing');
const client = new RelayClient();
let changes = 0;
let received = null;
client.onStateChange = () => changes++;
client.onToken = (t) => { received = t; };
await client.startPairing(base.replace('http://', ''), 'CTD OBS Control (Streonor)');
check('pairing asks for status:read only', JSON.stringify(relay.lastPairRequest.scopes) === '["status:read"]');
check('pairing kind is lowercase and short', /^[a-z0-9-]{1,40}$/.test(relay.lastPairRequest.kind), relay.lastPairRequest.kind);
check('code shown while pending', client.pairing.status === 'pending' && client.pairing.code === 'KQ7-2MX');
check('approve link passed through', client.pairing.approveUrl.includes('pair=p1'));
await wait(250);
check('still pending until approved', client.pairing.status === 'pending' && received === null);
relay.pairApproved = true;
await wait(250);
check('token handed over once approved', received && received.token === TOKEN, JSON.stringify(received));
check('token carries the normalised api', received && received.api === `${base}/api/v1`);
check('pairing marked approved', client.pairing.status === 'approved');

const denied = new RelayClient();
denied.onToken = () => {};
relay.pairApproved = false;
relay.pairDenied = true;
await denied.startPairing(base, 'x');
await wait(250);
check('a denial is reported in words', denied.pairing.status === 'error' && /denied/i.test(denied.pairing.message));
relay.pairDenied = false;

// ---------- status ----------
console.log('\nstatus');
client.configure({ api: received.api, token: received.token, profileId: '' });
client.setWanted(true);
await wait(300);
check('reachable with the token', client.reachable && !client.lastError, client.lastError);
check('session read as live', client.live && client.session.title === 'Miami or Bust');
check('start time parsed', client.session.startedAt === Date.parse('2026-10-29T03:00:04Z'));
check('total viewers read', client.viewers === 214);
check('switched-off destinations left out', client.destinations.length === 2);
check('down destination counted', client.downCount === 1);
check('bitrate read from stats', client.destinations[0].bitrateKbps === 6010);
check('watch url kept', client.destinations[0].watchUrl === 'https://www.twitch.tv/example');
check('profiles listed', client.profiles.map((p) => p.name).join(',') === 'Miami or Bust,DPRTMNT');

const before = changes;
await wait(2300);
check('an unchanged poll does not re-render', changes === before, `${changes - before} extra`);
relay.session = { ...relay.session, viewers: 230 };
await wait(2300);
check('a viewer change re-renders', changes > before && client.viewers === 230);

client.configure({ api: received.api, token: received.token, profileId: 'dpr' });
await wait(300);
check('profile goes to Relay as ?profile=', relay.seen.some((s) => s === 'GET /api/v1/status?profile=dpr'));

// ---------- revoked / unreachable ----------
console.log('\nrevoked token, Relay down');
const revoked = new RelayClient();
revoked.onStateChange = () => {};
revoked.configure({ api: base, token: 'ctd_pat_gone', profileId: '' });
await wait(300);
check('revoked token flagged', revoked.tokenRevoked && !revoked.reachable);
check('says what to do', /connect again/i.test(revoked.lastError), revoked.lastError);
const seenBefore = relay.seen.length;
await wait(400);
check('stops polling with a dead token', relay.seen.length === seenBefore);

// The old token's 401 lands after the new token is in: it must not count against it.
const relinked = new RelayClient();
relinked.onStateChange = () => {};
relinked.configure({ api: base, token: 'ctd_pat_gone', profileId: '' });
relinked._get = async function (path) {
  const token = this.config.token;
  if (token !== TOKEN) await wait(150);
  return RelayClient.prototype._get.call({ config: { ...this.config, token } }, path);
};
await wait(50);
relinked.configure({ api: base, token: TOKEN, profileId: '' });
await wait(600);
check('a late answer for the old token is ignored', !relinked.tokenRevoked && relinked.reachable, relinked.lastError);

const offline = new RelayClient();
offline.onStateChange = () => {};
offline.configure({ api: 'http://127.0.0.1:9', token: TOKEN, profileId: '' });
await wait(500);
check('unreachable Relay reported', !offline.reachable && /couldn't reach/i.test(offline.lastError), offline.lastError);

for (const c of [client, revoked, relinked, offline]) c.configure({ api: '', token: '', profileId: '' });
server.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
