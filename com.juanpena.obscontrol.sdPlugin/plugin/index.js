/**
 * OBS Control - Streonor / StreamDock plugin.
 *
 * Why every key image is drawn by the plugin instead of by the deck software:
 *
 * The usual way to build these actions is to declare two States in manifest.json
 * and call setState() to flip between them. That is exactly what breaks in the
 * plugin this replaces. The deck stores a key's artwork per state, inside the
 * profile, as States[<current state>].Image — but its icon picker only ever
 * writes the state you happen to be looking at. The moment the plugin flips to
 * the other state, the software renders that state's manifest image instead and
 * the picture you chose is gone.
 *
 * So: every action here declares exactly ONE state, setState() is never called,
 * and the plugin owns the image via setImage(). Your icon choice lives in this
 * action's own settings, somewhere the deck software never rewrites.
 */

/* global ObsClient, RelayClient, ICON_DATA, ICON_INDEX, CTD, FONT,
   renderFallback, renderUnconfigured, renderOffline, renderRelayStatus, renderRelayDestination */

const DEFAULT_CONNECTION = { host: "127.0.0.1", port: 4455, password: "" };
const STORAGE_KEY = "ctd-obscontrol.globals";
const RELAY_ACTIONS = ["com.juanpena.obscontrol.relaystatus", "com.juanpena.obscontrol.relaydest"];

let websocket = null;
let pluginUUID = null;
let obs = null;
let relay = null;

// context -> { action, settings, lastKey, renderToken }
const tiles = {};

let iconIndex = [];                 // from icons/icons.json
const iconsById = new Map();
let connection = { ...DEFAULT_CONNECTION };
let animate = true;                 // send GIFs; off = static first frame
let relayConfig = { api: "", token: "", profileId: "" };

// ---------- deck connection ----------

// eslint-disable-next-line no-unused-vars
const connectSocket = connectElgatoStreamDeckSocket;

function connectElgatoStreamDeckSocket(port, uuid, event, info) {
  pluginUUID = uuid;
  restoreLocalGlobals();
  websocket = new WebSocket(`ws://127.0.0.1:${port}`);

  websocket.onopen = () => {
    websocket.send(JSON.stringify({ uuid, event }));
    websocket.send(JSON.stringify({ event: "getGlobalSettings", context: uuid }));
  };

  websocket.onmessage = (e) => {
    let msg;
    try {
      msg = JSON.parse(e.data);
    } catch (err) {
      return;
    }
    handleDeckMessage(msg);
  };

  startObs();
  startRelay();
}

function handleDeckMessage(msg) {
  const { event, context, action, payload } = msg;

  switch (event) {
    case "willAppear":
      tiles[context] = {
        action: action || (payload && payload.action),
        settings: normalize(payload && payload.settings),
        lastKey: null
      };
      updateRelayInterest();
      render(context);
      break;

    case "willDisappear":
      delete tiles[context];
      updateRelayInterest();
      break;

    case "didReceiveSettings":
      applySettings(context, payload && payload.settings);
      break;

    case "didReceiveGlobalSettings":
      applyGlobalSettings(payload && payload.settings);
      break;

    case "sendToPlugin":
      handleFromInspector(context, action, payload);
      break;

    case "keyUp":
      onKeyPress(context);
      break;
  }
}

/**
 * The Property Inspector talks to us directly as well as through setSettings.
 * Some Streonor builds do not forward didReceiveSettings to the plugin, so the
 * inspector always sends both and we take whichever arrives.
 */
function handleFromInspector(context, action, payload) {
  if (!payload) return;

  if (payload.global) applyGlobalSettings(payload.global, true);
  if (payload.settings) applySettings(context, payload.settings);

  // Relay pairing runs here, not in the inspector, so closing the panel while
  // waiting for the admin's approval doesn't lose the token.
  if (payload.relay === "pair") {
    relay.startPairing(payload.api || relayConfig.api, "CTD OBS Control (Streonor)");
  } else if (payload.relay === "cancel") {
    relay.cancelPairing();
    broadcastInspectorState();
  } else if (payload.relay === "disconnect") {
    relay.cancelPairing();
    applyGlobalSettings({ relay: { api: relayConfig.api, token: "", profileId: "" } }, true);
  } else if (payload.relay === "refresh") {
    relay.refreshNow();
  }

  if (payload.request === "state") {
    // The inspector just opened and wants scene/input lists to populate its
    // dropdowns. It cannot reach OBS itself, so we answer on its behalf.
    sendToInspector(context, buildInspectorState());
  }
}

