/**
 * CTD OBS Control - Property Inspector.
 *
 * The inspector reaches neither OBS nor CTD Relay itself: the plugin page is
 * its proxy. We ask for state with a sendToPlugin ping and it answers with the
 * live scene, input and destination lists over sendToPropertyInspector. Shared
 * settings go to the plugin too, which merges and saves them, so two writers
 * never drop each other's half.
 */

/* global ICON_INDEX, hasGlyph, renderKey */

const A = {
  scene: "com.juanpena.obscontrol.scene",
  audio: "com.juanpena.obscontrol.audio",
  stream: "com.juanpena.obscontrol.stream",
  record: "com.juanpena.obscontrol.record",
  recordpause: "com.juanpena.obscontrol.recordpause",
  virtualcam: "com.juanpena.obscontrol.virtualcam",
  refreshbrowser: "com.juanpena.obscontrol.refreshbrowser",
  relaystatus: "com.juanpena.obscontrol.relaystatus",
  relaydest: "com.juanpena.obscontrol.relaydest"
};

const ACTION_NAMES = {
  [A.scene]: "Scene",
  [A.audio]: "Audio mute",
  [A.stream]: "Stream",
  [A.record]: "Record",
  [A.recordpause]: "Record pause",
  [A.virtualcam]: "Virtual camera",
  [A.refreshbrowser]: "Refresh browser",
  [A.relaystatus]: "Relay status",
  [A.relaydest]: "Relay destination"
};

const RELAY_ACTIONS = [A.relaystatus, A.relaydest];

let websocket = null;
let actionContext = null;   // also the inspector's own uuid
let actionUUID = null;

let settings = {
  sceneName: "", inputName: "", browserSource: "",
  iconId: "", showLabel: false, showTimer: true,
  relayMode: "status", destinationId: "", destinationName: "",
  timerSource: "obs"
};
let connection = { host: "127.0.0.1", port: 4455, password: "" };
let animate = true;
let iconStyle = "ctd";
let relayState = null;
let gotPluginState = false;

const iconIndex = typeof ICON_INDEX !== "undefined" ? ICON_INDEX : [];

// Always offered, whatever artwork is in the pack.
const FALLBACK_ICONS = [
  { id: "fallback:mic", label: "Mic" },
  { id: "fallback:speaker", label: "Desktop audio" },
  { id: "fallback:speakerQuiet", label: "Audio plain" },
  { id: "fallback:scene", label: "Scene" },
  { id: "fallback:tower", label: "Stream" },
  { id: "fallback:record", label: "Record" }
];

const $ = (id) => document.getElementById(id);
const section = (name) => document.querySelector(`[data-for="${name}"]`);

const els = {
  actionName: $("actionName"),
  obsStatus: $("obsStatus"),
  relayStatus: $("relayStatus"),
  statusNote: $("statusNote"),
  sceneSelect: $("sceneSelect"),
  inputSelect: $("inputSelect"),
  browserSelect: $("browserSelect"),
  destSelect: $("destSelect"),
  modeChips: document.querySelectorAll("[data-mode]"),
  sourceChips: document.querySelectorAll("[data-source]"),
  styleChips: document.querySelectorAll("[data-style]"),
  animateCheck: $("animateCheck"),
  timerSourceHint: $("timerSourceHint"),
  iconGrid: $("iconGrid"),
  iconHint: $("iconHint"),
  showLabel: $("showLabel"),
  showTimer: $("showTimer"),
  host: $("host"),
  port: $("port"),
  password: $("password"),
  animate: $("animate"),
  reconnect: $("reconnect"),
  obsPanel: $("obsPanel"),
  relayPanel: $("relayPanel"),
  relayApi: $("relayApi"),
  relayToken: $("relayToken"),
  relayUnlinked: $("relayUnlinked"),
  relayPairing: $("relayPairing"),
  relayLinked: $("relayLinked"),
  relayProfile: $("relayProfile"),
  pairCode: $("pairCode"),
  relayPair: $("relayPair"),
  relaySaveToken: $("relaySaveToken"),
  relayOpenApprove: $("relayOpenApprove"),
  relayCancel: $("relayCancel"),
  relayDisconnect: $("relayDisconnect")
};

// Nudge a connection section open once, the first time it's needed — not on
// every reconnect attempt, which would fight whoever is using the panel.
const prompted = { obs: false, relay: false };

