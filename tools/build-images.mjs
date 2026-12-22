/**
 * Draws the plugin's static images with its own key renderer, so the action
 * list and a freshly dropped key look exactly like the live ones.
 *
 *   node tools/build-images.mjs                 images/action-*.png, default-*.png
 *   node tools/build-images.mjs --decks         docs/*.png, the README's two decks
 *   node tools/build-images.mjs --keys <dir>    every key state, for checking by eye
 *
 * Needs Google Chrome or Chromium (set CHROME to its path if it isn't found).
 * The plugin and Relay icons are the suite's own app icons, not drawn here.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'com.juanpena.obscontrol.sdPlugin');

const CHROME = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
].find((p) => p && fs.existsSync(p));
if (!CHROME) throw new Error('Chrome not found. Set CHROME to its path.');

const key = (k) => ['renderKey', k];
const unset = (label, glyph) => ['renderUnconfigured', label, glyph];
const status = (s) => ['renderRelayStatus', { reachable: true, status: 'live', downCount: 0, viewers: 1284, run: '1:42:17', ...s }];
const dest = (d) => ['renderRelayDestination', { reachable: true, live: false, down: false, viewers: null, ...d }];

const PLUGIN_IMAGES = {
  'action-scene': key({ glyph: 'fallback:scene' }),
  'action-audio': key({ glyph: 'fallback:mic' }),
  'action-stream': key({ glyph: 'ctrl-livestream' }),
  'action-record': key({ glyph: 'ctrl-record' }),
  'action-recordpause': key({ glyph: 'ctrl-record-pause' }),
  'action-virtualcam': key({ glyph: 'ctrl-virtualcam' }),
  'action-refreshbrowser': key({ glyph: 'ctrl-refresh-browser' }),
  'default-scene': unset('Pick a scene'),
  'default-audio': unset('Pick audio', 'fallback:mic'),
  'default-stream': key({ glyph: 'ctrl-livestream' }),
  'default-record': key({ glyph: 'ctrl-record' }),
  'default-recordpause': key({ glyph: 'ctrl-record-pause' }),
  'default-virtualcam': key({ glyph: 'ctrl-virtualcam' }),
  'default-refreshbrowser': unset('Pick a source', 'ctrl-refresh-browser'),
  'default-relaystatus': unset('Link Relay', 'ctrl-livestream'),
  'default-relaydest': unset('Link Relay', 'ctrl-livestream')
};

// Row by row: 15 keys, then the S15's three info badges.
const DEMO_KEYS = {
  'key-00': key({ glyph: 'scene-starting', name: 'Starting' }),
  'key-01': key({ glyph: 'scene-justchatting', name: 'Just chatting', tone: 'on' }),
  'key-02': key({ glyph: 'scene-cs2', name: 'CS2' }),
  'key-03': key({ glyph: 'scene-dev', name: 'Dev' }),
  'key-04': key({ glyph: 'scene-brb', name: 'Be right back' }),
  'key-05': key({ glyph: 'scene-dj', name: 'DJ booth' }),
  'key-06': key({ glyph: 'scene-crowd', name: 'Crowd' }),
  'key-07': key({ glyph: 'scene-irl-cam1', name: 'IRL cam 1' }),
  'key-08': key({ glyph: 'fallback:speaker', name: 'Desktop', tone: 'on' }),
  'key-09': key({ glyph: 'fallback:mic', name: 'Mic', tone: 'off', muted: true }),
  'key-10': key({ glyph: 'ctrl-livestream', tone: 'air', timer: '1:42:17', word: 'Live' }),
  'key-11': key({ glyph: 'ctrl-record', tone: 'recording', timer: '42:08', word: 'Recording' }),
  'key-12': key({ glyph: 'ctrl-virtualcam', name: 'Virtual cam' }),
  'key-13': key({ glyph: 'ctrl-refresh-browser', name: 'Alerts' }),
  'key-14': key({ glyph: 'scene-ending', name: 'Ending' }),
  'info-0': status({}),
  'info-1': status({ mode: 'viewers' }),
  'info-2': dest({ name: 'Twitch', live: true, viewers: 812 }),
  // Not on the decks: the rest of the states, for checking by eye.
  'state-offline': ['renderOffline'],
  'state-paused': key({ glyph: 'ctrl-record-pause', tone: 'paused', timer: '42:08', word: 'Paused' }),
  'state-timer': key({ glyph: 'ctrl-record-pause', timer: '1:42:08' }),
  'state-long': key({ glyph: 'fallback:mic', name: 'Elgato Wave:3 Microphone', tone: 'on' }),
  'state-slash': key({ glyph: 'scene-dj', muted: true, tone: 'off', name: 'Music' }),
  'relay-down': status({ downCount: 2 }),
  'relay-test': status({ testMode: true, run: '04:11' }),
  'relay-off': status({ status: 'offline' }),
  'relay-start': status({ status: 'starting' }),
  'relay-nolink': status({ reachable: false }),
  'relay-revoked': status({ reachable: false, revoked: true }),
  'dest-down': dest({ name: 'YouTube', down: true, phase: 'retrying' }),
  'dest-connecting': dest({ name: 'Kick', phase: 'connecting' }),
  'dest-idle': dest({ name: 'Instagram', phase: 'idle' }),
  'info-stream': ['renderReadout', { band: 'recording', state: 'Recording', main: '42:08', figure: true, detail: 'Record' }],
  'info-scene': key({ glyph: 'scene-cs2', name: 'CS2', info: true, tone: 'on' }),
  'dest-long': dest({ name: 'YouTube Vertical', live: true, viewers: 12900 }),
  'dest-missing': dest({ name: 'Trovo', missing: true }),
  ...Object.fromEntries(['ctrl-disconnected', 'scene-c4', 'scene-chatting', 'scene-comingback', 'scene-dj-roof',
    'scene-irl-cam2', 'scene-meta', 'scene-roaming', 'fallback:speakerQuiet'].map((g) => [`glyph-${g.replace(':', '-')}`, key({ glyph: g })]))
};

/** Write a page to a scratch folder, use it, and clean up. */
function withPage(html, use) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ctd-images-'));
  try {
    fs.writeFileSync(path.join(work, 'page.html'), html);
    return use(pathToFileURL(path.join(work, 'page.html')).href, path.join(work, 'profile'));
  } finally {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function chrome(profile, url, flags) {
  return execFileSync(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--force-color-profile=srgb',
    `--user-data-dir=${profile}`, '--virtual-time-budget=8000', ...flags, url
  ], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
}

function draw(jobs) {
  const src = (file) => pathToFileURL(path.join(PLUGIN, file)).href;
  const font = fs.readFileSync(path.join(PLUGIN, 'fonts/HankenGrotesk-Variable.woff2')).toString('base64');
  const dom = withPage(`<!doctype html><meta charset="utf-8">
    <style>@font-face{font-family:"Hanken Grotesk";font-weight:100 900;src:url(data:font/woff2;base64,${font})}</style>
    <pre id="out"></pre>
    <script src="${src('plugin/glyphs.js')}"></script><script src="${src('plugin/draw.js')}"></script>
    <script>
      const fns = { renderKey, renderUnconfigured, renderOffline, renderReadout, renderRelayStatus, renderRelayDestination };
      document.fonts.load('600 40px "Hanken Grotesk"').then(() => {
        const out = {};
        for (const [name, [fn, ...args]] of Object.entries(${JSON.stringify(jobs)})) out[name] = fns[fn](...args);
        document.getElementById('out').textContent = JSON.stringify(out);
      });
    </script>`, (url, profile) => chrome(profile, url, ['--dump-dom']));
  const json = /<pre id="out">(.*?)<\/pre>/s.exec(dom);
  if (!json || !json[1]) throw new Error('Chrome drew nothing.');
  return JSON.parse(json[1]);
}

/** The README's decks: flat front views with the drawn keys on them. */
function decks(images, dir) {
  const keys = Object.keys(images).filter((k) => k.startsWith('key-')).sort();
  const img = (k) => `<img src="${images[k]}" alt="">`;
  const grid = `<div class="keys">${keys.map(img).join('')}</div>`;
  const css = `
    * { box-sizing: border-box; margin: 0 }
    body { width: 1200px; height: 760px; display: grid; place-items: center; background: #1c1f23 }
    .deck { display: flex; background: #08090a; border: 1px solid #33383e; box-shadow: 0 24px 48px rgba(0, 0, 0, .45), inset 0 1px 0 #2b3035 }
    .keys { display: grid; grid-template-columns: repeat(5, 134px); }
    img { display: block; width: 100%; aspect-ratio: 1 }
    .keys img { box-shadow: 0 0 0 3px #000, 0 0 0 4px #3a4047 }
    .s15 { padding: 82px 58px 64px; gap: 38px; border-radius: 40px }
    .s15 .keys { gap: 30px }
    .s15 .keys img { border-radius: 16px }
    .s15 .info { display: grid; align-content: space-between; width: 134px; padding: 6px; background: #000; box-shadow: 0 0 0 1px #262a2f }
    .classic { padding: 66px 62px; border-radius: 64px }
    .classic .keys { gap: 36px }
    .classic .keys img { border-radius: 24px }`;
  const page = (body) => `<!doctype html><meta charset="utf-8"><style>${css}</style>${body}`;
  const pages = {
    'streonor-s15': page(`<div class="deck s15">${grid}<div class="info">${['info-0', 'info-1', 'info-2'].map(img).join('')}</div></div>`),
    'classic-15-key': page(`<div class="deck classic">${grid}</div>`)
  };
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, html] of Object.entries(pages)) {
    withPage(html, (url, profile) => chrome(profile, url, [
      '--window-size=1200,760', '--force-device-scale-factor=2', '--hide-scrollbars',
      `--screenshot=${path.join(dir, `${name}.png`)}`]));
  }
  console.log(`${Object.keys(pages).length} decks -> ${path.relative(process.cwd(), dir)}`);
}

const at = process.argv.indexOf('--keys');
if (process.argv.includes('--decks')) {
  decks(draw(DEMO_KEYS), path.join(ROOT, 'docs'));
  process.exit(0);
}
const [jobs, dir] = at > 0
  ? [DEMO_KEYS, path.resolve(process.argv[at + 1])]
  : [PLUGIN_IMAGES, path.join(PLUGIN, 'images')];

fs.mkdirSync(dir, { recursive: true });
const images = draw(jobs);
for (const [name, url] of Object.entries(images)) {
  fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
console.log(`${Object.keys(images).length} images -> ${path.relative(process.cwd(), dir) || '.'}`);
