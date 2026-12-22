/**
 * Minimal obs-websocket v5 client.
 *
 * One shared connection serves every tile on the deck. It auto-reconnects with
 * backoff and re-reads OBS state on each (re)connect, so pulling the OBS window
 * around, restarting OBS, or waking from sleep all recover on their own.
 */

/* global sha256Base64 */

const OpCode = {
  Hello: 0,
  Identify: 1,
  Identified: 2,
  Event: 5,
  Request: 6,
  RequestResponse: 7
};

// General | Config | Scenes | Inputs | Outputs.
// Config is in there for scene-collection switches: swapping collections
// replaces every scene and input at once, so the dropdowns have to be re-read.
const EVENT_SUBSCRIPTIONS = 1 | 2 | 4 | 8 | 64;

const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 10000;

class ObsClient {
  constructor() {
    this.socket = null;
    this.connected = false;
    this.config = { host: "127.0.0.1", port: 4455, password: "" };

    // Live OBS state, kept warm so tiles can render without asking.
    this.currentScene = null;
    this.scenes = [];
    this.inputs = [];
    this.browserSources = [];
    this.muted = {};          // inputName -> boolean
    this.streaming = false;
    this.recording = false;
    this.recordPaused = false;
    this.virtualCam = false;

    // Milliseconds of output so far, straight from OBS - used for the key timers.
    this.streamDuration = 0;
    this.recordDuration = 0;

    this.lastError = null;
    this._tickTimer = null;

    this._pending = new Map();  // requestId -> {resolve, reject}
    this._requestSeq = 0;
    this._reconnectTimer = null;
    this._reconnectDelay = RECONNECT_MIN_MS;
    this._generation = 0;       // invalidates callbacks from superseded sockets

    // Consumers assign these.
    this.onStateChange = () => {};
    this.onListsChange = () => {};
  }

  // ---------- connection ----------

  configure({ host, port, password }) {
    const next = {
      host: (host || "127.0.0.1").trim(),
      port: parseInt(port, 10) || 4455,
      password: password || ""
    };
    const same =
      next.host === this.config.host &&
      next.port === this.config.port &&
      next.password === this.config.password;
    this.config = next;
    if (!same || !this.connected) this.connect();
  }

  connect() {
    this.disconnect();
    const generation = ++this._generation;
    const { host, port } = this.config;

    let socket;
    try {
      socket = new WebSocket(`ws://${host}:${port}`);
    } catch (e) {
      this._scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onmessage = (e) => {
      if (generation !== this._generation) return;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch (err) {
        return;
      }
      this._handleMessage(msg);
    };

    socket.onerror = () => {
      if (generation !== this._generation) return;
      this.lastError = "Cannot reach OBS";
    };

    socket.onclose = () => {
      if (generation !== this._generation) return;
      const wasConnected = this.connected;
      this.connected = false;
      this._rejectAllPending("Disconnected from OBS");
      if (wasConnected) this.onStateChange();
      this._scheduleReconnect();
    };
  }

  disconnect() {
    this._generation++;
    clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
    this._rejectAllPending("Disconnected from OBS");
    if (this.socket) {
      // Detach first so our own close handler does not schedule a reconnect.
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.onmessage = null;
      try {
        this.socket.close();
      } catch (e) { /* already gone */ }
      this.socket = null;
    }
    this.connected = false;
    this._updateTicker();
  }

  _scheduleReconnect() {
    clearTimeout(this._reconnectTimer);
    const delay = this._reconnectDelay;
    this._reconnectDelay = Math.min(delay * 2, RECONNECT_MAX_MS);
    this._reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  _rejectAllPending(reason) {
    for (const { reject } of this._pending.values()) reject(new Error(reason));
    this._pending.clear();
  }

  // ---------- protocol ----------

  async _handleMessage(msg) {
    switch (msg.op) {
      case OpCode.Hello:
        await this._identify(msg.d);
        break;

      case OpCode.Identified:
        this.connected = true;
        this.lastError = null;
        this._reconnectDelay = RECONNECT_MIN_MS;
        await this.refreshAll();
        this.onStateChange();
        break;

      case OpCode.Event:
        this._handleEvent(msg.d);
        break;

      case OpCode.RequestResponse: {
        const pending = this._pending.get(msg.d.requestId);
        if (!pending) return;
        this._pending.delete(msg.d.requestId);
        if (msg.d.requestStatus && msg.d.requestStatus.result) {
          pending.resolve(msg.d.responseData || {});
        } else {
          const status = msg.d.requestStatus || {};
          pending.reject(new Error(status.comment || `OBS request failed (${status.code})`));
        }
        break;
      }
    }
  }

  async _identify(hello) {
    const payload = {
      rpcVersion: hello.rpcVersion || 1,
      eventSubscriptions: EVENT_SUBSCRIPTIONS
    };

    if (hello.authentication) {
      if (!this.config.password) {
        this.lastError = "OBS needs a password";
        this.onStateChange();
        this.disconnect();
        this._scheduleReconnect();
        return;
      }
      const { salt, challenge } = hello.authentication;
      const secret = await sha256Base64(this.config.password + salt);
      payload.authentication = await sha256Base64(secret + challenge);
    }

    this._send({ op: OpCode.Identify, d: payload });
  }

  _send(obj) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(obj));
    return true;
  }

