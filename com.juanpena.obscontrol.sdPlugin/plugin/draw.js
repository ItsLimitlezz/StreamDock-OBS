/**
 * Canvas-drawn key images, in the CineTech Digital design system (Night theme).
 *
 * One rule carries a whole deck: a dark key is idle, a solid block is running.
 * Cyan is what's selected or switched on, magenta is on air and nothing else,
 * red is recording, amber is paused. Everything but plain cyan also says its
 * state in words, so no key depends on telling colours apart.
 *
 * Text never goes below 24 px here: keys are 126 px, so that's 12 px on the deck.
 * The S15's info badges are coarser than its keys, so readouts, which is what
 * sits there, use bigger type and only three things: a state band, the one thing
 * to read, and a line of detail. They look the same on a key.
 */

/* global GLYPHS, MUTED_GLYPHS */

const SIZE = 256;

// tokens.css, Night theme
const CTD = {
  void: "#0b0c0e",
  surfaceRaised: "#1c1f23",
  ink: "#f4f5f6",
  inkBody: "#c2c7cc",
  inkMuted: "#949ba3",
  cyan: "#39e7ff",
  onAccent: "#0b0c0e",
  magenta: "#ff00b8",
  onMagenta: "#0b0c0e",
  magentaText: "#ff4fcb",
  warning: "#e8b04a",
  danger: "#ff7a70",
  tallyProgram: "#ff0000"
};

const FONT = '"Hanken Grotesk", system-ui, sans-serif';

const TONES = {
  idle: { fill: CTD.void, glyph: CTD.ink, text: CTD.inkBody },
  off: { fill: CTD.void, glyph: CTD.inkMuted, text: CTD.inkMuted },
  on: { fill: CTD.cyan, glyph: CTD.onAccent, text: CTD.onAccent },
  air: { fill: CTD.magenta, glyph: CTD.onMagenta, text: CTD.onMagenta },
  recording: { fill: CTD.tallyProgram, glyph: CTD.void, text: CTD.void },
  paused: { fill: CTD.warning, glyph: CTD.void, text: CTD.void }
};

function newCanvas(fill) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = fill || CTD.void;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.textBaseline = "middle";
  return { canvas, ctx };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- glyphs ----------

const GLYPH_STROKE = 1.7;   // on the 24-unit grid

function hasGlyph(id) {
  return Object.prototype.hasOwnProperty.call(GLYPHS, id);
}

