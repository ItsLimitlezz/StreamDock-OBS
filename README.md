<p align="center">
  <img src="com.juanpena.obscontrol.sdPlugin/images/plugin.png" alt="" width="96">
</p>

<h1 align="center">CTD OBS Control</h1>

<p align="center"><b>CTD OBS on your deck. Scenes, audio, stream, record and every platform you're live on, at a glance.</b></p>

<p align="center">
  <a href="https://github.com/ItsLimitlezz/StreamDock-OBS/releases/latest">Download</a>,
  <a href="#set-up">set up</a>,
  <a href="#keys">keys</a>,
  <a href="#info-badges">info badges</a>,
  <a href="#build">build</a>
</p>

![CTD OBS Control on a Streonor S15: fifteen keys, with three info badges down the right side](docs/streonor-s15.png)

<sub>A mockup of a Streonor S15. The keys and badges are exactly what the plugin draws.</sub>

A plugin for Streonor and StreamDock decks that runs **CTD OBS**, CineTech Digital's build of OBS Studio. It talks to the obs-websocket server built into CTD OBS, so it works with standard OBS Studio too.

- **Pick, don't type.** Scenes, audio inputs and browser sources come from live dropdowns, read straight from OBS.
- **A dark key is idle, a solid key is running.** Cyan is on, magenta is on air, red is recording, amber is paused.
- **It follows OBS both ways.** Change a scene in OBS and the keys change too.
- **Your icons stay put.** The plugin stores your choice itself, so the deck software can't wipe it.
- **It sees past OBS.** Link [CTD Relay](https://github.com/ItsLimitlezz/ctd-relay) and the deck shows every platform's state and viewers.

## Install

Download the latest version from [Releases](https://github.com/ItsLimitlezz/StreamDock-OBS/releases/latest):

| System | File |
| --- | --- |
| macOS 10.15 or later | `CTD-OBS-Control-<version>-macOS.pkg` |
| Windows 10 or later | `CTD-OBS-Control-<version>-Windows.exe` |
| By hand | `CTD-OBS-Control-<version>.zip` |

Then quit and reopen Streonor or StreamDock. That blanks the deck for a moment, so do it off air. Neither installer needs an admin password.

The installers aren't signed yet, so the system asks first. On macOS, open **System Settings, Privacy & Security** and choose **Open Anyway**. On Windows, choose **More info**, then **Run anyway**.

To install by hand, unzip and move the `com.juanpena.obscontrol.sdPlugin` folder into the plugins folder:

- macOS: `~/Library/Application Support/HotSpot/StreamDock/plugins`
- Windows: `%APPDATA%\HotSpot\StreamDock\plugins`

## Set up

1. In CTD OBS, open **Tools, WebSocket Server Settings**. Turn the server on and note the port and password.
2. Drag an action from the **CTD** group onto a key.
3. In the key's settings, open **OBS connection**, enter the password and press **Reconnect**. Every key shares it, so you do this once.
4. Pick a scene or input, then an icon.

## Keys

| Action | Press | Fills with colour while |
| --- | --- | --- |
| **Scene** | Switch to that scene | the scene is on program |
| **Audio Mute** | Mute or unmute that input | the input is unmuted |
| **Stream** | Start or stop streaming | streaming, in magenta |
| **Record** | Start or stop recording | recording, in red (amber if paused) |
| **Record Pause** | Pause or resume the recording | paused, in amber |
| **Virtual Camera** | Start or stop the virtual camera | it's running |
| **Refresh Browser** | Reload a browser source, cache and all | never, it has no live state |
| **Relay Status** | Refresh now | see [Info badges](#info-badges) |
| **Relay Destination** | Open that platform's stream | see [Info badges](#info-badges) |

If OBS can't be reached, every OBS key says **Offline** and comes back by itself.

**Clocks.** Stream, Record and Record Pause count up while live, using OBS's own time. A paused recording holds its number. The Stream key can count from OBS starting its output, or from Relay going live, which is what viewers see.

**Icons.** Every key can use the CTD line icons or your own artwork. The switch is in any key's settings, under **Icon**, and applies to the whole deck.

![The same keys on a classic 15-key desktop deck](docs/classic-15-key.png)

<sub>A mockup of the same keys on a classic Elgato-style 15-key deck. The plugin is made for Streonor and StreamDock and hasn't been tested in Elgato's app.</sub>

## Info badges

The S15 has three small screens beside its keys. Relay Status and Relay Destination are drawn for them: a colour band for the state, one thing to read, one line of detail. They work on a normal key too.

- **Relay Status** shows the run time and total viewers, or viewers only. If a platform drops, a red band says how many are down.
- **Relay Destination** shows one platform: live with its viewers, down and what Relay is doing about it, connecting, or idle.
- In Relay's test mode the band is cyan and says **Test**, because every platform is private.

A Stream or Record action placed there shows its clock in the same layout.

**Link Relay.** Open a Relay key's settings, enter Relay's address (like `192.168.1.20:30080`) and press **Connect to CTD Relay**. Approve the code it shows in Relay, under **Settings, API**. The token can only read status, and every key shares it. Relay's API can't start or stop a stream, so these keys only show and refresh.

## Your own artwork

Put 192 × 192 GIFs in `scenes/` or `obs-control icons/`. The name pairs them up:

```
scene-brb-anim.gif          idle
scene-brb-on-anim.gif       live, for scenes
ctrl-record-anim.gif        idle
ctrl-record-live-anim.gif   live, for controls
```

Then rebuild the pack, which needs ffmpeg:

```bash
python3 build-icons.py
```

Choose **Your artwork** under **Icon** to use it. If keys come up blank, turn off **Animated icons** there: some deck versions don't take GIFs. An icon with no CTD version always shows its artwork.

## Build

There is nothing to compile. `./install.sh` copies the working folder into Streonor on a Mac and restarts it.

Run the tests with Node 22 or later. They run the real OBS and Relay clients against mock servers:

```bash
node test/test-obs.mjs
node test/test-relay.mjs
```

[GitHub Actions](.github/workflows/build.yml) tests every push, builds both installers and installs each on a clean machine to check it. To publish a release, raise `Version` in `manifest.json` and push to `main`.

```
com.juanpena.obscontrol.sdPlugin/
  manifest.json      nine single-state actions, and the version
  plugin/            index.js (keys), obs.js, relay.js, draw.js, glyphs.js
  pi/                the settings panel
  icons/             made by build-icons.py
packaging/           macOS and Windows installers
tools/               build-images.mjs, which draws the action icons and the pictures above
```

To redraw the action icons and the pictures above, with Chrome installed:

```bash
node tools/build-images.mjs
node tools/build-images.mjs --decks
```

**Why one state per action.** Deck software stores a key's picture per state, and its icon picker only writes the state you're looking at. Plugins that flip between two states lose your picture on the first flip. Every action here has one state, and the plugin draws the image itself.

## Credits

Set in [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) (SIL Open Font License). Icons from [Lucide](https://lucide.dev) (ISC). Streonor, StreamDock, Elgato and OBS belong to their owners, and this project isn't affiliated with them.
