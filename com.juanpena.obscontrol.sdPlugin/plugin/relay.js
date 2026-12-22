/**
 * CTD Relay client — the read side of Relay's external API (docs/API.md in
 * ItsLimitlezz/ctd-relay): whether the multistream is live, each destination's
 * state, viewer totals, and pairing so nobody has to copy a token by hand.
 *
 * Why not Relay's OBS socket (§12)? It only accepts the token as an
 * `Authorization` header on the WebSocket upgrade, and a browser WebSocket —
 * which is what this plugin page is — cannot set headers. OBS itself is still
 * reached directly by obs.js; Relay adds what OBS cannot see: every platform.
 *
 * Relay's v1 API never changes the stream (going live, titles), so nothing here
 * writes anything but the pairing request.
 */

const RELAY_POLL_MS = 2000;            // API.md §4: "every 2 s is fine"
const RELAY_IDLE_POLL_MS = 15000;      // nobody is looking; keep the lists warm
const PAIRING_KIND = "ctd-streamdock";
const PAIRING_SCOPES = ["status:read"];

class RelayClient {
  constructor() {
    this.config = { api: "", token: "", profileId: "" };
    this.reachable = false;
    this.lastError = null;     // a sentence to show people, or null
    this.tokenRevoked = false;

    // Latest GET /status, trimmed to what keys and the inspector use.
    this.session = null;       // { status, startedAt, title, testMode, viewers }
    this.destinations = [];    // [{ id, name, platform, phase, live, down, message, viewers, bitrateKbps, watchUrl }]
    this.profiles = [];        // [{ id, name }]
    this.statusAt = 0;         // Date.now() of the last good status

    this.pairing = null;       // { code, approveUrl, status } while pairing
    this._pairTimer = null;
    this._pollTimer = null;
    this._busy = false;
    this._wanted = false;      // a Relay key is on the deck

    // Consumers assign these.
    this.onStateChange = () => {};
    this.onToken = () => {};   // pairing produced a token: persist it
  }

  get configured() {
    return !!(this.config.api && this.config.token);
  }

  get live() {
    return !!(this.session && this.session.status === "live");
  }

  get viewers() {
    return this.session && typeof this.session.viewers === "number" ? this.session.viewers : null;
  }

  get downCount() {
    return this.destinations.filter((d) => d.down).length;
  }

  // ---------- configuration ----------

  configure({ api, token, profileId }) {
    const next = {
      api: normalizeApiBase(api || ""),
      token: (token || "").trim(),
      profileId: profileId || ""
    };
    const changed =
      next.api !== this.config.api ||
      next.token !== this.config.token ||
      next.profileId !== this.config.profileId;
    const otherServer = next.api !== this.config.api || next.token !== this.config.token;
    if (otherServer) this.profiles = [];
    if (changed) {
      this.config = next;
      this.tokenRevoked = false;
      this.session = null;
      this.destinations = [];
      this.reachable = false;
      this.lastError = null;
      this._schedule(0);
    }
  }

  /** Poll quickly while a Relay key is visible, slowly otherwise. */
  setWanted(wanted) {
    if (wanted === this._wanted) return;
    this._wanted = wanted;
    this._schedule(0);
  }

  refreshNow() {
    this._schedule(0);
  }

  _schedule(delay) {
    clearTimeout(this._pollTimer);
    if (!this.configured || this.tokenRevoked) return;
    this._pollTimer = setTimeout(() => this._poll(), delay);
  }

  async _poll() {
    if (this._busy) return;
    this._busy = true;
    const config = this.config;
    try {
      await this._refreshStatus();
      if (!this.profiles.length) await this._refreshProfiles();
    } finally {
      this._busy = false;
      // Settings changed while we were asking: ask the new Relay right away.
      if (config !== this.config) this._schedule(0);
      else this._schedule(this._wanted ? RELAY_POLL_MS : RELAY_IDLE_POLL_MS);
    }
  }

  async _refreshStatus() {
    // An answer for settings we've since left says nothing about the new ones.
    const config = this.config;
    const query = this.config.profileId ? `?profile=${encodeURIComponent(this.config.profileId)}` : "";
    try {
      const data = await this._get(`/status${query}`);
      if (config !== this.config) return;
      const before = this._fingerprint();
      this.session = readSession(data.session);
      this.destinations = (data.destinations || [])
        .filter((d) => d.enabled !== false)
        .map(readDestination);
      this.reachable = true;
      this.lastError = null;
      this.statusAt = Date.now();
      if (this._fingerprint() !== before) this.onStateChange();
    } catch (e) {
      if (config === this.config) this._fail(e);
    }
  }

  async _refreshProfiles() {
    const config = this.config;
    try {
      const data = await this._get("/profiles");
      if (config !== this.config) return;
      this.profiles = (data.items || [])
        .filter((p) => p && p.id)
        .map((p) => ({ id: p.id, name: p.name || p.id }));
      this.onStateChange();
    } catch (e) { /* the status poll reports reachability */ }
  }

  _fail(error) {
    const wasReachable = this.reachable;
    this.reachable = false;
    this.lastError = error.message || "Couldn't reach CTD Relay.";
    if (error.code === "unauthenticated") {
      this.tokenRevoked = true;
      this.lastError = "CTD Relay doesn't know this token. Connect again.";
    }
    if (wasReachable || error.code === "unauthenticated") this.onStateChange();
  }