function drawParts(ctx, parts, scale) {
  // The grid may be shrunk for a combined icon; the line weight must not be.
  ctx.lineWidth = GLYPH_STROKE / scale;
  for (const part of parts) {
    if (typeof part === "string") {
      ctx.stroke(new Path2D(part));
    } else if (part.circle) {
      ctx.beginPath();
      ctx.arc(part.circle[0], part.circle[1], part.circle[2], 0, Math.PI * 2);
      if (part.fill) ctx.fill();
      else ctx.stroke();
    } else if (part.rect) {
      roundRect(ctx, ...part.rect);
      ctx.stroke();
    } else if (part.text) {
      ctx.font = `600 ${part.size}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText(part.text, part.at[0], part.at[1]);
    } else if (part.parts) {
      ctx.save();
      ctx.translate(part.center[0], part.center[1]);
      ctx.scale(part.scale, part.scale);
      ctx.translate(-12, -12);
      drawParts(ctx, part.parts, scale * part.scale);
      ctx.restore();
      ctx.lineWidth = GLYPH_STROKE / scale;
    }
  }
}

function drawGlyph(ctx, id, y, size, color, background, muted) {
  const known = hasGlyph(id) ? id : "fallback:scene";
  const mutedParts = muted && MUTED_GLYPHS[known];
  ctx.save();
  ctx.translate(SIZE / 2 - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ctx.fillStyle = color;
  drawParts(ctx, mutedParts || GLYPHS[known], 1);
  if (muted && !mutedParts) {
    const slash = new Path2D("m2 2 20 20");
    ctx.strokeStyle = background;
    ctx.lineWidth = GLYPH_STROKE * 3;
    ctx.stroke(slash);
    ctx.strokeStyle = color;
    ctx.lineWidth = GLYPH_STROKE;
    ctx.stroke(slash);
  }
  ctx.restore();
}

// ---------- text ----------

/** Characters with their widths; digits share one width so clocks don't jitter. */
function measureCells(ctx, text) {
  let digit = 0;
  for (let i = 0; i < 10; i++) digit = Math.max(digit, ctx.measureText(String(i)).width);
  const cells = Array.from(text).map((ch) => ({
    ch, w: /\d/.test(ch) ? digit : ctx.measureText(ch).width
  }));
  return { cells, width: cells.reduce((sum, c) => sum + c.w, 0) };
}

/** One centred line of digits (a clock, a count), sized to fit. */
function drawFigure(ctx, text, y, color, start, maxWidth) {
  ctx.save();
  let size = start;
  let line;
  for (;;) {
    ctx.font = `600 ${size}px ${FONT}`;
    line = measureCells(ctx, text);
    if (line.width <= (maxWidth || SIZE - 28) || size <= 24) break;
    size -= 2;
  }
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  let x = (SIZE - line.width) / 2;
  for (const { ch, w } of line.cells) {
    ctx.fillText(ch, x + w / 2, y);
    x += w;
  }
  ctx.restore();
}

/** One centred line of words: shrinks to 24 px, then is cut with an ellipsis. */
function drawLine(ctx, text, y, color, start, dot, maxWidth) {
  ctx.save();
  const room = (maxWidth || SIZE - 28) - (dot ? 26 : 0);
  let size = start || 28;
  const setFont = () => { ctx.font = `600 ${size}px ${FONT}`; };
  setFont();
  while (ctx.measureText(text).width > room && size > 24) { size -= 1; setFont(); }
  let shown = String(text);
  while (shown.length > 1 && ctx.measureText(shown).width > room) {
    shown = `${shown.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
  }
  const w = ctx.measureText(shown).width + (dot ? 26 : 0);
  let x = (SIZE - w) / 2;
  if (dot) {
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(x + 8, y - 1, 8, 0, Math.PI * 2);
    ctx.fill();
    x += 26;
  }
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.fillText(shown, x, y);
  ctx.restore();
}

// ---------- keys ----------

/**
 * One key.
 * @param {object} k
 *   glyph   id in GLYPHS
 *   tone    a key of TONES
 *   muted   strike the glyph out
 *   timer   running clock, or null
 *   word    the state in words ("Live"), shown with a dot
 *   dot     the dot's colour, when it isn't the text's
 *   name    label to show when there is no state word
 *   info    it sits on the info strip: bigger lettering
 */
function renderKey(k) {
  const tone = TONES[k.tone] || TONES.idle;
  const { canvas, ctx } = newCanvas(tone.fill);
  const line = k.word || k.name;
  const figure = tone === TONES.idle ? CTD.ink : tone.text;

  if (k.timer && line) {
    drawGlyph(ctx, k.glyph, 62, 76, tone.glyph, tone.fill, k.muted);
    drawFigure(ctx, k.timer, 146, figure, 60);
  } else if (k.timer) {
    drawGlyph(ctx, k.glyph, 88, 96, tone.glyph, tone.fill, k.muted);
    drawFigure(ctx, k.timer, 194, figure, 56);
  } else {
    drawGlyph(ctx, k.glyph, line ? 100 : 128, line ? 108 : 128, tone.glyph, tone.fill, k.muted);
  }
  if (line) drawLine(ctx, line, 210, tone.text, k.info ? 40 : 28, k.word ? k.dot || tone.text : null);
  return canvas.toDataURL("image/png");
}

/** Shown when a key has no scene, input or link yet. */
function renderUnconfigured(label, glyph) {
  return renderKey({ glyph: glyph || "fallback:scene", tone: "off", name: label || "Set up" });
}

function renderOffline() {
  return renderKey({ glyph: "ctrl-disconnected", tone: "off", word: "Offline", dot: CTD.danger });
}

// ---------- readouts: CTD Relay, and clocks on the info strip ----------

// The state band across the top. Magenta is on air only; test mode streams
// privately on every platform, so it's cyan.
const BANDS = {
  live: { fill: CTD.magenta, text: CTD.onMagenta },
  test: { fill: CTD.cyan, text: CTD.onAccent },
  recording: { fill: CTD.tallyProgram, text: CTD.void },
  paused: { fill: CTD.warning, text: CTD.void },
  down: { fill: CTD.danger, text: CTD.void },
  moving: { fill: CTD.surfaceRaised, text: CTD.magentaText },
  idle: { fill: CTD.surfaceRaised, text: CTD.inkBody, dot: CTD.inkMuted }
};

const BAND_H = 76;

/**
 * @param {object} r
 *   band    a key of BANDS
 *   state   the word in it
 *   main    the one thing to read: a clock or a count (figure: true), or a name
 *   detail  a line under it
 *   alert   replaces the detail with a solid band, for something that dropped
 */
function renderReadout(r) {
  const { canvas, ctx } = newCanvas(CTD.void);
  const band = BANDS[r.band] || BANDS.idle;
  ctx.fillStyle = band.fill;
  ctx.fillRect(0, 0, SIZE, BAND_H);
  drawLine(ctx, r.state, BAND_H / 2 + 1, band.text, 44, band.dot || band.text);

  const under = r.alert || r.detail;
  const y = under ? 138 : 166;
  if (r.figure) drawFigure(ctx, r.main, y, r.color || CTD.ink, r.main.length > 5 ? 70 : 88);
  else drawName(ctx, r.main, y, r.color || CTD.ink);

  if (r.alert) {
    ctx.fillStyle = CTD.danger;
    ctx.fillRect(0, SIZE - 68, SIZE, 68);
    drawLine(ctx, r.alert, SIZE - 33, CTD.void, 42);
  } else if (r.detail) {
    drawLine(ctx, r.detail, 212, CTD.inkBody, 38);
  }
  return canvas.toDataURL("image/png");
}

/** A readout's name: one line, or two when one would be too small to read. */
function drawName(ctx, text, y, color) {
  ctx.font = `600 44px ${FONT}`;
  const words = text.split(" ");
  if (words.length < 2 || ctx.measureText(text).width <= SIZE - 28) {
    drawLine(ctx, text, y, color, 60);
    return;
  }
  // Break where the longer half is shortest.
  const width = (from, to) => ctx.measureText(words.slice(from, to).join(" ")).width;
  let at = 1;
  for (let i = 2; i < words.length; i++) {
    if (Math.max(width(0, i), width(i)) < Math.max(width(0, at), width(at))) at = i;
  }
  drawLine(ctx, words.slice(0, at).join(" "), y - 23, color, 44);
  drawLine(ctx, words.slice(at).join(" "), y + 21, color, 44);
}

function formatCount(n) {
  if (n === null || n === undefined) return "–";
  if (n < 1000) return String(n);
  if (n < 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  if (n < 1e6) return `${Math.round(n / 1000)}K`;
  return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
}

/** "waiting-for-feed" reads "Waiting for feed". */
function sentence(text) {
  const words = String(text).replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * CTD Relay's session at a glance.
 * @param {object} s  { reachable, revoked, status, run, viewers, downCount, testMode, mode }
 *                    mode "status" (default) or "viewers"
 */
function renderRelayStatus(s) {
  if (!s.reachable) {
    return renderReadout(s.revoked
      ? { band: "down", state: "Unlinked", main: "Relay", detail: "Connect again" }
      : { band: "down", state: "No link", main: "Relay", detail: "Check Relay" });
  }

  const live = s.status === "live";
  const alert = s.downCount ? `${s.downCount} down` : null;
  if (!live) {
    const moving = s.status === "starting" || s.status === "stopping";
    return renderReadout({ band: moving ? "moving" : "idle", state: sentence(s.status || "offline"), main: "Relay", alert });
  }

  const band = s.testMode ? "test" : "live";
  const state = s.testMode ? "Test" : "Live";
  const viewers = formatCount(s.viewers);
  return renderReadout(s.mode === "viewers"
    ? { band, state, main: viewers, figure: true, color: CTD.cyan, detail: "watching", alert }
    : { band, state, main: s.run || "00:00", figure: true, detail: `${viewers} watching`, alert });
}

/**
 * One Relay destination (a platform it pushes to).
 * @param {object} d  { reachable, name, phase, live, down, viewers, bitrateKbps, missing }
 */
function renderRelayDestination(d) {
  const main = d.name || "Platform";
  if (!d.reachable) return renderReadout({ band: "down", state: "No link", main });
  if (d.missing) return renderReadout({ band: "idle", state: "Not found", main, detail: "Not in Relay" });
  if (d.live) {
    const detail = d.viewers !== null && d.viewers !== undefined
      ? `${formatCount(d.viewers)} watching`
      : d.bitrateKbps ? `${(d.bitrateKbps / 1000).toFixed(1)} Mbps` : null;
    return renderReadout({ band: "live", state: "Live", main, detail });
  }
  if (d.down) {
    // What it's doing about it, in Relay's own phase words (retrying, recovering…).
    return renderReadout({ band: "down", state: "Down", main, detail: d.phase && d.phase !== "down" ? sentence(d.phase) : null });
  }
  if (["preparing", "connecting", "confirming", "ending"].includes(d.phase)) {
    return renderReadout({ band: "moving", state: sentence(d.phase), main });
  }
  return renderReadout({
    band: "idle", main,
    state: d.phase === "disabled" ? "Skipped" : d.phase === "waiting-for-feed" ? "No feed" : "Idle"
  });
}
