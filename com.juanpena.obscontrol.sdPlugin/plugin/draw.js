/**
 * Canvas-drawn key images, in the CineTech Digital system (the "CineTech
 * Digital" design-system artifact: tokens.json and the brand book).
 *
 * Two jobs. Fallback glyphs stand in for artwork that does not exist yet —
 * most importantly the mic / desktop-audio mute glyphs — and copy the look of
 * the GIF pack: void ground, ink outline, cyan and magenta offset copies, a
 * rounded border on the active variant. Readout tiles (CTD Relay status,
 * destinations) are type-led, like the brand's HUD copy: mono for readouts,
 * Chakra Petch for big figures, Space Grotesk for names, all uppercase.
 */

const SIZE = 256;

// tokens.json, Night theme
const CTD = {
  void: "#04070c",
  surface: "#08111a",
  surfaceRaised: "#0b1821",
  line: "#1a2127",
  lineStrong: "#222b34",
  ink: "#f2fbff",
  inkBody: "#b9c6ce",
  inkMuted: "#8ba3af",
  cyan: "#39e7ff",
  cyanDeep: "#0d2b33",
  magenta: "#ff00b8",
  onAccent: "#04070c"
};

const FONT = {
  display: '"Chakra Petch", "Arial Narrow", system-ui, sans-serif',
  heading: '"Space Grotesk", system-ui, sans-serif',
  mono: '"Space Mono", ui-monospace, "SF Mono", Menlo, monospace'
};

const CYAN = CTD.cyan;
const MAGENTA = CTD.magenta;
const WHITE = CTD.ink;
const GLITCH_OFFSET = 5;
const STROKE = 11;

function newCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = CTD.void;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.lineWidth = STROKE;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  return { canvas, ctx };
}