function sendToInspector(context, payload) {
  if (!websocket || websocket.readyState !== WebSocket.OPEN) return;
  websocket.send(JSON.stringify({ event: "sendToPropertyInspector", context, payload }));
}

function buildInspectorState() {
  return {
    connected: !!(obs && obs.connected),
    error: obs ? obs.lastError : null,
    scenes: obs ? obs.scenes : [],
    inputs: obs ? obs.inputs : [],
    browserSources: obs ? obs.browserSources : [],
    connection,
    animate,
    icons: iconIndex,
    relay: relay ? {
      api: relayConfig.api,
      hasToken: !!relayConfig.token,
      profileId: relayConfig.profileId,
      reachable: relay.reachable,
      error: relay.lastError,
      revoked: relay.tokenRevoked,
      status: relay.session ? relay.session.status : null,
      profiles: relay.profiles,
      destinations: relay.destinations.map((d) => ({ id: d.id, name: d.name, platform: d.platform })),
      pairing: relay.pairing && {
        status: relay.pairing.status,
        code: relay.pairing.code || null,
        approveUrl: relay.pairing.approveUrl || null,
        message: relay.pairing.message || null
      }
    } : null
  };
}

function broadcastInspectorState() {
  const state = buildInspectorState();
  for (const context of Object.keys(tiles)) sendToInspector(context, state);
}

// ---------- settings ----------

function normalize(settings) {
  settings = settings || {};
  return {
    sceneName: settings.sceneName || "",
    inputName: settings.inputName || "",
    browserSource: settings.browserSource || "",
    iconId: settings.iconId || "",
    showLabel: !!settings.showLabel,
    showTimer: settings.showTimer !== false,     // on by default for stream/record
    relayMode: settings.relayMode === "viewers" ? "viewers" : "status",
    destinationId: settings.destinationId || "",
    destinationName: settings.destinationName || "",
    // Where the Stream key's clock starts: OBS starting its output, or CTD
    // Relay's session going live (what viewers actually see).
    timerSource: settings.timerSource === "relay" ? "relay" : "obs"
  };
}

function applySettings(context, settings) {
  const tile = tiles[context];
  if (!tile) return;
  tile.settings = normalize(settings);
  updateRelayInterest();
  render(context);
}

/**
 * Merge shared settings: OBS connection, animation, CTD Relay. Keys left out
 * keep their value, so a partial update from the inspector — or global
 * settings saved before Relay existed — never wipes the rest.
 *
 * The plugin is the only writer (`persist`): the inspector sends changes here
 * rather than calling setGlobalSettings itself, so two writers can't drop each
 * other's half. A localStorage copy covers Streonor builds that don't keep a
 * plugin's global settings.
 */
function applyGlobalSettings(settings, persist) {
  settings = settings || {};
  if (settings.connection) {
    const conn = settings.connection;
    connection = {
      host: conn.host || DEFAULT_CONNECTION.host,
      port: conn.port || DEFAULT_CONNECTION.port,
      password: conn.password || ""
    };
  }
  if (typeof settings.animate === "boolean") animate = settings.animate;
  if (settings.relay) {
    relayConfig = {
      api: settings.relay.api !== undefined ? settings.relay.api : relayConfig.api,
      token: settings.relay.token !== undefined ? settings.relay.token : relayConfig.token,
      profileId: settings.relay.profileId !== undefined ? settings.relay.profileId : relayConfig.profileId
    };
  }

  if (obs) obs.configure(connection);
  if (relay) relay.configure(relayConfig);
  if (persist) persistGlobals();
  invalidateAll();
  broadcastInspectorState();
}

function currentGlobals() {
  return { connection, animate, relay: relayConfig };
}

function persistGlobals() {
  const globals = currentGlobals();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(globals));
  } catch (e) { /* storage unavailable: the deck's copy still holds */ }
  if (!websocket || websocket.readyState !== WebSocket.OPEN) return;
  websocket.send(JSON.stringify({ event: "setGlobalSettings", context: pluginUUID, payload: globals }));
}