  request(requestType, requestData) {
    return new Promise((resolve, reject) => {
      const requestId = `r${++this._requestSeq}`;
      const sent = this._send({
        op: OpCode.Request,
        d: { requestType, requestId, requestData: requestData || {} }
      });
      if (!sent) {
        reject(new Error("Not connected to OBS"));
        return;
      }
      this._pending.set(requestId, { resolve, reject });
      setTimeout(() => {
        if (this._pending.has(requestId)) {
          this._pending.delete(requestId);
          reject(new Error(`OBS did not answer ${requestType}`));
        }
      }, 5000);
    });
  }

  // ---------- state ----------

  async refreshAll() {
    await Promise.all([this.refreshScenes(), this.refreshInputs(), this.refreshOutputs()]);
  }

  /**
   * While something is recording or streaming, re-read its duration once a
   * second so the key can show a running clock. OBS stops advancing the
   * duration on its own while a recording is paused, so pause needs no special
   * handling here.
   */
  _updateTicker() {
    const wanted = this.connected && (this.streaming || this.recording);
    if (wanted && !this._tickTimer) {
      this._tickTimer = setInterval(() => this._tick(), 1000);
      this._tick();
    } else if (!wanted && this._tickTimer) {
      clearInterval(this._tickTimer);
      this._tickTimer = null;
      this.streamDuration = 0;
      this.recordDuration = 0;
    }
  }

  async _tick() {
    const before = `${this.streamDuration}|${this.recordDuration}`;
    await Promise.all([
      this.streaming
        ? this.request("GetStreamStatus").then((d) => { this.streamDuration = d.outputDuration || 0; })
        : Promise.resolve(),
      this.recording
        ? this.request("GetRecordStatus").then((d) => {
            this.recordDuration = d.outputDuration || 0;
            this.recordPaused = !!d.outputPaused;
          })
        : Promise.resolve()
    ]).catch(() => {});
    if (`${this.streamDuration}|${this.recordDuration}` !== before) this.onStateChange();
  }

  async refreshScenes() {
    try {
      const data = await this.request("GetSceneList");
      // OBS returns scenes bottom-up; the UI shows them top-down.
      this.scenes = (data.scenes || []).map((s) => s.sceneName).reverse();
      this.currentScene = data.currentProgramSceneName || null;
      this.onListsChange();
    } catch (e) { /* a reconnect will retry */ }
  }

