<p align="center">
  <img src="src/assets/logo-256.png" width="128" height="128" alt="Ghost In The Script logo: a small ghost writing in a book" />
</p>

<h1 align="center">Ghost In The Script</h1>

<p align="center">
  A Windows teleprompter that floats above your slides and keeps your script out of supported screen recordings.<br/>
  Made by Janitha Illankoon.
</p>

> [!CAUTION]
> **Responsible use and academic integrity**
>
> Ghost In The Script is designed for legitimate presentation, accessibility, rehearsal, and productivity purposes.
>
> Users are responsible for ensuring their use of this software complies with applicable academic, institutional, professional, and examination policies.
>
> The developer does not endorse academic dishonesty and, to the extent permitted by law, assumes no responsibility for disciplinary actions resulting from misuse of the software.
>
> Mascot animations are fictional and humorous representations of various scenarios, including potential misuse. They do not constitute encouragement or endorsement of academic dishonesty.

<p align="center">
  <a href="https://github.com/JanithaIllankoon/ghost-in-the-script/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://janithaillankoon.dev/ghost-in-the-script/">Product page</a>
</p>

<p align="center">
  Want this with your own branding? <a href="https://services.janithaillankoon.dev/packages/">See packages and prices</a>.
</p>

<p align="center">
  ✅ Tested and verified working with <b>Panopto</b>, <b>Zoom</b>, <b>Microsoft Teams</b> and <b>OBS Studio</b>.
</p>

<p align="center">
  <a href="https://origintech.live/products/ghost-in-the-script" target="_blank"><img src="https://origintech.live/badge.svg" alt="Ghost In The Script — featured on Origin Tech" width="200" height="44"></a>
</p>

> **AI-assisted project.** I built Ghost In The Script with the help of an AI coding assistant (Claude, by Anthropic). Much of the code was written with Claude; I directed the design, reviewed the code, fixed issues by hand and tested every release.

---

Place your script just below your webcam so you can read while looking at the camera. Before you record or share your screen, check that **Recording Protection** shows a green **On**. It's off in these screenshots so you can see the app.

![Script editor with formatting tools, the script library and playback controls](docs/v2.0.0/main-light.png)

## What's new in 2.0.0