function restoreLocalGlobals() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved) applyGlobalSettings(saved, false);
  } catch (e) { /* nothing saved, or storage unavailable */ }
}

// ---------- OBS ----------

function startObs() {
  obs = new ObsClient();
  obs.onStateChange = () => {
    renderAll();
    broadcastInspectorState();
  };
  obs.onListsChange = () => broadcastInspectorState();
  obs.configure(connection);
}

// ---------- CTD Relay ----------

function startRelay() {
  relay = new RelayClient();
  relay.onStateChange = () => {
    renderAll();
    broadcastInspectorState();
  };
  relay.onToken = (token) => applyGlobalSettings({ relay: token }, true);
  relay.configure(relayConfig);
  updateRelayInterest();

  // Relay sends the session's start time, not a running clock: count the
  // seconds here so the key's run time ticks between polls.
  setInterval(() => {
    if (!relay.live) return;
    for (const [context, tile] of Object.entries(tiles)) {
      if (tile.action === "com.juanpena.obscontrol.relaystatus" || usesRelayClock(tile)) render(context);
    }
  }, 1000);
}

function updateRelayInterest() {
  if (!relay) return;
  relay.setWanted(Object.values(tiles).some((t) => RELAY_ACTIONS.includes(t.action) || usesRelayClock(t)));
}

function usesRelayClock(tile) {
  return tile.action === "com.juanpena.obscontrol.stream" &&
    tile.settings.timerSource === "relay" && tile.settings.showTimer;
}

/** A destination by id, falling back to its name — ids change if it's recreated in Relay. */
function findDestination(settings) {
  if (!relay) return null;
  return relay.destinations.find((d) => d.id === settings.destinationId) ||
    (settings.destinationName &&
      relay.destinations.find((d) => d.name === settings.destinationName)) ||
    null;
}

async function onKeyPress(context) {
  const tile = tiles[context];
  if (!tile) return;

  // Relay keys are readouts: v1 of its API can't change the stream. A press
  // refreshes now, or opens the destination's watch page when it has one.
  if (tile.action === "com.juanpena.obscontrol.relaystatus") {
    if (!relay.configured) return showAlert(context);
    relay.refreshNow();
    return showOk(context);
  }
  if (tile.action === "com.juanpena.obscontrol.relaydest") {
    const dest = findDestination(tile.settings);
    if (!dest) return showAlert(context);
    if (dest.watchUrl) return openUrl(dest.watchUrl);
    relay.refreshNow();
    return showOk(context);
  }

  if (!obs || !obs.connected) {
    showAlert(context);
    return;
  }

  const { action, settings } = tile;
  try {
    switch (action) {
      case "com.juanpena.obscontrol.scene":
        if (!settings.sceneName) return showAlert(context);
        await obs.setScene(settings.sceneName);
        break;
      case "com.juanpena.obscontrol.audio":
        if (!settings.inputName) return showAlert(context);
        await obs.toggleMute(settings.inputName);
        break;
      case "com.juanpena.obscontrol.stream":
        await obs.toggleStream();
        break;
      case "com.juanpena.obscontrol.record":
        await obs.toggleRecord();
        break;
      case "com.juanpena.obscontrol.recordpause":
        if (!obs.recording) return showAlert(context);
        await obs.toggleRecordPause();
        break;
      case "com.juanpena.obscontrol.virtualcam":
        await obs.toggleVirtualCam();
        break;
      case "com.juanpena.obscontrol.refreshbrowser":
        if (!settings.browserSource) return showAlert(context);
        await obs.refreshBrowserSource(settings.browserSource);
        showOk(context);
        break;
    }
  } catch (e) {
    showAlert(context);
  }
}

function showAlert(context) {
  if (!websocket || websocket.readyState !== WebSocket.OPEN) return;
  websocket.send(JSON.stringify({ event: "showAlert", context }));
}

function openUrl(url) {
  if (!websocket || websocket.readyState !== WebSocket.OPEN) return;
  websocket.send(JSON.stringify({ event: "openUrl", payload: { url } }));
}

/** Refreshing a browser source has no visible state, so confirm the press. */
function showOk(context) {
  if (!websocket || websocket.readyState !== WebSocket.OPEN) return;
  websocket.send(JSON.stringify({ event: "showOk", context }));
}

// ---------- rendering ----------

/**
 * Decide what a tile should look like right now.
 * `active` means "this is live": scene on program, audio unmuted, output running.
 */