/** Draw `shape` three times — cyan left, magenta right, white on top. */
function glitch(ctx, shape) {
  const passes = [
    [-GLITCH_OFFSET, CYAN],
    [GLITCH_OFFSET, MAGENTA],
    [0, WHITE]
  ];
  for (const [dx, color] of passes) {
    ctx.save();
    ctx.translate(dx, 0);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    shape(ctx);
    ctx.restore();
  }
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

/** The white rounded border that marks the active / "-on-" variant. */
function activeBorder(ctx) {
  ctx.save();
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 10;
  roundRect(ctx, 12, 12, SIZE - 24, SIZE - 24, 44);
  ctx.stroke();
  ctx.restore();
}

function slash(ctx) {
  ctx.beginPath();
  ctx.moveTo(56, 52);
  ctx.lineTo(200, 204);
  ctx.stroke();
}

// ---------- glyphs ----------

const SHAPES = {
  mic(ctx) {
    roundRect(ctx, 106, 52, 44, 88, 22);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(128, 130, 46, 0, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, 176);
    ctx.lineTo(128, 202);
    ctx.moveTo(100, 202);
    ctx.lineTo(156, 202);
    ctx.stroke();
  },

  speaker(ctx) {
    ctx.beginPath();
    ctx.moveTo(68, 104);
    ctx.lineTo(100, 104);
    ctx.lineTo(140, 66);
    ctx.lineTo(140, 190);
    ctx.lineTo(100, 152);
    ctx.lineTo(68, 152);
    ctx.closePath();
    ctx.stroke();
    for (const r of [30, 54]) {
      ctx.beginPath();
      ctx.arc(150, 128, r, -Math.PI / 3, Math.PI / 3);
      ctx.stroke();
    }
  },

  speakerQuiet(ctx) {
    ctx.beginPath();
    ctx.moveTo(68, 104);
    ctx.lineTo(100, 104);
    ctx.lineTo(140, 66);
    ctx.lineTo(140, 190);
    ctx.lineTo(100, 152);
    ctx.lineTo(68, 152);
    ctx.closePath();
    ctx.stroke();
  },

  scene(ctx) {
    roundRect(ctx, 46, 66, 164, 116, 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, 182);
    ctx.lineTo(128, 204);
    ctx.moveTo(92, 204);
    ctx.lineTo(164, 204);
    ctx.stroke();
  },

  tower(ctx) {
    // Emitter dot, broadcast arcs fanning out to either side, mast below.
    ctx.beginPath();
    ctx.arc(128, 96, 15, 0, Math.PI * 2);
    ctx.fill();
    const SPREAD = Math.PI / 3.4;   // half-width of each arc
    for (const r of [44, 74]) {
      ctx.beginPath();
      ctx.arc(128, 96, r, Math.PI - SPREAD, Math.PI + SPREAD);  // left
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(128, 96, r, -SPREAD, SPREAD);                     // right
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(128, 118);
    ctx.lineTo(128, 200);
    ctx.stroke();
  },

  record(ctx) {
    ctx.beginPath();
    ctx.arc(128, 128, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(128, 128, 30, 0, Math.PI * 2);
    ctx.fill();
  },

  unplugged(ctx) {
    roundRect(ctx, 60, 74, 136, 108, 16);
    ctx.stroke();
    slash(ctx);
  }
};

/**
 * @param {string} shape  key of SHAPES
 * @param {{on?: boolean, muted?: boolean, label?: string}} opts
 */
function renderFallback(shape, opts) {
  opts = opts || {};
  const { canvas, ctx } = newCanvas();
  const draw = SHAPES[shape] || SHAPES.scene;

  // compact: shrink the glyph into the upper part of the key, leaving the
  // bottom clear for a timer or name painted on afterwards.
  ctx.save();
  if (opts.compact) {
    ctx.translate(SIZE / 2, 100);
    ctx.scale(0.62, 0.62);
    ctx.translate(-SIZE / 2, -SIZE / 2);
  }
  glitch(ctx, (c) => {
    draw(c);
    if (opts.muted) slash(c);
  });
  ctx.restore();

  if (opts.on) activeBorder(ctx);
  if (opts.label) drawLabel(ctx, opts.label);
  return canvas.toDataURL("image/png");
}

function drawLabel(ctx, text) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CTD.inkMuted;
  ctx.font = `700 24px ${FONT.mono}`;
  ctx.fillText(String(text).toUpperCase(), SIZE / 2, SIZE - 28);
  ctx.restore();
}

/** Shown when a tile has no scene / input picked yet. */
function renderUnconfigured(label) {
  const { canvas, ctx } = newCanvas();
  ctx.save();
  ctx.globalAlpha = 0.5;
  glitch(ctx, SHAPES.scene);
  ctx.restore();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CTD.inkMuted;
  ctx.font = `700 24px ${FONT.mono}`;
  ctx.fillText(String(label || "Set up").toUpperCase(), SIZE / 2, 224);
  return canvas.toDataURL("image/png");
}

/**
 * Dim a tile's normal artwork and mark it with a red dot, so a dropped OBS
 * connection is obvious without destroying the layout you memorised.
 *
 * @param {HTMLImageElement|null} image  already-loaded artwork, or null
 */
function renderOffline(image) {
  const { canvas, ctx } = newCanvas();
  if (image) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.drawImage(image, 0, 0, SIZE, SIZE);
    ctx.restore();
  } else {
    ctx.save();
    ctx.globalAlpha = 0.4;
    glitch(ctx, SHAPES.unplugged);
    ctx.restore();
  }
  ctx.fillStyle = CTD.magenta;
  ctx.beginPath();
  ctx.arc(SIZE - 34, 34, 14, 0, Math.PI * 2);
  ctx.fill();
  return canvas.toDataURL("image/png");
}

// ---------- CTD readout tiles ----------

/** Monitor-style safe-area grid behind readouts (`grid-line`), like the brand's stages. */
function stageGrid(ctx) {
  ctx.save();
  ctx.strokeStyle = CTD.surfaceRaised;
  ctx.lineWidth = 2;
  for (let x = 32; x < SIZE; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, SIZE); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, x); ctx.lineTo(SIZE, x); ctx.stroke();
  }
  ctx.restore();
}