// ---------- deck connection ----------

// eslint-disable-next-line no-unused-vars
const connectSocket = connectElgatoStreamDeckSocket;

function connectElgatoStreamDeckSocket(port, uuid, registerEvent, appInfo, actionInfo) {
  actionContext = uuid;

  try {
    const info = JSON.parse(actionInfo);
    actionUUID = info.action;
    if (info.payload && info.payload.settings) {
      settings = Object.assign(settings, info.payload.settings);
    }
  } catch (e) { /* the plugin will send settings along shortly */ }

  applyActionKind();
  updateUI();

  websocket = new WebSocket(`ws://127.0.0.1:${port}`);

  websocket.onopen = () => {
    websocket.send(JSON.stringify({ event: registerEvent, uuid }));
    websocket.send(JSON.stringify({ event: "getSettings", context: actionContext }));
    askPluginForState();
  };

  websocket.onmessage = (e) => {
    let msg;
    try {
      msg = JSON.parse(e.data);
    } catch (err) {
      return;
    }
    const payload = msg.payload || {};

    switch (msg.event) {
      case "didReceiveSettings":
        if (payload.settings) {
          settings = Object.assign(settings, payload.settings);
          updateUI();
        }
        break;

      case "sendToPropertyInspector":
        applyPluginState(payload);
        break;
    }
  };
}

function toPlugin(payload) {
  send({ event: "sendToPlugin", action: actionUUID, context: actionContext, payload });
}

function askPluginForState() {
  toPlugin({ request: "state" });
  // The plugin page may still be booting when the inspector opens.
  setTimeout(() => { if (!gotPluginState) toPlugin({ request: "state" }); }, 900);
}

function send(obj) {
  if (!websocket || websocket.readyState !== WebSocket.OPEN) return;
  websocket.send(JSON.stringify(obj));
}

// ---------- state from the plugin ----------

function applyPluginState(state) {
  if (!state || typeof state.connected !== "boolean") return;
  gotPluginState = true;

  if (state.connection) {
    connection = Object.assign(connection, state.connection);
    if (document.activeElement !== els.host) els.host.value = connection.host;
    if (document.activeElement !== els.port) els.port.value = connection.port;
    if (document.activeElement !== els.password) els.password.value = connection.password;
  }
  if (typeof state.animate === "boolean") {
    animate = state.animate;
    els.animate.checked = animate;
  }
  if (state.iconStyle && state.iconStyle !== iconStyle) {
    iconStyle = state.iconStyle;
    updateIconStyle();
  }

  setObsStatus(state.connected, state.error);
  fillSelect(els.sceneSelect, state.scenes || [], settings.sceneName, "Pick a scene");
  fillSelect(els.inputSelect, state.inputs || [], settings.inputName, "Pick an input");
  fillSelect(els.browserSelect, state.browserSources || [], settings.browserSource, "Pick a source");

  if (state.relay) applyRelayState(state.relay);
}

function setObsStatus(connected, error) {
  const usesObs = !RELAY_ACTIONS.includes(actionUUID);
  els.obsStatus.className = `ctd-status ${connected ? "ctd-status--ok" : "ctd-status--down"}`;
  els.obsStatus.textContent = connected ? "OBS connected" : "OBS offline";
  els.obsStatus.title = `${connection.host}:${connection.port}`;

  if (usesObs) {
    showNote(connected ? "" : (error || "OBS isn't answering. Check the connection below."));
    if (!connected && !prompted.obs) {
      prompted.obs = true;
      els.obsPanel.open = true;
    }
  }
}