  async refreshInputs() {
    try {
      const data = await this.request("GetInputList");
      const names = [];
      const muted = {};
      this.browserSources = (data.inputs || [])
        .filter((i) => i.inputKind === "browser_source")
        .map((i) => i.inputName)
        .sort((a, b) => a.localeCompare(b));
      // Only inputs that actually have an audio track can be muted.
      await Promise.all(
        (data.inputs || []).map(async (input) => {
          const name = input.inputName;
          try {
            const state = await this.request("GetInputMute", { inputName: name });
            names.push(name);
            muted[name] = !!state.inputMuted;
          } catch (e) { /* no audio track on this input */ }
        })
      );
      this.inputs = names.sort((a, b) => a.localeCompare(b));
      this.muted = muted;
      this.onListsChange();
    } catch (e) { /* a reconnect will retry */ }
  }

  async refreshOutputs() {
    try {
      const [stream, record, vcam] = await Promise.all([
        this.request("GetStreamStatus"),
        this.request("GetRecordStatus"),
        this.request("GetVirtualCamStatus").catch(() => ({ outputActive: false }))
      ]);
      this.streaming = !!stream.outputActive;
      this.streamDuration = stream.outputDuration || 0;
      this.recording = !!record.outputActive;
      this.recordDuration = record.outputDuration || 0;
      this.recordPaused = !!record.outputPaused;
      this.virtualCam = !!vcam.outputActive;
      this._updateTicker();
    } catch (e) { /* a reconnect will retry */ }
  }

  _handleEvent({ eventType, eventData }) {
    switch (eventType) {
      case "CurrentProgramSceneChanged":
        this.currentScene = eventData.sceneName;
        break;

      case "SceneListChanged":
      case "SceneNameChanged":
      case "SceneCreated":
      case "SceneRemoved":
        this.refreshScenes().then(() => this.onStateChange());
        return;

      case "CurrentSceneCollectionChanged":
      case "CurrentProfileChanged":
        // Everything just got swapped out underneath us.
        this.refreshAll().then(() => this.onStateChange());
        return;

      case "InputMuteStateChanged":
        this.muted[eventData.inputName] = !!eventData.inputMuted;
        break;

      case "InputCreated":
      case "InputRemoved":
      case "InputNameChanged":
        this.refreshInputs().then(() => this.onStateChange());
        return;

      case "StreamStateChanged":
        this.streaming = !!eventData.outputActive;
        if (!this.streaming) this.streamDuration = 0;
        this._updateTicker();
        break;

      case "RecordStateChanged":
        this.recording = !!eventData.outputActive;
        // Pause and resume arrive as this same event, distinguished by state.
        if (eventData.outputState === "OBS_WEBSOCKET_OUTPUT_PAUSED") this.recordPaused = true;
        else if (eventData.outputState === "OBS_WEBSOCKET_OUTPUT_RESUMED") this.recordPaused = false;
        if (!this.recording) {
          this.recordDuration = 0;
          this.recordPaused = false;
        }
        this._updateTicker();
        break;

      case "VirtualcamStateChanged":
        this.virtualCam = !!eventData.outputActive;
        break;

      case "ExitStarted":
        this.disconnect();
        this.onStateChange();
        this._scheduleReconnect();
        return;

      default:
        return;
    }
    this.onStateChange();
  }

  // ---------- commands ----------

  setScene(sceneName) {
    return this.request("SetCurrentProgramScene", { sceneName });
  }

  toggleMute(inputName) {
    return this.request("ToggleInputMute", { inputName });
  }

  toggleStream() {
    return this.request("ToggleStream");
  }

  toggleRecord() {
    return this.request("ToggleRecord");
  }

  toggleRecordPause() {
    return this.request("ToggleRecordPause");
  }

  toggleVirtualCam() {
    return this.request("ToggleVirtualCam");
  }

  refreshBrowserSource(inputName) {
    return this.request("PressInputPropertiesButton", {
      inputName,
      propertyName: "refreshnocache"
    });
  }
}