function setSpacing(ctx, em, px) {
  // Canvas letter-spacing exists in current Chromium; older webviews just skip it.
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${Math.round(em * px)}px`;
}

/** Fit `text` into `maxWidth` by stepping the size down. */
function fitText(ctx, text, weight, family, start, min, maxWidth, em) {
  let size = start;
  for (;;) {
    ctx.font = `${weight} ${size}px ${family}`;
    setSpacing(ctx, em || 0, size);
    if (ctx.measureText(text).width <= maxWidth || size <= min) return size;
    size -= 2;
  }
}

function centerText(ctx, text, y, color, weight, family, start, min, em) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  fitText(ctx, text, weight, family, start, min, SIZE - 28, em);
  ctx.fillText(text, SIZE / 2, y);
  ctx.restore();
}

/** The magenta LIVE pill (StatusBadge `ctd-live`): on-accent dot + word. */
function livePill(ctx, y, word, fill) {
  const text = (word || "LIVE").toUpperCase();
  ctx.save();
  ctx.font = `700 26px ${FONT.mono}`;
  setSpacing(ctx, 0.2, 26);
  const w = ctx.measureText(text).width + 70;
  const h = 48;
  const x = (SIZE - w) / 2;
  ctx.fillStyle = fill || CTD.magenta;
  roundRect(ctx, x, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = CTD.onAccent;
  ctx.beginPath();
  ctx.arc(x + 26, y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 44, y + 1);
  ctx.restore();
}

/** A dot plus a word (`ctd-status`): the colour never carries the state alone. */
function statusLine(ctx, y, word, dotColor, textColor) {
  const text = word.toUpperCase();
  ctx.save();
  ctx.font = `700 22px ${FONT.mono}`;
  setSpacing(ctx, 0.16, 22);
  const w = ctx.measureText(text).width + 22;
  const x = (SIZE - w) / 2;
  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(x + 6, y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = textColor || CTD.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 22, y + 1);
  ctx.restore();
}

/**
 * A full-width inverted band — ink fill, void text — for something that has
 * dropped. The brand has no error hue (magenta means on air, red is reserved
 * for PGM tally), so a dropped destination is the one inverted thing on the deck.
 */
function downBand(ctx, text) {
  ctx.save();
  ctx.fillStyle = CTD.ink;
  ctx.fillRect(0, SIZE - 64, SIZE, 64);
  ctx.restore();
  centerText(ctx, `${text} ×`, SIZE - 31, CTD.void, 700, FONT.mono, 26, 16, 0.2);
}

function formatCount(n) {
  if (n === null || n === undefined) return "—";
  if (n < 1000) return String(n);
  if (n < 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  if (n < 1e6) return `${Math.round(n / 1000)}K`;
  return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
}

/**
 * CTD Relay's session at a glance.
 * @param {object} s  { reachable, status, run, viewers, downCount, testMode, mode, error }
 *                    mode "status" (default) or "viewers"
 */
function renderRelayStatus(s) {
  const { canvas, ctx } = newCanvas();
  stageGrid(ctx);

  if (!s.reachable) {
    centerText(ctx, "RELAY", 70, CTD.inkMuted, 700, FONT.heading, 34, 20, 0.04);
    centerText(ctx, s.revoked ? "TOKEN" : "NO LINK", 132, CTD.ink, 700, FONT.display, 52, 26, 0);
    centerText(ctx, s.revoked ? "CONNECT AGAIN" : "CHECK RELAY", 194, CTD.inkMuted, 400, FONT.mono, 20, 14, 0.2);
    return canvas.toDataURL("image/png");
  }

  const live = s.status === "live";
  const moving = s.status === "starting" || s.status === "stopping";

  if (s.mode === "viewers") {
    // StatTile: one big figure, a micro label; the figure takes cyan while live.
    if (live) statusLine(ctx, 46, s.testMode ? "Test" : "Live", s.testMode ? CTD.cyan : CTD.magenta);
    else statusLine(ctx, 46, s.status || "offline", CTD.inkMuted, CTD.inkMuted);
    centerText(ctx, formatCount(s.viewers), 128, live ? CTD.cyan : CTD.ink, 700, FONT.display, 104, 40, 0);
    centerText(ctx, "WATCHING", 196, CTD.inkMuted, 400, FONT.mono, 20, 14, 0.2);
  } else if (live) {
    // Test mode streams privately on every platform: not on air, so not magenta.
    livePill(ctx, 52, s.testMode ? "Test" : "Live", s.testMode ? CTD.cyan : CTD.magenta);
    centerText(ctx, s.run || "00:00", 124, CTD.ink, 700, FONT.mono, 50, 28, 0);
    if (!s.downCount) {
      centerText(ctx, `${formatCount(s.viewers)} WATCHING`, 194, CTD.inkMuted, 400, FONT.mono, 20, 14, 0.16);
    }
  } else if (moving) {
    centerText(ctx, "RELAY", 70, CTD.inkMuted, 700, FONT.heading, 34, 20, 0.04);
    centerText(ctx, s.status.toUpperCase(), 132, CTD.magenta, 700, FONT.display, 48, 24, 0);
  } else {
    centerText(ctx, "RELAY", 70, CTD.inkMuted, 700, FONT.heading, 34, 20, 0.04);
    centerText(ctx, "OFFLINE", 132, CTD.ink, 700, FONT.display, 52, 26, 0);
    statusLine(ctx, 196, "Idle", CTD.inkMuted, CTD.inkMuted);
  }

  if (s.downCount) downBand(ctx, `${s.downCount} DOWN`);
  return canvas.toDataURL("image/png");
}

/**
 * One Relay destination (a platform it pushes to).
 * @param {object} d  { reachable, name, phase, live, down, viewers, bitrateKbps, missing }
 */
function renderRelayDestination(d) {
  const { canvas, ctx } = newCanvas();
  stageGrid(ctx);

  const name = (d.name || "Destination").toUpperCase();
  centerText(ctx, name, 52, d.live ? CTD.ink : CTD.inkBody, 700, FONT.heading, 36, 18, 0.02);

  if (!d.reachable) {
    centerText(ctx, "NO LINK", 132, CTD.inkMuted, 700, FONT.display, 48, 24, 0);
    return canvas.toDataURL("image/png");
  }
  if (d.missing) {
    centerText(ctx, "NOT IN", 118, CTD.inkMuted, 700, FONT.display, 40, 20, 0);
    centerText(ctx, "RELAY", 162, CTD.inkMuted, 700, FONT.display, 40, 20, 0);
    return canvas.toDataURL("image/png");
  }

  if (d.live) {
    livePill(ctx, 120, "Live");
    const detail = d.viewers !== null && d.viewers !== undefined
      ? `${formatCount(d.viewers)} WATCHING`
      : d.bitrateKbps ? `${(d.bitrateKbps / 1000).toFixed(1)} MBPS` : "";
    if (detail) centerText(ctx, detail, 194, CTD.inkMuted, 400, FONT.mono, 20, 14, 0.16);
  } else if (d.down) {
    // What it's doing about it, in Relay's own phase words (retrying, recovering…).
    centerText(ctx, (d.phase || "down").replace(/-/g, " ").toUpperCase(), 126, CTD.inkMuted, 400, FONT.mono, 24, 14, 0.16);
    downBand(ctx, "DOWN");
  } else if (["preparing", "connecting", "confirming", "ending"].includes(d.phase)) {
    centerText(ctx, d.phase.toUpperCase(), 130, CTD.magenta, 700, FONT.display, 44, 22, 0);
  } else {
    const word = d.phase === "disabled" ? "SKIPPED" : d.phase === "waiting-for-feed" ? "NO FEED" : "IDLE";
    centerText(ctx, word, 130, CTD.inkMuted, 700, FONT.display, 48, 24, 0);
  }
  return canvas.toDataURL("image/png");
}