function applyRelayState(r) {
  relayState = r;
  const linked = r.hasToken && !r.revoked;
  const pairing = r.pairing && r.pairing.status === "pending";

  if (document.activeElement !== els.relayApi) els.relayApi.value = r.api || "";

  els.relayUnlinked.hidden = linked || pairing;
  els.relayPairing.hidden = !pairing;
  els.relayLinked.hidden = !linked || pairing;
  els.pairCode.textContent = pairing ? r.pairing.code : "–";
  els.relayOpenApprove.hidden = !(pairing && r.pairing.approveUrl);

  // Status line: shown once Relay is set up, or always on a Relay key.
  const isRelayKey = RELAY_ACTIONS.includes(actionUUID);
  els.relayStatus.hidden = !(isRelayKey || r.hasToken);
  if (!r.hasToken) {
    els.relayStatus.className = "ctd-status";
    els.relayStatus.textContent = "Relay not linked";
  } else if (r.reachable) {
    const live = r.status === "live";
    els.relayStatus.className = `ctd-status ${live ? "ctd-status--live" : "ctd-status--ok"}`;
    els.relayStatus.textContent = live ? "Relay live" : `Relay connected, ${r.status && r.status !== "offline" ? r.status : "not live"}`;
  } else {
    els.relayStatus.className = "ctd-status ctd-status--down";
    els.relayStatus.textContent = r.revoked ? "Relay token removed" : "Relay offline";
  }

  if (isRelayKey) {
    const problem = (r.pairing && r.pairing.status === "error" && r.pairing.message) ||
      (r.hasToken && !r.reachable && r.error) || "";
    showNote(problem);
    if ((!linked || !r.reachable) && !prompted.relay) {
      prompted.relay = true;
      els.relayPanel.open = true;
    }
  } else if (r.pairing && r.pairing.status === "error") {
    showNote(r.pairing.message);
  }

  fillProfiles(r.profiles || [], r.profileId);
  updateTimerSourceHint();
  fillDestinations(r.destinations || []);
}

function showNote(text) {
  els.statusNote.hidden = !text;
  els.statusNote.textContent = text || "";
}

/** Repopulate a dropdown, keeping a saved value visible even if it's gone. */
function fillSelect(select, values, selected, placeholder) {
  const options = [`<option value="">${escapeHtml(placeholder)}</option>`];
  if (selected && !values.includes(selected)) {
    options.push(`<option value="${escapeHtml(selected)}">${escapeHtml(selected)}, not in OBS</option>`);
  }
  for (const value of values) {
    options.push(`<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`);
  }
  if (document.activeElement === select) return;   // don't yank an open list
  select.innerHTML = options.join("");
  select.value = selected || "";
}

function fillProfiles(profiles, selected) {
  if (document.activeElement === els.relayProfile) return;
  const options = ['<option value="">Default profile</option>']
    .concat(profiles.map((p) =>
      `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`));
  els.relayProfile.innerHTML = options.join("");
  els.relayProfile.value = selected || "";
}

