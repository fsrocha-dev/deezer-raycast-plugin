# Deezer Controls

A Raycast-format extension to control the **Deezer** desktop app on macOS: play/pause, next
and previous track, volume, shuffle, repeat and what's playing, plus a menu bar player.

It was built and tested on Tinycast, a macOS launcher that runs Raycast extensions. It only
uses the public Raycast API, so it should also work on Raycast, but it hasn't been tested
there.

Everything happens in the background: Deezer doesn't come to the front, the cursor doesn't
move and no menu flashes on screen.

The extension's interface (command names, HUD and error messages) is in Brazilian Portuguese.
This README gives the English meaning next to each one.

> Independent project, not affiliated with Deezer or Raycast.

## Contents

- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
- [Permissions](#permissions)
- [Commands](#commands)
- [Preferences](#preferences)
- [How it works](#how-it-works)
- [Security](#security)
- [Error messages](#error-messages)
- [Development](#development)
- [Limitations](#limitations)
- [Credits](#credits)

## Features

- Play/pause (toggle, or force one state), next and previous track.
- Deezer's own volume up and down, in configurable steps.
- Shuffle on/off and repeat (off → all → one).
- Current track in a HUD ("title — artist").
- Menu bar player with the current track and every control.
- Diagnose view that shows what the extension sees in Deezer.
- Works with Deezer in any language: menus are found by structure and keyboard shortcuts,
  never by their text.
- Every error says what to do, and opens the right System Settings pane when a permission is
  missing.

## Requirements

| Item | Tested version | Notes |
| --- | --- | --- |
| macOS | 27.2 (Apple Silicon) | The bundled `assets/deezer-ctl` helper is arm64. On Intel Macs, rebuild it (see [Development](#development)). |
| Deezer for Mac | 8.0.10 (Electron 38.4.0) | The official app, `com.deezer.deezer-desktop`. |
| Tinycast | 0.19.1 | Or Raycast (untested). |
| Node.js + npm | Node 24 | Only to build the extension. |
| Apple Command Line Tools | — | Only to rebuild the Swift helper. |

## Installation

```bash
git clone git@github.com:fsrocha-dev/deezer-raycast-plugin.git
cd deezer-raycast-plugin
npm install
npm run build
```

`npm run build` runs `ray build -e dist`, which writes the ready-to-use package to
`~/.config/raycast/extensions/deezer-controls`.

In **Tinycast** there are two ways to install it:

- **Import from Raycast** imports what's in `~/.config/raycast/extensions`, including this
  extension.
- **Install Extension** points at the project folder. Tinycast runs `npm install` and
  `ray build` itself.

To update after changing the code, run `npm run build` again and re-import (or reinstall)
it in Tinycast.

In **Raycast**, `npm run dev` (`ray develop`) loads the extension in development mode.

## Permissions

In **System Settings › Privacy & Security**:

| Pane | What to enable | Why |
| --- | --- | --- |
| Accessibility | **Tinycast** (or Raycast) | To read and press items in Deezer's menu. "System Events" doesn't show up in this list, and it doesn't need to. |
| Automation | **Tinycast → System Events** | macOS asks on the first run. Leave it on. |

Play/pause, next and previous need no permission at all: they use the `deezer-ctl` helper
(see [How it works](#how-it-works)).

When a permission is missing, the extension shows a warning and opens the right System
Settings pane.

## Commands

| Command | Mode | What it does | Feedback (HUD) |
| --- | --- | --- | --- |
| Tocar/Pausar (Play/Pause) | no view | Toggles playback. If Deezer is closed, opens it (it doesn't start playing by itself). | `▶︎ Tocando` (playing) / `⏸ Pausado` (paused) / `Abrindo o Deezer…` (opening Deezer) |
| Tocar (Play) | no view | Only plays. Opens Deezer if it's closed. | `▶︎ Tocando` or `▶︎ Já está tocando` (already playing) |
| Pausar (Pause) | no view | Only pauses. | `⏸ Pausado` or `⏸ Já está pausado` (already paused) |
| Próxima Faixa (Next Track) | no view | Skips ahead and waits up to 3 s for the new track. | `⏭ title — artist` |
| Faixa Anterior (Previous Track) | no view | Goes back and waits up to 3 s for the new track. | `⏮ title — artist` |
| Aumentar Volume (Volume Up) | no view | Raises Deezer's volume (not the system volume). | `🔊 Volume +` |
| Diminuir Volume (Volume Down) | no view | Lowers Deezer's volume. | `🔉 Volume −` |
| Alternar Aleatório (Toggle Shuffle) | no view | Turns shuffle on or off. | `🔀 Aleatório ligado` (on) / `➡️ Aleatório desligado` (off) |
| Alternar Repetição (Cycle Repeat) | no view | Off → all → one → off. | `🔁 Repetir: todas` (repeat: all) |
| Faixa Atual (Current Track) | no view | Shows what's playing. | `▶︎ title — artist`, `Faça login no Deezer` (log in to Deezer) or `Nada carregado no Deezer` (nothing loaded) |
| Player na Barra de Menus (Menu Bar Player) | menu bar | ▶︎/⏸ icon with the track name, refreshed every 10 s. The menu has the track, play/pause, next, previous, shuffle, a repeat submenu (✓ on the current mode), volume and "Open Deezer". | — |
| Diagnóstico do Deezer (Deezer Diagnostics) | view | Shows the fields read from Deezer and the raw output, with a copy action. Useful when opening an issue. | — |

The no-view commands work well with keyboard shortcuts, if your launcher lets you set them.

## Preferences

Extension-wide (apply to every command):

| Preference | Default | Effect |
| --- | --- | --- |
| Passos de volume (Volume steps) | 1 | How many Deezer volume steps each Volume Up/Down moves (1, 2, 3 or 5). |
| Mostrar a faixa ao pular (Announce track when skipping) | on | After next/previous, shows the new track's name. When off, shows only "Próxima faixa"/"Faixa anterior" (next/previous track) without waiting. |

Menu Bar Player:

| Preference | Default | Effect |
| --- | --- | --- |
| Mostrar o nome da faixa na barra (Show track name in the menu bar) | on | When off, shows only the icon. |
| Tamanho máximo do título (Maximum title length) | 30 | Characters before truncating with an ellipsis. |

## How it works

Deezer for Mac is an Electron app without an AppleScript dictionary, so you can't just send it
"play" as you can with Spotify or Music. The extension takes two paths:

```
Command in Tinycast
  └─ src/deezer.ts
       ├─ osascript + System Events ──► Deezer's "Play" menu
       │     state, volume, shuffle, repeat, current track
       └─ assets/deezer-ctl ──► debugger of Deezer's main process
             play/pause, next, previous
```

### 1. Deezer's "Play" menu (System Events)

Deezer's menu bar has a "Play" menu ("Reproduzir" in Portuguese) with 9 fixed items:

| # | Item | Shortcut |
| --- | --- | --- |
| 1 | Play/Pause (the label becomes "Pause" while playing) | Space |
| 2 | Next | ⇧→ |
| 3 | Previous | ⇧← |
| 4 | — | |
| 5 | Shuffle ▸ [On, Off] | |
| 6 | Repeat ▸ [Off, All, One] | |
| 7 | — | |
| 8 | Volume up | ⌘↑ |
| 9 | Volume down | ⌘↓ |

An AppleScript embedded in `src/deezer.ts` runs through `osascript` while Deezer stays in the
background:

- **Finds the menu by structure**: it tries position 5 of the menu bar first (Apple, Deezer,
  Edit, View, Play…). If that doesn't match, it scans the others for a 9-item menu whose items
  5 and 6 have submenus of 2 and 3 entries. That's why it works in any language.
- **Reads the state**:
  - playing: item 1's label differs from the menu title (when paused, both read
    "Play"/"Reproduzir");
  - shuffle and repeat: which submenu entry has the ✓ mark (the `AXMenuItemMarkChar`
    attribute);
  - enabled items: with nobody logged in, Deezer disables the whole menu;
  - current track: the window title, formatted `title - artist - Deezer`. It's split on the
    last " - ", so titles containing hyphens still parse correctly. With no window, it falls
    back to the tooltip of Deezer's menu bar icon.
- **Triggers** volume, shuffle and repeat by pressing the items through Accessibility.

The script outputs `key=value` lines (`playing=true`, `shuffle=1`, `windows=…`), which
`parseStatus` turns into a `DeezerStatus`. AppleScript error codes (1000 Deezer closed, 1001
menu not found, 1002 item disabled, −1743 no Automation permission, −1719 no Accessibility
permission) become the messages listed in [Error messages](#error-messages).

Deezer takes up to ~3 s to update the play/pause label after a change. That's why the
play/pause HUD is based on the state read before the command, and why the menu bar player
waits a moment before refreshing.

### 2. Why play/pause/skip need another path

Deezer wraps the handlers of those three items like this:

```js
function noAcceleratorTrigger(fn) {
  return (item, window, event) => { event.triggeredByAccelerator || fn(); };
}
```

Electron flags every activation that isn't a real mouse click as `triggeredByAccelerator`, so
an Accessibility press arrives as a "shortcut" and gets dropped. The item looks clicked, but
nothing happens. Shuffle, repeat and volume aren't wrapped, which is why path 1 works for
them.

These were tried and discarded before the current solution:

| Attempt | Result |
| --- | --- |
| Accessibility press (System Events / `AXPress`) | Dropped by `noAcceleratorTrigger`. |
| Simulated media keys (⏯ ⏭ ⏮) | Deezer doesn't react, and the key may reach another app. |
| Keyboard shortcut (Space) with Deezer in front | Doesn't work, and it steals focus. |
| Fake mouse events sent to the process | Ignored. |
| Real mouse click on Deezer's menu bar icon menu | Works, but the cursor moves and the menu flashes. Discarded for being visible. |

### 3. The `deezer-ctl` helper

Deezer ships with the Node debugger enabled in its main process (the `NodeCliInspect`
Electron fuse). Sending `SIGUSR1` to that process starts the debugger on `127.0.0.1:9229`.
Through it, the extension presses the menu item as if it were a mouse click, with
`item.click({ triggeredByAccelerator: false })`. Nothing in Deezer is installed or modified.

`helper/deezer-ctl.swift` (compiled to `assets/deezer-ctl`) does this on every command:

1. **One run at a time**: takes a lock on `$TMPDIR/deezer-ctl.lock` (waits up to 6 s).
2. **Checks the port without connecting to it**: reads the socket table of Deezer's process
   (`proc_pidinfo`/`proc_pidfdinfo`). If the debugger from a previous run is still shutting
   down, it waits for it to close (up to 1.5 s).
3. **Starts the debugger**: `kill(pid, SIGUSR1)`, then waits for Deezer to open port 9229 (up
   to 3 s).
4. **Finds the session address**: `GET http://127.0.0.1:9229/json/list` with
   `Connection: close`, which returns the `webSocketDebuggerUrl`.
5. **Runs the command**: opens the WebSocket and sends a single `Runtime.evaluate` with a
   snippet that:
   - checks `process.pid`, and does nothing if the process on the other end isn't Deezer;
   - walks `Menu.getApplicationMenu()` and finds the item by its accelerator (`Space`,
     `Shift+Right`, `Shift+Left`), never by its text;
   - checks that the item is enabled, then calls
     `item.click({ triggeredByAccelerator: false })`;
   - is wrapped entirely in `try/catch`, and schedules `inspector.close()` 400 ms later.
6. **Disconnects right away**: closes the WebSocket and the HTTP session. When the debugger
   shuts down 400 ms later, there's no connection left open.

Each command takes about 100 ms, and the port stays open for about half a second.

`deezer-ctl` exit codes (the extension turns them into messages):

| Code | Meaning |
| --- | --- |
| 0 | OK. Prints `{"ok":true,"clicked":"Next"}`. |
| 2 | Wrong usage (unknown action). |
| 10 | Deezer is not running. |
| 13 | Item or menu not found. |
| 14 | Item disabled (e.g. nothing in the queue). |
| 15 | Deezer didn't reply, or the reply was unexpected. |
| 16 | Another process is on port 9229. |
| 17 | The debugger didn't start. |
| 18 | Another run held the lock for more than 6 s. |

With `DEEZER_CTL_DEBUG=1`, the helper describes each step on stderr:

```bash
DEEZER_CTL_DEBUG=1 ./assets/deezer-ctl next
```

## Security

While the debugger is on (about 0.5 s per command), any program on your Mac could connect to
it and run code inside Deezer, where your account is logged in. It only accepts connections
from your own Mac (`127.0.0.1`) and shuts down by itself right after. The rest of the time,
the port is closed.

During development, two problems made Deezer quit. The safeguards below exist because of
them:

- **Any uncaught exception in the main process makes Deezer exit.** Deezer's Sentry (Raven)
  handler calls `process.exit(1)` in that case. That's why all evaluated code is wrapped in
  `try/catch`, and why the callback that shuts the debugger down uses a reference taken
  beforehand (the debugger console's `require` no longer exists when a `setTimeout` fires).
- **Shutting the debugger down while a connection is still open can crash Deezer.** The crash
  (SIGSEGV) happens on the debugger thread while the main thread waits for it inside
  `inspector.close()`. Because of this:
  - the shutdown happens only 400 ms later, after `deezer-ctl` has disconnected;
  - runs are serialized, so one command never connects while the previous one is shutting
    down;
  - the port is checked through the socket table, without opening extra connections to it;
  - the HTTP request uses `Connection: close`, so no connection is left hanging.

With these safeguards, the current version went through more than 200 runs against an
isolated test process, including bursts of simultaneous commands, and 42 runs against the
real Deezer app, with no crashes.

If you'd rather not use the debugger, delete `assets/deezer-ctl`. Play/pause, next and
previous will then show an error, and everything else keeps working.

## Error messages

| Message (as shown) | Meaning | Cause | What to do |
| --- | --- | --- | --- |
| O Deezer não está aberto | Deezer is not running | The app isn't running. | Open Deezer. Play/Pause and Play open it for you. |
| Ative o Tinycast em Ajustes › Privacidade e Segurança › Acessibilidade | Enable Tinycast in Settings › Privacy & Security › Accessibility | The Accessibility permission is missing. | Turn Tinycast on in that pane (the extension opens it). |
| Permita o Tinycast controlar o System Events em Ajustes › Privacidade e Segurança › Automação | Allow Tinycast to control System Events in Settings › Privacy & Security › Automation | The Automation permission is missing. | Turn on "Tinycast → System Events" in that pane. |
| Não achei o menu Reproduzir do Deezer (o app mudou?) | Couldn't find Deezer's Play menu (did the app change?) | A Deezer update changed the Play menu's layout. | Run **Diagnóstico do Deezer** and open an issue with its output. |
| Ação indisponível agora no Deezer | Action unavailable in Deezer right now | The item is disabled: nothing loaded, no next track, or not logged in. | Play something in Deezer, or log in. |
| Outro programa está usando a porta 9229, feche-o e tente de novo | Another program is using port 9229, close it and try again | Another process is listening on 9229, such as Node running with `--inspect`. | Close that program. The rest of the extension keeps working. |
| O Deezer não ligou o modo de controle, tente de novo | Deezer didn't turn on control mode, try again | The debugger didn't start within 3 s, or a Deezer update disabled it. | Try again. If it keeps failing, check the exit code with `DEEZER_CTL_DEBUG=1`. |
| O Deezer não respondeu ao comando, tente de novo | Deezer didn't respond to the command, try again | The debugger started, but no reply came back. | Try again. |
| Utilitário deezer-ctl não encontrado (reinstale a extensão) | deezer-ctl helper not found (reinstall the extension) | `assets/deezer-ctl` is missing from the installed copy. | Run `npm run build` and reinstall. |
| O Deezer demorou demais para responder | Deezer took too long to respond | `osascript` took over 10 s, `deezer-ctl` took over 8 s, or the lock was held for over 6 s. | Try again. Deezer may be frozen. |
| Não consegui falar com o Deezer | Couldn't talk to Deezer | Unexpected error. | Run **Diagnóstico do Deezer**. |

## Development

### Scripts

```bash
npm install
npm run typecheck      # tsc --noEmit
npm run build          # ray build -e dist → ~/.config/raycast/extensions/deezer-controls
npm run build:helper   # rebuilds assets/deezer-ctl
npm run dev            # ray develop (Raycast)
```

`npm run build:helper` needs `swiftc`. If Xcode is installed but its license hasn't been
accepted, call the Command Line Tools compiler directly:

```bash
/Library/Developer/CommandLineTools/usr/bin/swiftc -O \
  -sdk /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk \
  -target arm64-apple-macos13 \
  -o assets/deezer-ctl helper/deezer-ctl.swift
```

For Intel Macs, change the target to `x86_64-apple-macos13`.

### Project structure

```
├── assets/
│   ├── deezer-ctl          # compiled helper (arm64)
│   └── icon.png            # extension icon
├── helper/
│   └── deezer-ctl.swift    # helper source
├── src/
│   ├── deezer.ts           # engine: AppleScript, deezer-ctl, parsing and errors
│   ├── feedback.ts         # HUDs, error handling and play/skip logic
│   ├── play-pause.ts, play.ts, pause.ts
│   ├── next-track.ts, previous-track.ts
│   ├── volume-up.ts, volume-down.ts
│   ├── toggle-shuffle.ts, cycle-repeat.ts
│   ├── current-track.ts
│   ├── menu-bar-player.tsx # menu bar player
│   └── diagnose.tsx        # diagnose view
├── package.json            # manifest: commands and preferences
└── tsconfig.json
```

### Testing the debugger without touching your running Deezer

When compiled with `-D TESTING`, `deezer-ctl` gains a `ping` action (starts and stops the
debugger without touching the menu) and accepts a `TARGET_PID` variable. Deezer's own binary
can run as plain Node (the `RunAsNode` fuse), with the same Electron and Node versions as the
app, which makes an isolated target with no UI:

```bash
swiftc -O -D TESTING -o /tmp/deezer-ctl-test helper/deezer-ctl.swift
echo 'setInterval(() => {}, 1000)' > /tmp/target.js
ELECTRON_RUN_AS_NODE=1 /Applications/Deezer.app/Contents/MacOS/Deezer /tmp/target.js &
TARGET_PID=$! /tmp/deezer-ctl-test ping
```

Running `ping` in a loop and checking that the target process stays alive is a good stability
test before changing how the debugger is started or stopped.

### Debugging

- **Diagnóstico do Deezer** (Deezer Diagnostics) shows everything the AppleScript reads:
  labels, items, shuffle and repeat marks, the icon tooltip and window titles.
- `DEEZER_CTL_DEBUG=1 ./assets/deezer-ctl <playpause|next|previous>` shows each step of the
  helper.
- Deezer's log is at `~/Library/Logs/Deezer/main.log`, and its crash dumps are in
  `~/Library/Application Support/Deezer/Crashpad/completed`.

## Limitations

- Deezer takes up to ~3 s to show the new state (playing/paused) in its menu.
- If another program is using port 9229, play/pause/skip won't work until it closes. Deezer
  doesn't allow changing that port unless it's launched with a special flag.
- A Deezer update may turn off the built-in debugger. If that happens, those three commands
  will fail with "O Deezer não ligou o modo de controle" (Deezer didn't turn on control mode).
- Volume only moves in steps. There's no seek forward/back, liking a track or copying a link.
- With Deezer's window closed (only the menu bar icon), the track name may not show up.
- After toggling shuffle, Deezer itself sometimes clears the "Repeat" mark.
- `assets/deezer-ctl` is compiled for Apple Silicon (arm64).

## Credits

Inspired by Raycast's [Spotify Controls](https://github.com/raycast/extensions/tree/main/extensions/spotify-controls)
extension.
