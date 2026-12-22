/**
 * Exercises plugin/obs.js unmodified against the mock server.
 */
import fs from 'node:fs';
import { start, registerClients, state } from './mock-obs.mjs';

const D = new URL('../com.juanpena.obscontrol.sdPlugin/plugin/', import.meta.url).pathname;
new Function(
  fs.readFileSync(D + 'sha256.js', 'utf8') + '\n' +
  fs.readFileSync(D + 'obs.js', 'utf8') + '\n' +
  ';globalThis.ObsClient = ObsClient;'
)();

const PORT = 47455;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function check(name, condition, detail) {
  if (condition) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
}

const srv = await start(PORT);
registerClients(srv.clients);

// ---------- 1. auth + initial state ----------
console.log('\nhandshake and initial state');
const obs = new globalThis.ObsClient();
let stateChanges = 0;
obs.onStateChange = () => stateChanges++;
obs.configure({ host: '127.0.0.1', port: PORT, password: srv.PASSWORD });
await wait(700);

check('authenticated and identified', obs.connected);
check('scene list read', obs.scenes.length === 4, `got ${obs.scenes.length}`);
check('scenes reversed to UI order', obs.scenes[0] === '3 - DJ Deck', obs.scenes.join(','));
check('current scene read', obs.currentScene === 'Starting Soon', String(obs.currentScene));
check('only audio-capable inputs listed', obs.inputs.length === 3, obs.inputs.join(','));
check('non-audio inputs filtered out', !obs.inputs.includes('Text Source'));
check('mute state read', obs.muted['Desktop Audio'] === true && obs.muted['Mic/Aux'] === false,
  JSON.stringify(obs.muted));
check('stream state read', obs.streaming === false);
check('record state read', obs.recording === false);

// ---------- 2. commands drive OBS and events come back ----------
console.log('\ncommands and events');
await obs.setScene('Hold');
await wait(200);
check('scene switch applied in OBS', state.currentScene === 'Hold');
check('scene change reflected locally', obs.currentScene === 'Hold', String(obs.currentScene));

await obs.toggleMute('Mic/Aux');
await wait(200);
check('mute toggled in OBS', state.inputs['Mic/Aux'] === true);
check('mute event reflected locally', obs.muted['Mic/Aux'] === true);

await obs.toggleStream();
await wait(200);
check('stream toggled', obs.streaming === true && state.streaming === true);

await obs.toggleRecord();
await wait(200);
check('record toggled', obs.recording === true && state.recording === true);

// ---------- 3. externally-driven change (OBS UI, not the deck) ----------
console.log('\nchange made in OBS itself');
const before = stateChanges;
srv.broadcast({ op: 5, d: { eventType: 'CurrentProgramSceneChanged', eventData: { sceneName: 'Ended' } } });
await wait(200);
check('external scene change picked up', obs.currentScene === 'Ended');
check('tiles told to re-render', stateChanges > before);

// ---------- 3b. new actions ----------
console.log('\nvirtual camera, record pause, refresh browser');
check('browser sources listed', obs.browserSources.join(',') === 'Alerts Overlay,Browser Source',
  obs.browserSources.join(','));

await obs.toggleVirtualCam();
await wait(200);
check('virtual cam toggled', obs.virtualCam === true && state.virtualCam === true);

await obs.toggleRecordPause();          // recording is already running from step 2
await wait(200);
check('recording paused', obs.recordPaused === true, `client=${obs.recordPaused} server=${state.recordPaused}`);
await obs.toggleRecordPause();
await wait(200);
check('recording resumed', obs.recordPaused === false);

await obs.refreshBrowserSource('Alerts Overlay');
await wait(200);
check('browser source refreshed with cache bust',
  state.refreshed.includes('Alerts Overlay:refreshnocache'), state.refreshed.join(','));

// ---------- 3c. live/record timers ----------
console.log('\nelapsed-time counters');
check('ticker started while live', obs._tickTimer !== null);
state.streamDuration = 3_725_000;      // 1:02:05
state.recordDuration = 95_000;         // 00:01:35
await wait(1400);
check('stream duration read', obs.streamDuration === 3_725_000, String(obs.streamDuration));
check('record duration read', obs.recordDuration === 95_000, String(obs.recordDuration));

await obs.toggleStream();               // stop streaming
await wait(200);
check('stream duration cleared on stop', obs.streamDuration === 0);
check('ticker still running for the recording', obs._tickTimer !== null);
await obs.toggleRecord();               // stop recording
await wait(200);
check('ticker stops when nothing is live', obs._tickTimer === null);
check('record duration cleared on stop', obs.recordDuration === 0);

// ---------- 4. scene collection swapped in OBS ----------
console.log('\nscene collection switched');
state.scenes = ['Ending', 'BRB', 'Just Chatting', 'Gaming'];
state.currentScene = 'Just Chatting';
state.inputs = { 'Mic': false, 'Game Audio': false };
srv.broadcast({ op: 5, d: { eventType: 'CurrentSceneCollectionChanged', eventData: { sceneCollectionName: 'Personal' } } });
await wait(400);
check('new scene list read', obs.scenes.includes('Just Chatting') && !obs.scenes.includes('Hold'),
  obs.scenes.join(','));
check('new input list read', obs.inputs.includes('Game Audio') && !obs.inputs.includes('Mic/Aux'),
  obs.inputs.join(','));
check('current scene follows the swap', obs.currentScene === 'Just Chatting', String(obs.currentScene));

// ---------- renamed in OBS ----------
console.log('\nscene and input renamed');
const beforeRename = stateChanges;
obs.onStateChange = () => stateChanges++;
state.scenes = ['Ending', 'BRB', 'Talking', 'Gaming'];
state.currentScene = 'Talking';
srv.broadcast({ op: 5, d: { eventType: 'SceneNameChanged', eventData: { oldSceneName: 'Just Chatting', sceneName: 'Talking' } } });
await wait(300);
check('a renamed scene redraws the keys', stateChanges > beforeRename && obs.currentScene === 'Talking');
const beforeInput = stateChanges;
state.inputs = { 'Host mic': false, 'Game Audio': false };
srv.broadcast({ op: 5, d: { eventType: 'InputNameChanged', eventData: { oldInputName: 'Mic', inputName: 'Host mic' } } });
await wait(300);
check('a renamed input redraws the keys', stateChanges > beforeInput && obs.muted['Host mic'] === false);

// ---------- 5. wrong password ----------
console.log('\nwrong password');
const bad = new globalThis.ObsClient();
bad.configure({ host: '127.0.0.1', port: PORT, password: 'nope' });
await wait(700);
check('rejected, not connected', !bad.connected);
bad.disconnect();

// ---------- 6. no password supplied ----------
console.log('\nno password supplied');
const none = new globalThis.ObsClient();
none.configure({ host: '127.0.0.1', port: PORT, password: '' });
await wait(500);
check('reports that a password is needed', none.lastError === 'OBS needs a password', String(none.lastError));
none.disconnect();

// ---------- 7. OBS goes away, then comes back ----------
console.log('\nOBS restart');
obs.onStateChange = () => stateChanges++;
for (const c of srv.clients) c.destroy();
srv.server.close();
await wait(400);
check('drops to disconnected', !obs.connected);

const srv2 = await start(PORT);
registerClients(srv2.clients);
await wait(3000);   // reconnect backoff
check('reconnects on its own', obs.connected);
check('state re-read after reconnect', obs.scenes.length === 4 && obs.currentScene !== null);

obs.disconnect();
for (const c of srv2.clients) c.destroy();
srv2.server.close();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