function fillDestinations(destinations) {
  if (document.activeElement === els.destSelect) return;
  const options = ['<option value="">Pick a destination</option>'];
  const known = destinations.some((d) => d.id === settings.destinationId);
  if (settings.destinationId && !known && settings.destinationName) {
    options.push(`<option value="${escapeHtml(settings.destinationId)}">${escapeHtml(settings.destinationName)}, not in Relay</option>`);
  }
  for (const d of destinations) {
    const platform = d.platform && d.platform.toLowerCase() !== d.name.toLowerCase()
      ? ` (${d.platform})` : "";
    options.push(`<option value="${escapeHtml(d.id)}">${escapeHtml(d.name + platform)}</option>`);
  }
  els.destSelect.innerHTML = options.join("");
  els.destSelect.value = settings.destinationId || "";
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- UI ----------

/** What the picture does while the key is live, in the style that's showing. */
function iconHint() {
  if (actionUUID === A.refreshbrowser) return "This key has no live state, so its icon never changes.";
  const when = {
    [A.audio]: "the input is <b>unmuted</b>",
    [A.recordpause]: "the recording is <b>paused</b>",
    [A.record]: "it's <b>recording</b>",
    [A.scene]: "the scene is <b>on program</b>"
  }[actionUUID] || "it's <b>live</b>";
  return iconStyle === "art"
    ? `The <b>-on-</b> version shows while ${when}. A name or a clock stops the animation.`
    : `The key fills with solid colour while ${when}.`;
}

function updateIconStyle() {
  for (const chip of els.styleChips) {
    const on = chip.dataset.style === iconStyle;
    chip.classList.toggle("ctd-chip--active", on);
    chip.setAttribute("aria-checked", on ? "true" : "false");
  }
  els.animateCheck.hidden = iconStyle !== "art";
  els.iconHint.innerHTML = `${iconHint()} The style applies to every key.`;
  if (!RELAY_ACTIONS.includes(actionUUID)) buildIconGrid();
}

function applyActionKind() {
  const isRelay = RELAY_ACTIONS.includes(actionUUID);
  const hasTimer = [A.stream, A.record, A.recordpause].includes(actionUUID);

  els.actionName.textContent = ACTION_NAMES[actionUUID] || "Key";

  section("scene").hidden = actionUUID !== A.scene;
  section("audio").hidden = actionUUID !== A.audio;
  section("browser").hidden = actionUUID !== A.refreshbrowser;
  section("relaydest").hidden = actionUUID !== A.relaydest;
  section("relaystatus").hidden = actionUUID !== A.relaystatus;
  section("icon").hidden = isRelay;            // Relay keys are type-led readouts
  section("keyoptions").hidden = isRelay;
  section("timer").hidden = !hasTimer;
  section("timersource").hidden = actionUUID !== A.stream;
  els.obsPanel.hidden = isRelay;

  // On an OBS key the Relay section sits last; on a Relay key it's the point.
  if (isRelay) els.relayPanel.open = true;

  updateIconStyle();
}

function buildIconGrid() {
  const isAudio = actionUUID === A.audio;
  const preferred = actionUUID === A.scene ? "scene" : "ctrl";
  const packed = iconIndex.slice().sort((a, b) => {
    const rank = (i) => (i.group === preferred ? 0 : 1);
    return rank(a) - rank(b) || a.label.localeCompare(b.label);
  });

  const html = [];
  const builtIn = () => {
    html.push('<p class="group-title">Built in</p>');
    for (const f of FALLBACK_ICONS) html.push(drawnTile(f));
  };

  if (isAudio) {
    builtIn();
    html.push(`<p class="group-title">${iconStyle === "art" ? "Your artwork" : "Icons"}</p>`);
  }
  for (const icon of packed) html.push(packTile(icon));
  if (!isAudio) builtIn();

  els.iconGrid.innerHTML = html.join("");

  for (const img of els.iconGrid.querySelectorAll("img:not([src])")) {
    img.src = renderKey({ glyph: img.closest(".icon").dataset.icon });
  }

  for (const tile of els.iconGrid.querySelectorAll(".icon")) {
    tile.addEventListener("click", () => {
      settings.iconId = tile.dataset.icon;
      markSelected();
      pushSettings();
    });
  }
  markSelected();
}

function packTile(icon) {
  if (iconStyle === "ctd" && hasGlyph(icon.id)) return drawnTile(icon);
  // Preview the active variant: that's the one people are picking for.
  const file = (icon.on && icon.on.gif) || (icon.off && icon.off.gif);
  return `<button type="button" class="icon" data-icon="${escapeHtml(icon.id)}" title="${escapeHtml(icon.id)}">
    <img src="../icons/${escapeHtml(file)}" alt="" />
    <span class="name">${escapeHtml(icon.label)}</span>
  </button>`;
}

function drawnTile(icon) {
  return `<button type="button" class="icon" data-icon="${escapeHtml(icon.id)}">
    <img alt="" />
    <span class="name">${escapeHtml(icon.label)}</span>
  </button>`;
}

function markSelected() {
  for (const tile of els.iconGrid.querySelectorAll(".icon")) {
    const on = tile.dataset.icon === settings.iconId;
    tile.classList.toggle("selected", on);
    tile.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

function updateUI() {
  els.sceneSelect.value = settings.sceneName || "";
  els.inputSelect.value = settings.inputName || "";
  els.browserSelect.value = settings.browserSource || "";
  els.showLabel.checked = !!settings.showLabel;
  els.showTimer.checked = settings.showTimer !== false;
  for (const chip of els.modeChips) {
    const on = chip.dataset.mode === (settings.relayMode || "status");
    chip.classList.toggle("ctd-chip--active", on);
    chip.setAttribute("aria-checked", on ? "true" : "false");
  }
  for (const chip of els.sourceChips) {
    const on = chip.dataset.source === (settings.timerSource || "obs");
    chip.classList.toggle("ctd-chip--active", on);
    chip.setAttribute("aria-checked", on ? "true" : "false");
  }
  updateTimerSourceHint();
  if (relayState) fillDestinations(relayState.destinations || []);
  markSelected();
}

function updateTimerSourceHint() {
  const relayClock = settings.timerSource === "relay";
  const linked = relayState && relayState.hasToken && !relayState.revoked;
  els.timerSourceHint.textContent = !relayClock
    ? "Counts from OBS starting its stream output."
    : linked
      ? "Counts from Relay's session going live, the same clock as Relay status."
      : "Link CTD Relay below to use its clock. Until then the key shows no time.";
}

// ---------- persistence ----------

function pushSettings() {
  send({ event: "setSettings", context: actionContext, payload: settings });
  // Belt and braces: some Streonor builds don't relay didReceiveSettings to
  // the plugin, so tell it directly too.
  toPlugin({ settings });
}

function pushGlobal(partial) {
  toPlugin({ global: partial });
}

// ---------- events ----------

els.sceneSelect.addEventListener("change", () => {
  settings.sceneName = els.sceneSelect.value;
  pushSettings();
});

els.inputSelect.addEventListener("change", () => {
  settings.inputName = els.inputSelect.value;
  pushSettings();
});

els.browserSelect.addEventListener("change", () => {
  settings.browserSource = els.browserSelect.value;
  pushSettings();
});

els.destSelect.addEventListener("change", () => {
  const id = els.destSelect.value;
  const known = ((relayState && relayState.destinations) || []).find((d) => d.id === id);
  // Kept so the key can still find it by name if Relay recreates it.
  settings.destinationName = known ? known.name : id ? settings.destinationName : "";
  settings.destinationId = id;
  pushSettings();
});

for (const chip of els.modeChips) {
  chip.addEventListener("click", () => {
    settings.relayMode = chip.dataset.mode;
    updateUI();
    pushSettings();
  });
}

els.showLabel.addEventListener("change", () => {
  settings.showLabel = els.showLabel.checked;
  pushSettings();
});

for (const chip of els.sourceChips) {
  chip.addEventListener("click", () => {
    settings.timerSource = chip.dataset.source;
    updateUI();
    pushSettings();
    const linked = relayState && relayState.hasToken && !relayState.revoked;
    if (settings.timerSource === "relay" && !linked) els.relayPanel.open = true;
  });
}

els.showTimer.addEventListener("change", () => {
  settings.showTimer = els.showTimer.checked;
  pushSettings();
});

for (const chip of els.styleChips) {
  chip.addEventListener("click", () => {
    iconStyle = chip.dataset.style;
    updateIconStyle();
    pushGlobal({ iconStyle });
  });
}

els.animate.addEventListener("change", () => {
  animate = els.animate.checked;
  pushGlobal({ animate });
});

let connectionTimer = null;
for (const el of [els.host, els.port, els.password]) {
  el.addEventListener("input", () => {
    connection = {
      host: els.host.value.trim() || "127.0.0.1",
      port: parseInt(els.port.value, 10) || 4455,
      password: els.password.value
    };
    clearTimeout(connectionTimer);
    connectionTimer = setTimeout(() => pushGlobal({ connection }), 600);
  });
}

els.reconnect.addEventListener("click", () => {
  clearTimeout(connectionTimer);
  pushGlobal({ connection });
  setTimeout(askPluginForState, 400);
});

// ----- CTD Relay -----

let relayApiTimer = null;
els.relayApi.addEventListener("input", () => {
  clearTimeout(relayApiTimer);
  relayApiTimer = setTimeout(() => pushGlobal({ relay: { api: els.relayApi.value.trim() } }), 800);
});

els.relayPair.addEventListener("click", () => {
  clearTimeout(relayApiTimer);
  toPlugin({ relay: "pair", api: els.relayApi.value.trim() });
});

els.relaySaveToken.addEventListener("click", () => {
  const token = els.relayToken.value.trim();
  if (!token) return;
  pushGlobal({ relay: { api: els.relayApi.value.trim(), token } });
  els.relayToken.value = "";
});

els.relayCancel.addEventListener("click", () => toPlugin({ relay: "cancel" }));

els.relayOpenApprove.addEventListener("click", () => {
  const url = relayState && relayState.pairing && relayState.pairing.approveUrl;
  if (url) send({ event: "openUrl", payload: { url } });
});

els.relayProfile.addEventListener("change", () => {
  pushGlobal({ relay: { profileId: els.relayProfile.value } });
});

els.relayDisconnect.addEventListener("click", () => toPlugin({ relay: "disconnect" }));

// The BRB and camera icons have lettering in them: redraw once the font is in.
if (document.fonts && document.fonts.load) {
  document.fonts.load('600 40px "Hanken Grotesk"').then(() => { if (actionUUID) updateIconStyle(); });
}