I used [Stoa](https://github.com/JanithaIllankoon/Stoa), my open-source design guide for AI coding agents, to redesign the interface. In the editor above, thin dividers separate the script library, writing area and playback controls. You can [read the guide](https://github.com/JanithaIllankoon/Stoa/blob/main/DESIGN.md) or [see before-and-after examples on my blog](https://janithaillankoon.dev/blog/stoa/).

- **[Hand gestures](#hand-gestures)** let you pause, change speed, step through lines and reposition the prompter using your webcam.
- **[Assistant](#assistant-experimental)** can draft and format scripts or adjust the prompter using a local Ollama model. This feature is experimental.
- **[Pictures and GIFs](#script-formatting)** scroll with your script. You can adjust their size, position and transparency directly in the prompter.
- **[Recording Protection](#recording-protection)** now has a switch beside the playback controls and warns you if you start with protection off.

## What it does

### Three ways to scroll

| Mode | What happens |
|---|---|
| Fixed Speed | Scrolls at a steady speed. Change it while it runs with the hotkeys or the slider. |
| Voice Activated | Scrolls while you talk and stops when you pause. |
| Follow My Voice | Listens to your words and keeps the line you're reading on the guide. It waits while you ad-lib, catches up if you skip a line, and jumps if you start reading somewhere else. |

Speech recognition runs on your PC with [Vosk](https://alphacephei.com/vosk/). Nothing you say leaves your computer.

### Floating prompter

Hover over the prompter to reveal the toolbar. You can pause, change speed or switch scrolling modes. Use **Previous** and **Next** to move one line at a time. **Controls** shows or hides the main window, and **Click Through** lets you interact with your slides underneath.

<p align="center">
  <img src="docs/v2.0.0/overlay-light.png" width="49%" alt="Light prompter with playback controls and a blue reading guide" />
  <img src="docs/v2.0.0/overlay-dark.png" width="49%" alt="Dark prompter with a cue, elapsed time and progress bar" />
</p>

The prompter and main window have separate light and dark themes. Use the theme button on the toolbar for the prompter and the one at the bottom of the sidebar for the editor. To see more of your slides through the script, lower **Settings > Colours > Background Opacity**.

Adjust the font, spacing, margins and alignment, dim lines you've read or mirror the text for teleprompter glass. Choose arrows, a line or a band for the reading guide and set its height to keep your eyes near the camera.

### Recording protection

Turn on **Recording Protection** in the main window to hide both windows from supported capture tools. The indicator turns green when Windows confirms protection for both. If it says **Error**, check your capture settings and make a test recording before presenting.

If you press **Start Prompting** without confirmed protection, choose **Turn On And Start** to enable it first. Turning protection off during playback pauses the script and asks whether to resume.

To take a screenshot, toggle **Settings > Window > Allow Screenshots** or press **Ctrl+Alt+S**. This also makes both windows visible to recordings and screen sharing. Turning **Recording Protection** back on disables **Allow Screenshots**.

Both windows stay off the taskbar by default. Minimising sends the main window to the tray. Reopen it from the ghost icon near the clock or press **Ctrl+Alt+O**. You can change taskbar visibility under **Settings > Window**.

## Install

1. Download `Ghost-In-The-Script_x.y.z_x64-setup.exe` from the [latest release](https://github.com/JanithaIllankoon/ghost-in-the-script/releases/latest).
2. Run it. It installs for your Windows user only, so it doesn't need admin rights.

Needs Windows 10 version 2004 or newer, or Windows 11. Windows SmartScreen may warn you because the installer isn't code-signed. Choose **More info**, then **Run anyway**.

If you installed one of the early test builds from before the first public release, uninstall it from **Settings > Apps** (it has the same ghost icon). Your scripts are kept.

## Using it

1. Write or paste your script, or import a `.txt`, `.md`, `.docx` or `.rtf` file. You can also drag it into the editor.
2. Pick a scrolling mode and select **Show Prompter** to position the window before you start.
3. Drag the dotted handle on the toolbar to move the prompter under your webcam. Resize it from any edge.
4. Check that **Recording Protection** is on, then press **Start Prompting** or **Ctrl+Alt+Space** from any app.

The first time you open the prompter, three tips introduce the drag handle, **Click Through** and the reading guide. Press **Got It** to move through the tips.

### Hotkeys

| Action | Default keys |
|---|---|
| Play / pause | Ctrl+Alt+Space |
| Faster / slower | Ctrl+Alt+Up / Ctrl+Alt+Down |
| Back / forward one line | Ctrl+Alt+PageUp / Ctrl+Alt+PageDown |
| Back to the start | Ctrl+Alt+Home |
| Switch scroll mode | Ctrl+Alt+M |
| Click-through on / off | Ctrl+Alt+K |
| Show / hide the prompter | Ctrl+Alt+P |
| Show / hide the main window | Ctrl+Alt+O |
| Toggle Allow Screenshots | Ctrl+Alt+S |

Change them under **Settings > Hotkeys**. If another app already uses one, the main window tells you and offers to change it.

**Every shortcut in one place:** press **Ctrl+/** in either window, select **Shortcuts** below the editor, or press **?** on the prompter's toolbar.

When the prompter has focus: Space plays and pauses, Up and Down change the speed, PageUp and PageDown move a line, Home rewinds, and M switches mode. The mouse wheel scrolls by hand, and double-clicking a word jumps there.

**Click-through** lets clicks pass through the prompter to the app underneath. While it's on, a small badge on the prompter says so. Turn it off with **Ctrl+Alt+K**, the **Turn off** button in the main window, or **Turn off click-through** in the tray menu.

**Tray menu** (right-click the ghost near the clock): show the main window, show or hide the prompter, play or pause, turn off click-through, move the prompter to the top centre (handy if it ends up off-screen), and quit.

### Script formatting

Select text and use the toolbar, or type the marks below. Press **Preview** to see the formatted script. Press the pencil icon or double-click the preview to return to editing.

```
**bold**   *italic*   __underline__   ==highlight==
[note to yourself]     shown in the cue colour, skipped by voice tracking
{red}coloured words{/} any colour name or #hex
blank line             new paragraph
\*  \_  \=  \[  \{     the character itself, not a mark
```

Marks pair up within a paragraph. A mark with no partner, like the star in `5 * 3`, shows as typed. Extra marks show as text, so `****Bold****` is **\*\*Bold\*\*** in bold.

**Pictures and GIFs.** Put the cursor where you want a visual cue, then select **Picture**, paste an image or drop one into the editor. PNG, JPEG, GIF and WebP files are supported. Each picture gets its own line. In the prompter, hover over the picture and select the pencil to change its size, alignment or transparency.

**Saving and backups.** The app saves scripts automatically. Search the library in the sidebar, export the current script as a `.txt` file or select **Back Up All Scripts** beside **Import** to download a ZIP with one text file per script and a separate folder for pictures.

### Assistant (experimental)

Open **Assistant** in the sidebar to draft a script, edit a passage or change prompter settings without leaving the editor.

1. Follow the setup panel to install and start [Ollama](https://ollama.com/download/windows) on your PC.
2. If you need a model, run `ollama pull gemma4:e4b` in PowerShell or Command Prompt. You can also choose a model you've already downloaded.
3. Once the panel says **Ready**, try “Add a [PAUSE] cue after the first paragraph” or “Make the text bigger and switch to dark mode”.

Review the changes in the editor. **Undo These Changes** restores the state before the latest edit. The Assistant asks for confirmation before replacing a whole script or deleting one.

![The Assistant creating a script and asking which text to make bold beside the dark editor](docs/v2.0.0/assistant.png)

### Other languages

The built-in speech model is English. For another language, or better accuracy, download a model from the [Vosk model list](https://alphacephei.com/vosk/models), unzip it, and paste the folder path under **Settings > Voice > Speech Model Folder**.

## Hand gestures

Open **Settings > Remote**, turn on **Control The Prompter With Hand Gestures** and choose your camera. Turn on **Show What The Camera Sees** if you want to check which gesture the app recognises. Select **Save**, then **Show Prompter**.

<p align="center">
  <img src="docs/v2.0.0/remote.png" width="400" alt="Remote settings with phone pairing, camera preview, camera selection and pinch controls" />
</p>

Hold a gesture in view of the webcam for about half a second.

| Gesture | Action |
|---|---|
| Open palm | Play or pause |
| Thumb up or down | Speed up or slow down. Hold to keep adjusting. |
| Point up with one finger | Go back one line |
| Make a peace sign | Go forward one line |
| Pinch thumb and index finger on one hand, hold, then move | Move the prompter. Release to leave it in place. |
| Pinch with both hands, then move them apart or together | Enlarge or shrink the prompter |

You can turn off either pinch gesture separately. The camera runs only while the prompter is visible. If your recording app is already using the webcam, choose another camera or enable camera sharing in Windows if available.

## Phone remote

Control the prompter from your Android phone with the **Ghost Remote** app while you stand away from the PC. Download `Ghost-Remote_x.y.z.apk` from the [latest release](https://github.com/JanithaIllankoon/ghost-in-the-script/releases/latest) and install it on your phone. Android may ask you to allow installs from your browser or file manager first.

1. On the PC, open **Settings > Remote** and turn on **Allow A Phone To Control The Prompter**. The pairing QR code appears on the prompter and in Settings.
2. In Ghost Remote, press **Scan QR Code** and scan it.

The phone and the PC need to be on the same Wi-Fi. The first time, Windows may ask whether Ghost In The Script can use the network: allow it on private networks. After pairing, the phone reconnects to the same PC on its own.

Use the **Read** and **Position** tabs at the bottom of the screen. To pair another PC or forget the current one, open **More Options** at the top right.

- **Read:** play and pause, the time so far with the total and how far through you are, a slider to jump anywhere in the script, back or forward one line, **Stop And Rewind**, reading pace, and scroll mode.
- **Position:** move the prompter, put it at the top centre of the screen, **Reset To Screen Centre** if it ends up somewhere you can't reach, change its width and height, and turn click-through on or off. **Fine Adjustment** makes each step smaller.
- **Latency Log** (the graph icon at the top): how quickly the PC answers, for pings and for each control, with **Copy Log** to share it.

The phone can only drive the prompter. It can't show or hide windows or reach the main window, and nothing connects without the pairing code. **New Pairing Code** in Settings disconnects phones paired with the old one. The connection stays on your local network.

## Not GhostPrompter

Ghost In The Script is not related to **GhostPrompter**, a separate, paid teleprompter from another developer. Ghost In The Script is free and MIT licensed, and its only official sources are this repository and [janithaillankoon.dev/ghost-in-the-script](https://janithaillankoon.dev/ghost-in-the-script/).

## Limits

- It can't hide from a camera or phone pointed at your screen, or from a hardware capture card.
- Recording Protection also hides the windows from your own screenshots. Allowing screenshots makes both windows visible to recordings.
- The tray icon near the clock is part of the screen, so a full-screen recording can show it. Windows 11 usually tucks new tray icons into the hidden icons menu (the ^ arrow), and you can keep it there under **Settings > Personalization > Taskbar > Other system tray icons**.
- Windows only.

## Your data

Scripts and settings are saved on your PC in `%APPDATA%\app.ghostprompter.desktop\data.json`. Pictures and GIFs live in the `images` folder alongside it.

Speech and hand gestures are processed on your PC. The app doesn't save or send webcam video. The optional Assistant sends requests and script context to Ollama on this PC. Downloading Ollama and its models requires internet access. Ghost Remote communicates over your local network.

## Build it yourself

You need Node.js 20 or newer, Rust with the MSVC toolchain, and the Visual Studio C++ build tools.

```bash
npm install
npm run app:dev     # run the app with live reload
npm run app:build   # build the installer into src-tauri/target/release/bundle/nsis
```

The first run downloads the Vosk speech engine and English model (about 55 MB) from their official sources and checks their SHA-256 hashes. They are kept out of git because of their size. You can also fetch them yourself with `npm run setup:speech`. The same goes for the hand-gesture model (about 8 MB, from Google's MediaPipe models) and runtime: `npm run setup:gestures`.

To check the interface in a normal browser without the Rust side, run `npm run dev` and open `http://localhost:1420/dev/controls.html` or `/dev/prompter.html`. These dev-only pages fake the backend. Add `?skip=1` to skip the start screen, or `?fail=save`, `?fail=load`, `?capture=fail` or `?empty=1` to see the error and empty states.

| Folder | What's inside |
|---|---|
| `src/controls/` | Main window, scripts, editor, Assistant, playback controls and settings |
| `src/prompter/` | Floating prompter and hand gestures |
| `src/shared/` | Script formatting, voice matching (`align.ts`), settings |
| `src-tauri/src/` | Rust code for recording protection, hotkeys, speech, storage, Ghost Remote and Ollama |
| `scripts/` | Fetches speech and gesture files |
| `dev/` | Browser preview pages for development |

The [2.0.0 screenshots](docs/v2.0.0/) show the current desktop interface. [DESIGN.md](DESIGN.md) describes the earlier 1.5.0 design.

## Built with

- [Tauri 2](https://tauri.app) (MIT / Apache-2.0)
- [Vosk](https://github.com/alphacep/vosk-api) speech recognition and its small English model (Apache-2.0)
- [MediaPipe](https://github.com/google-ai-edge/mediapipe) for hand gesture recognition
- [DM Sans](https://fonts.google.com/specimen/DM+Sans) via Fontsource and Expo Google Fonts (SIL Open Font License 1.1)
- [JSZip](https://stuk.github.io/jszip/) for reading Word files (MIT)

## License

[MIT](LICENSE) © 2026 Janitha Illankoon. You can use, change and share the code, including in your own projects, as long as you keep the copyright notice. The bundled third-party parts keep their own licenses, listed above.

## Support the project

If it saves you a retake, a star on GitHub helps other presenters find it.
