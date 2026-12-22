/**
 * The CTD line icons keys are drawn with, one per icon in the pack plus the
 * built-in ones. Paths are from Lucide (ISC, see glyphs.LICENSE.txt), on its
 * 24-unit grid; a few combine two of them.
 *
 * A part is one of:
 *   "M…"                      stroked path data
 *   { circle: [cx, cy, r] }   stroked, or filled with fill: true
 *   { rect: [x, y, w, h, r] } stroked
 *   { text, at: [x, y], size }
 *   { parts, scale, center }  a glyph shrunk around a new centre; the stroke
 *                             keeps its weight, so combined icons still match
 */

const LUCIDE = {
  window: [{ rect: [2, 4, 20, 16, 2] }, "M14 4v4", "M18 4v4", "M2 8h20"],
  rotate: ["M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8", "M21 3v5h-5"],
  headphones: ["M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"],
  users: [
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M16 3.128a4 4 0 0 1 0 7.744",
    "M22 21v-2a4 4 0 0 0-3-3.87", { circle: [9, 7, 4] }
  ],
  user: [{ circle: [12, 8, 5] }, "M20 21a8 8 0 0 0-16 0"],
  message: ["M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"],
  video: ["m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5", { rect: [2, 6, 14, 12, 2] }],
  speaker: ["M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"],
  monitor: [{ rect: [2, 3, 20, 14, 2] }, "M8 21h8", "M12 17v4"],
  tower: [
    "M4.9 16.1C1 12.2 1 5.8 4.9 1.9", "M7.8 4.7a6.14 6.14 0 0 0-.8 7.5", { circle: [12, 9, 2] },
    "M16.2 4.8c2 2 2.26 5.11.8 7.47", "M19.1 1.9a9.96 9.96 0 0 1 0 14.1", "M9.5 18h5", "m8 22 4-11 4 11"
  ],
  record: [{ circle: [12, 12, 10] }, { circle: [12, 12, 4], fill: true }]
};

const ROOF = "M3 7.5 12 2.5l9 5";

const GLYPHS = {
  "ctrl-disconnected": [
    "m19 5 3-3", "m2 22 3-3",
    "M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z",
    "M7.5 13.5 10 11", "M10.5 16.5 13 14",
    "m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z"
  ],
  "ctrl-livestream": LUCIDE.tower,
  "ctrl-record": LUCIDE.record,
  "ctrl-record-pause": [{ circle: [12, 12, 10] }, "M10 15V9", "M14 15V9"],
  "ctrl-refresh-browser": [...LUCIDE.window, { parts: LUCIDE.rotate, scale: 0.4, center: [12, 14] }],
  "ctrl-virtualcam": [{ circle: [12, 10, 8] }, { circle: [12, 10, 3] }, "M7 22h10", "M12 22v-4"],

  "scene-brb": [{ text: "BRB", at: [12, 12.4], size: 11.5 }],
  "scene-c4": [
    { circle: [11, 13, 9] },
    "M14.35 4.65 16.3 2.7a2.41 2.41 0 0 1 3.4 0l1.6 1.6a2.4 2.4 0 0 1 0 3.4l-1.95 1.95",
    "m22 2-1.5 1.5"
  ],
  "scene-chatting": [
    "M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
    "M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1"
  ],
  "scene-comingback": LUCIDE.rotate,
  "scene-crowd": [ROOF, { parts: LUCIDE.users, scale: 0.72, center: [12, 15.5] }],
  "scene-cs2": [{ circle: [12, 12, 10] }, "M22 12h-4", "M6 12H2", "M12 6V2", "M12 22v-4"],
  "scene-dev": [...LUCIDE.window, { parts: ["m18 16 4-4-4-4", "m6 8-4 4 4 4", "m14.5 5-5 14"], scale: 0.48, center: [12, 14] }],
  "scene-dj": LUCIDE.headphones,
  "scene-dj-roof": [ROOF, { parts: LUCIDE.headphones, scale: 0.68, center: [12, 15.5] }],
  "scene-ending": [{ rect: [3, 3, 18, 18, 2] }],
  "scene-irl-cam1": [...LUCIDE.video, { text: "1", at: [9, 12.3], size: 8 }],
  "scene-irl-cam2": [...LUCIDE.video, { text: "2", at: [9, 12.3], size: 8 }],
  "scene-justchatting": [
    { parts: LUCIDE.user, scale: 0.7, center: [8, 15] },
    { parts: LUCIDE.message, scale: 0.5, center: [17.5, 6.5] }
  ],
  "scene-meta": ["M20 6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-1.6-.8l-1.6-2.13a1 1 0 0 0-1.6 0L9.6 17.2A2 2 0 0 1 8 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"],
  "scene-roaming": [
    "M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0",
    "M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0",
    "M16 17h4", "M4 13h4"
  ],
  "scene-starting": ["M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"],

  // Built in: always offered, whatever artwork is in the pack.
  "fallback:mic": ["M12 19v3", "M19 10v2a7 7 0 0 1-14 0v-2", { rect: [9, 2, 6, 13, 3] }],
  "fallback:speaker": [...LUCIDE.speaker, "M16 9a5 5 0 0 1 0 6", "M19.364 18.364a9 9 0 0 0 0-12.728"],
  "fallback:speakerQuiet": LUCIDE.speaker,
  "fallback:scene": LUCIDE.monitor,
  "fallback:tower": LUCIDE.tower,
  "fallback:record": LUCIDE.record
};

// What a muted input shows instead. Anything else gets a slash drawn across it.
const MUTED_GLYPHS = {
  "fallback:mic": [
    "M12 19v3", "M15 9.34V5a3 3 0 0 0-5.68-1.33", "M16.95 16.95A7 7 0 0 1 5 12v-2",
    "M18.89 13.23A7 7 0 0 0 19 12v-2", "m2 2 20 20", "M9 9v3a3 3 0 0 0 5.12 2.12"
  ],
  "fallback:speaker": [...LUCIDE.speaker, "m16.5 14.5 5-5", "m16.5 9.5 5 5"],
  "fallback:speakerQuiet": [...LUCIDE.speaker, "m16.5 14.5 5-5", "m16.5 9.5 5 5"]
};