function describe(tile) {
  const { action, settings } = tile;
  const online = !!(obs && obs.connected);

  switch (action) {
    case "com.juanpena.obscontrol.scene":
      if (!settings.sceneName) return { unconfigured: "Pick scene" };
      return {
        active: online && obs.currentScene === settings.sceneName,
        label: settings.sceneName,
        fallback: "scene",
        online
      };

    case "com.juanpena.obscontrol.audio": {
      if (!settings.inputName) return { unconfigured: "Pick audio" };
      // Unmuted is the "on" look — the input is live and being heard.
      const muted = online ? obs.muted[settings.inputName] !== false : true;
      return {
        active: online && !muted,
        muted,
        label: settings.inputName,
        fallback: "mic",
        online
      };
    }

    case "com.juanpena.obscontrol.stream":
      return {
        active: online && obs.streaming,
        timer: settings.showTimer ? streamTimer(settings) : null,
        label: "Stream",
        fallback: "tower",
        online
      };

    case "com.juanpena.obscontrol.record":
      return {
        active: online && obs.recording,
        timer: online && obs.recording && settings.showTimer
          ? formatDuration(obs.recordDuration) : null,
        label: "Record",
        fallback: "record",
        online
      };

    case "com.juanpena.obscontrol.recordpause":
      return {
        active: online && obs.recording && obs.recordPaused,
        timer: online && obs.recording && settings.showTimer
          ? formatDuration(obs.recordDuration) : null,
        label: "Pause",
        fallback: "record",
        online
      };

    case "com.juanpena.obscontrol.virtualcam":
      return {
        active: online && obs.virtualCam,
        label: "Virtual Cam",
        fallback: "scene",
        online
      };

    case "com.juanpena.obscontrol.refreshbrowser":
      if (!settings.browserSource) return { unconfigured: "Pick source" };
      return {
        active: false,
        label: settings.browserSource,
        fallback: "scene",
        online
      };

    case "com.juanpena.obscontrol.relaystatus":
      if (!relay || !relay.configured) return { unconfigured: "Link Relay" };
      return {
        relay: {
          kind: "status",
          reachable: relay.reachable,
          revoked: relay.tokenRevoked,
          status: relay.session ? relay.session.status : "offline",
          run: relay.live && relay.session.startedAt
            ? formatDuration(Date.now() - relay.session.startedAt) : null,
          viewers: relay.viewers,
          downCount: relay.downCount,
          testMode: !!(relay.session && relay.session.testMode),
          mode: settings.relayMode
        }
      };

    case "com.juanpena.obscontrol.relaydest": {
      if (!relay || !relay.configured) return { unconfigured: "Link Relay" };
      if (!settings.destinationId && !settings.destinationName) return { unconfigured: "Pick platform" };
      const dest = findDestination(settings);
      return {
        relay: {
          kind: "destination",
          reachable: relay.reachable,
          missing: relay.reachable && !dest,
          name: dest ? dest.name : settings.destinationName,
          phase: dest ? dest.phase : null,
          live: !!(dest && dest.live),
          down: !!(dest && dest.down),
          viewers: dest ? dest.viewers : null,
          bitrateKbps: dest ? dest.bitrateKbps : null
        }
      };
    }

    default:
      return { unconfigured: "Set up" };
  }
}

/**
 * The Stream key's clock. From OBS it runs while OBS streams. From Relay it
 * runs while Relay's session is live, counted from its startedAt, so it reads
 * the same as Relay Status and matches what the platforms show; OBS often
 * starts sending well before Relay goes live (waiting for the feed, preparing).
 */
function streamTimer(settings) {
  if (settings.timerSource === "relay") {
    return relay && relay.live && relay.session.startedAt
      ? formatDuration(Date.now() - relay.session.startedAt) : null;
  }
  return obs && obs.connected && obs.streaming ? formatDuration(obs.streamDuration) : null;
}