  /** What changing would actually alter a key — skips re-renders on no-op polls. */
  _fingerprint() {
    const s = this.session || {};
    return JSON.stringify([
      s.status, s.startedAt, s.viewers, s.testMode,
      this.destinations.map((d) => [d.id, d.name, d.phase, d.live, d.down, d.viewers])
    ]);
  }

  async _get(path) {
    const response = await relayFetch(`${this.config.api}${path}`, {
      headers: { Authorization: `Bearer ${this.config.token}`, Accept: "application/json" }
    });
    return readResponse(response);
  }

  // ---------- pairing (API.md §9.3) ----------

  /**
   * Ask Relay for a token. The admin approves the short code in Relay's web UI
   * (Settings → API); we poll until they do, deny it, or it expires.
   */
  async startPairing(api, appName) {
    this.cancelPairing();
    const base = normalizeApiBase(api || "");
    if (!base) {
      this.pairing = { status: "error", message: "Enter CTD Relay's API address first." };
      this.onStateChange();
      return;
    }

    try {
      const response = await relayFetch(`${base}/pairing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          appName: (appName || "CTD OBS Control").slice(0, 60),
          kind: PAIRING_KIND,
          scopes: PAIRING_SCOPES,
          profileId: null
        })
      });
      const data = await readResponse(response);
      this.pairing = {
        status: "pending",
        api: base,
        id: data.pairingId,
        secret: data.pollSecret,
        code: data.code,
        approveUrl: data.approveUrl || null,
        expiresAt: Date.now() + (data.expiresIn || 600) * 1000
      };
      this.onStateChange();
      this._pollPairing((data.interval || 3) * 1000);
    } catch (e) {
      this.pairing = { status: "error", message: e.message || "Couldn't reach CTD Relay." };
      this.onStateChange();
    }
  }

  cancelPairing() {
    clearTimeout(this._pairTimer);
    this._pairTimer = null;
    this.pairing = null;
  }

  _pollPairing(interval) {
    clearTimeout(this._pairTimer);
    this._pairTimer = setTimeout(async () => {
      const p = this.pairing;
      if (!p || p.status !== "pending") return;
      if (Date.now() > p.expiresAt) {
        this.pairing = { status: "error", message: "The code expired. Start again." };
        this.onStateChange();
        return;
      }
      try {
        const response = await relayFetch(`${p.api}/pairing/${encodeURIComponent(p.id)}/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ pollSecret: p.secret })
        });
        if (response.status === 202) {
          this._pollPairing(interval);
          return;
        }
        const data = await readResponse(response);
        if (data.status === "approved" && data.token) {
          this.pairing = { status: "approved" };
          this.onToken({ api: p.api, token: data.token, profileId: data.profileId || "" });
          this.onStateChange();
        } else {
          this._pollPairing(interval);
        }
      } catch (e) {
        if (e.code === "denied") {
          this.pairing = { status: "error", message: "The request was denied in CTD Relay." };
        } else if (e.code === "expired") {
          this.pairing = { status: "error", message: "The code expired. Start again." };
        } else {
          // Relay restarting or the network blinking: keep trying until expiry.
          this._pollPairing(interval * 2);
          return;
        }
        this.onStateChange();
      }
    }, interval);
  }
}

// ---------- helpers ----------

/**
 * Accepts what people paste — `nas.local:30080`, `http://192.168.1.20:30080`,
 * the dock URL, or the full `…/api/v1` — and returns `<origin>/api/v1`.
 */
function normalizeApiBase(text) {
  let value = String(text).trim();
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  let url;
  try {
    url = new URL(value);
  } catch (e) {
    return "";
  }
  const path = url.pathname.replace(/\/+$/, "");
  const apiAt = path.indexOf("/api/v1");
  const base = apiAt >= 0 ? path.slice(0, apiAt) : "";
  return `${url.protocol}//${url.host}${base}/api/v1`;
}

function relayFetch(url, init) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  return fetch(url, { ...init, cache: "no-store", signal: controller && controller.signal })
    .catch(() => {
      const err = new Error("Couldn't reach CTD Relay. Check the address and that it's running.");
      err.code = "unreachable";
      throw err;
    })
    .finally(() => timer && clearTimeout(timer));
}

/** JSON on success; RFC 9457 problem documents become an Error with Relay's own sentence. */
async function readResponse(response) {
  let body = null;
  try {
    body = await response.json();
  } catch (e) { /* empty or not JSON */ }
  if (response.ok) return body || {};
  const err = new Error(
    (body && (body.detail || body.title)) || `CTD Relay answered ${response.status}.`
  );
  err.code = (body && body.code) ||
    (response.status === 401 ? "unauthenticated" : response.status === 410 ? "expired" : "http");
  err.status = response.status;
  throw err;
}

function readSession(session) {
  if (!session) return null;
  return {
    status: session.status || "offline",
    startedAt: session.startedAt ? Date.parse(session.startedAt) || null : null,
    title: session.title || "",
    testMode: !!session.testMode,
    viewers: typeof session.viewers === "number" ? session.viewers : null
  };
}

function readDestination(d, index) {
  return {
    id: d.id || `${index}`,
    name: d.name || d.platform || `Destination ${index + 1}`,
    platform: d.platform || "custom",
    feed: d.feed || "landscape",
    phase: d.phase || "idle",
    live: !!d.live,
    down: !!d.down,
    message: d.message || null,
    viewers: typeof d.viewers === "number" ? d.viewers : null,
    bitrateKbps: d.stats && typeof d.stats.bitrateKbps === "number" ? d.stats.bitrateKbps : null,
    watchUrl: d.watchUrl || null
  };
}
