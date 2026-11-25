# CTD OBS Control — Streonor / StreamDock plugin

An OBS controller for the Streonor S15 that picks scenes from a **dropdown**, lets you
**choose the icon** for each key, and **never wipes your artwork**.

Built to fix three things about the plugin it replaces:

| Problem | Fix |
| --- | --- |
| Choosing a scene deleted the key's cover art | The plugin owns the image and stores your choice in its own settings |
| Scene names had to be typed by hand | Live dropdown, read straight from OBS |
| No audio mute | An Audio Mute action with a live input dropdown |

## Why the artwork used to disappear

The deck stores a key's picture per state, in the profile, as `States[<current state>].Image`.
The old plugin declared **two** states (`key_on` / `key_off`) and called `setState()` to flip
between them — but the deck's icon picker only writes the state you happen to be looking at.
The moment the plugin flipped to the other state, the software rendered *that* state's built-in
image and your picture was gone.

So every action here declares exactly **one** state, `setState()` is never called, and the
plugin sets the image itself. Your icon choice lives in the action's own settings, where the
deck software never rewrites it.

## Actions

| Action | Press | Lights up (`-on-` variant) when |
| --- | --- | --- |
| **Scene** | Switch to that scene | that scene is live in program |
| **Audio Mute** | Toggle mute on that input | the input is **unmuted** |
| **Stream** | Start / stop streaming | streaming |
| **Record** | Start / stop recording | recording |
| **Record Pause** | Pause / resume the recording | paused |
| **Virtual Camera** | Start / stop the virtual camera | running |
| **Refresh Browser** | Reload a browser source (cache and all) | — no live state |
| **Relay Status** | Refresh now | CTD Relay's session: LIVE + run time + total viewers, or a viewers-only readout |
| **Relay Destination** | Open that platform's stream | one platform Relay pushes to: LIVE, DOWN, connecting, idle |

State follows OBS both ways — change a scene in the OBS window and the keys update too.
When OBS is unreachable every key shows the `ctrl-disconnected` artwork.

### Elapsed time

Stream, Record and Record Pause count up while live — `MM:SS`, or `H:MM:SS` past the hour —
read from OBS once a second, so it matches what OBS itself reports. A paused recording holds its
number, because OBS stops advancing the duration. Turn it off per key with **Show elapsed time**.

The Stream key can count from either clock (**Clock starts when**): **OBS goes live**, the moment OBS
starts its stream output, or **Relay goes live**, CTD Relay's session start, which is what viewers
see and matches Relay Status. OBS usually starts sending before Relay goes live, so the two differ by
the time Relay spends waiting for the feed and connecting to platforms.

A key showing text has to be rasterised, so it stops animating while the counter runs. Idle keys
animate as normal.

## Info Board

Every action declares the S15's `Information` controller as well as `Keypad`, so any of them can
sit on the Info Board profile beside Streonor's own clock and weather tiles. Info Board tiles are
the same square size as keys, so they show exactly what the key would. Relay Status, Relay
Destination and a Stream key with its timer make the most sense there.

## CTD Relay

[CTD Relay](https://github.com/ItsLimitlezz/ctd-relay) is CTD's self-hosted multistream server. OBS
sends it one feed; it pushes to Twitch, YouTube, Kick, Instagram and the rest. OBS can't see any of
that, so the two Relay keys read it from Relay's API (`GET /status`, every 2 s while a Relay key is
on the deck):

- **Relay Status** — a magenta LIVE pill, the session's run time and total viewers; OFFLINE / IDLE
  otherwise. In test mode the pill turns cyan and reads TEST (every platform is private). Any
  destination that drops puts an inverted `N DOWN ×` band across the bottom.
- **Relay Destination** — one platform, by the name Relay gives it: LIVE with its viewers, DOWN with
  what Relay is doing about it (retrying, recovering), CONNECTING, IDLE, NO FEED or SKIPPED.