/** OBS gives milliseconds; keys show H:MM:SS once past an hour, else MM:SS. */
function formatDuration(ms) {
  const total = Math.max(0, Math.floor((ms || 0) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

async function render(context) {
  const tile = tiles[context];
  if (!tile) return;

  const view = describe(tile);
  const iconId = tile.settings.iconId;
  const showLabel = tile.settings.showLabel;

  // Relay keys are type-led readouts, drawn fresh; no icon pack involved.
  if (view.relay) {
    const key = `relay|${JSON.stringify(view.relay)}`;
    if (tile.lastKey === key) return;
    tile.lastKey = key;
    setImage(context, view.relay.kind === "status"
      ? renderRelayStatus(view.relay)
      : renderRelayDestination(view.relay));
    return;
  }

  // Skip the work entirely if nothing that affects the picture has changed.
  const key = [
    iconId, view.unconfigured || "", view.active ? 1 : 0, view.muted ? 1 : 0,
    view.online ? 1 : 0, animate ? 1 : 0, showLabel ? view.label : "",
    view.timer || ""
  ].join("|");
  if (tile.lastKey === key) return;

  tile.renderToken = key;
  let image;
  try {
    image = await resolveImage(view, iconId, showLabel);
  } catch (e) {
    image = renderUnconfigured("Icon?");
  }

  // A newer render started while we were awaiting - let that one win.
  if (!tiles[context] || tiles[context].renderToken !== key) return;

  tile.lastKey = key;
  setImage(context, image);
}

async function resolveImage(view, iconId, showLabel) {
  if (view.unconfigured) return renderUnconfigured(view.unconfigured);

  // OBS is unreachable. Prefer the artwork made for it; fall back to dimming
  // whatever this key normally shows, so the layout stays recognisable.
  if (!view.online) {
    const offlineArt = iconsById.get("ctrl-disconnected");
    if (offlineArt) {
      if (animate && ICON_DATA[offlineArt.on.gif]) return ICON_DATA[offlineArt.on.gif];
      return imageToDataURL(await loadImage(`../icons/${offlineArt.on.png}`));
    }
    const own = iconsById.get(iconId);
    return renderOffline(own ? await loadImage(`../icons/${own.off.png}`) : null);
  }

  const icon = iconsById.get(iconId);
  const variant = view.active ? "on" : "off";

  // No pack icon chosen (or it went missing) - draw one.
  if (!icon) {
    const shape = iconId.startsWith("fallback:") ? iconId.slice(9) : view.fallback;
    const text = view.timer || (showLabel ? view.label : null);
    const drawn = renderFallback(shape, { on: view.active, muted: view.muted, compact: !!text });
    if (!text) return drawn;
    return compose(await loadDataURL(drawn), text, !!view.timer, false);
  }

  const files = icon[variant] || icon.off;

  // Text has to be painted on, and painting means rasterising to a still.
  if (view.timer) return compose(await loadImage(`../icons/${files.png}`), view.timer, true);
  if (showLabel) return compose(await loadImage(`../icons/${files.png}`), view.label, false);

  if (animate && ICON_DATA[files.gif]) return ICON_DATA[files.gif];
  return imageToDataURL(await loadImage(`../icons/${files.png}`));
}

function loadDataURL(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("bad image data"));
    img.src = url;
  });
}

const imageElementCache = new Map();

function loadImage(src) {
  if (imageElementCache.has(src)) return imageElementCache.get(src);
  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Cannot load ${src}`));
    img.src = src;
  });
  imageElementCache.set(src, promise);
  return promise;
}

function imageToDataURL(img) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = CTD.void;
  ctx.fillRect(0, 0, 256, 256);
  ctx.drawImage(img, 0, 0, 256, 256);
  return canvas.toDataURL("image/png");
}

/**
 * Paint text along the bottom of a key, inside its artwork.
 *
 * The artwork is full-bleed: the frame and its glow run right to the edges,
 * so sliding the whole picture up to make room cuts the frame off the top and
 * buries its bottom edge. Instead the frame stays exactly where it is: we find
 * the glyph in the middle, paint over it with the panel's own colour, and draw
 * it again a little smaller and higher, leaving the lower part of the panel
 * clear for the text.
 *
 * @param {boolean} isTimer  timers get bigger digits; a mono face keeps them
 *                           from jittering as the seconds tick over
 */
function compose(img, text, isTimer, moveGlyph = true) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = CTD.void;
  ctx.fillRect(0, 0, 256, 256);
  ctx.drawImage(img, 0, 0, 256, 256);

  // Reading pixels back only fails on a tainted canvas; then just add the text.
  let panel = null;
  let glyph = null;
  if (moveGlyph) {
    try {
      panel = panelColour(ctx);
      glyph = glyphBounds(ctx, panel);
    } catch (e) { /* leave the artwork as it is */ }
  }

  if (glyph) {
    // Room above the text, inside the frame's glow.
    const room = { x: 54, y: 50, w: 148, h: isTimer ? 112 : 120 };
    const scale = Math.min(1, room.w / glyph.w, room.h / glyph.h);
    const w = glyph.w * scale;
    const h = glyph.h * scale;
    const sx = img.naturalWidth / 256;
    const sy = img.naturalHeight / 256;

    ctx.fillStyle = `rgb(${panel[0]},${panel[1]},${panel[2]})`;
    ctx.fillRect(INNER.x0, INNER.y0, INNER.x1 - INNER.x0, INNER.y1 - INNER.y0);
    ctx.drawImage(img,
      glyph.x * sx, glyph.y * sy, glyph.w * sx, glyph.h * sy,
      128 - w / 2, room.y + (room.h - h) / 2, w, h);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CTD.ink;

  // Timers are HUD readouts (mono, like the brand's TC 00:42:17:08); names
  // are labels, mono too, uppercase and tracked out.
  const label = isTimer ? text : String(text).toUpperCase();
  let size = isTimer ? 42 : 24;
  do {
    ctx.font = `700 ${size}px ${FONT.mono}`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = isTimer ? "0px" : `${Math.round(size * 0.08)}px`;
    if (ctx.measureText(label).width <= 164) break;
    size -= 2;
  } while (size > 14);

  ctx.fillText(label, 128, isTimer ? 190 : 194);
  return canvas.toDataURL("image/png");
}

// The part of a key inside every frame and glow in the pack (measured on the
// -on- artwork: a ~10 px border, its glow fading out by ~36 px in).
const INNER = { x0: 40, y0: 40, x1: 216, y1: 216 };

/** The panel's flat colour: the darkest of four points beside the glyph. */
function panelColour(ctx) {
  const points = [[48, 128], [208, 128], [128, 48], [128, 212]];
  let best = null;
  for (const [x, y] of points) {
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    if (!best || r + g + b < best[0] + best[1] + best[2]) best = [r, g, b];
  }
  return best;
}

/** Bounding box of whatever inside INNER isn't the panel colour, or null. */
function glyphBounds(ctx, panel) {
  const { x0, y0, x1, y1 } = INNER;
  const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  const width = x1 - x0;
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let i = 0; i < data.length; i += 4) {
    const diff = Math.abs(data[i] - panel[0]) + Math.abs(data[i + 1] - panel[1]) + Math.abs(data[i + 2] - panel[2]);
    if (diff < 90) continue;
    const p = i / 4;
    const x = p % width;
    const y = (p - x) / width;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX < 0) return null;
  const pad = 3;
  const x = Math.max(x0, x0 + minX - pad);
  const y = Math.max(y0, y0 + minY - pad);
  return {
    x, y,
    w: Math.min(x1, x0 + maxX + pad + 1) - x,
    h: Math.min(y1, y0 + maxY + pad + 1) - y
  };
}

function setImage(context, image) {
  if (!websocket || websocket.readyState !== WebSocket.OPEN) return;
  websocket.send(JSON.stringify({
    event: "setImage",
    context,
    payload: { target: 0, image }
  }));
}

function renderAll() {
  for (const context of Object.keys(tiles)) render(context);
}

function invalidateAll() {
  for (const tile of Object.values(tiles)) tile.lastKey = null;
  renderAll();
}

// ---------- icon pack ----------

// ICON_INDEX and ICON_DATA are plain scripts generated by build-icons.py -
// loaded via <script> because file:// blocks fetch() and XMLHttpRequest.
iconIndex = typeof ICON_INDEX !== "undefined" ? ICON_INDEX : [];
for (const icon of iconIndex) iconsById.set(icon.id, icon);

// Canvas text silently falls back to a system face if the CTD fonts haven't
// loaded yet, so redraw everything once they have.
if (document.fonts && document.fonts.load) {
  Promise.all([
    '600 40px "Chakra Petch"', '700 40px "Chakra Petch"', '700 30px "Space Grotesk"',
    '400 20px "Space Mono"', '700 20px "Space Mono"'
  ].map((font) => document.fonts.load(font))).then(invalidateAll, invalidateAll);
}