**Linking.** Open any Relay key's settings → **CTD Relay**, enter Relay's address (the LAN one,
`<NAS-IP>:30080` on TrueNAS, is simplest) and press **Connect to CTD Relay →**. The key shows a code;
approve it in Relay under Settings → API. The token it gets is read-only (`status:read`) and shared
by every key. Or paste a token you made in Relay. Pick a profile if you run more than one.

**What Relay can't do from here.** Relay's v1 API never changes the stream — going live and titles
stay in its web UI — so these keys only read. And OBS is still reached directly, not through Relay's
OBS socket relay: that socket only takes its token as an `Authorization` header on the WebSocket
upgrade, which a plugin page (a browser) can't send.

## Branding

Built on the CineTech Digital design system (Night theme): `void` ground with the faint stage grid,
cyan as the primary, magenta only for on-air, Space Mono for everything you read or act on,
Chakra Petch for big figures, Space Grotesk for names, uppercase labels, square buttons with hard
offset shadows. The fonts and the CTD wordmark ship inside the plugin (`fonts/`, `images/`), so the
inspector and keys render the same offline. The plugin and Relay action icons are the suite's
Night Stage masters from `CTD Software Suite/Icons`. Your own key artwork is left exactly as drawn.

## Setup

1. In OBS: **Tools → WebSocket Server Settings** → enable the server, note the port and password.
2. Drop an **OBS Control** action on a key.
3. Open the key's settings, expand **OBS connection**, enter the password, and hit **Reconnect**.
   That connection is shared by every OBS Control key — you only enter it once.
4. Pick a scene (or audio input) from the dropdown, then pick an icon from the grid.

## Icons

The pack is built from the artwork in `scenes/` and `obs-control icons/`. Naming decides pairing:

```
scene-brb-anim.gif        the idle look
scene-brb-on-anim.gif     the live look        ("-on-"  for scenes)
ctrl-record-anim.gif      the idle look
ctrl-record-live-anim.gif the live look        ("-live-" for controls)
```

After adding or changing artwork:

```bash
python3 build-icons.py
```

That rescales everything to 126×126 (the S15's native key size), writes a static PNG next to
each GIF, and regenerates the two generated scripts in `com.juanpena.obscontrol.sdPlugin/icons/`.
Both the plugin page and the inspector run from `file://`, where `fetch()` and `XMLHttpRequest`
are blocked — hence the generated `.js` files rather than JSON.

Anything with no artwork yet (mic, desktop audio) falls back to a glyph the plugin draws in the
same style. Those are listed under **Built in** in the icon picker.

### If keys come up blank

`setImage` may not accept animated GIFs on every Streonor build. Untick **Animated icons** under
**OBS connection** — keys then use the static first frame, which always works.

## Install

```bash
./install.sh
```

Copies the plugin into `~/Library/Application Support/HotSpot/StreamDock/plugins/` and restarts
Streonor. Restarting briefly blanks the decks.

## Tests

```bash
node test/test-obs.mjs
```

```bash
node test/test-relay.mjs
```

`test-obs.mjs` runs `plugin/obs.js` unmodified against a mock obs-websocket v5 server: the auth
handshake, every request the plugin makes, events arriving from OBS, wrong/missing passwords, and
reconnect after an OBS restart. `test-relay.mjs` runs `plugin/relay.js` against a mock CTD Relay:
pairing (pending, approved, denied), `/status` parsing, profiles, a revoked token and Relay being
down.

## Layout

```
com.juanpena.obscontrol.sdPlugin/
  manifest.json          nine single-state actions
  plugin/
    index.js             tile state, image selection, caching
    obs.js               obs-websocket v5 client, one shared connection
    relay.js             CTD Relay client: status, profiles, pairing
    draw.js              canvas glyphs and Relay readouts, in CTD tokens
    sha256.js            auth hashing (crypto.subtle, with a plain fallback)
  pi/                    property inspector — dropdowns, icon picker, Relay linking
  fonts/                 Chakra Petch, Space Grotesk, Space Mono (CTD type)
  icons/                 generated by build-icons.py
```
