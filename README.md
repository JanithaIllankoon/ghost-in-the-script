<p align="center">
  <img src="src/assets/logo-256.png" width="128" height="128" alt="Ghost In The Script logo: a small ghost writing in a book" />
</p>

<h1 align="center">Ghost In The Script</h1>

<p align="center">
  A Windows teleprompter that floats above your slides and keeps your script out of supported screen recordings.<br/>
  Made by Janitha Illankoon.
</p>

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

---

Place your script just below your webcam so you can read while looking at the camera. Before you record or share your screen, check that **Recording Protection** shows a green **On**. It's off in these screenshots so you can see the app.

![Script editor with formatting tools, the script library and playback controls](docs/v2.0.0/main-light.png)

## What's new in 2.0.0

- **[Hand gestures](#hand-gestures)** control the prompter through your webcam.
- **[Assistant](#assistant-experimental)** drafts and formats scripts with a local Ollama model. It's experimental.
- **[Pictures and GIFs](#script-formatting)** scroll with your script.
- **[Recording Protection](#recording-protection)** has a switch beside the playback controls and warns you if you start with it off.
- **New interface**, redesigned with [Stoa](https://github.com/JanithaIllankoon/Stoa), my open-source design guide for AI coding agents. [See before and after](https://janithaillankoon.dev/blog/stoa/).

## Install

1. Download `Ghost-In-The-Script_x.y.z_x64-setup.exe` from the [latest release](https://github.com/JanithaIllankoon/ghost-in-the-script/releases/latest).
2. Run it. You don't need admin rights.

Needs Windows 10 version 2004 or newer, or Windows 11. Windows SmartScreen may warn you because the installer isn't code-signed. Choose **More info**, then **Run anyway**.

## Using it

1. Write or paste your script, or import a `.txt`, `.md`, `.docx` or `.rtf` file.
2. Pick a scrolling mode and select **Show Prompter**.
3. Drag the dotted handle to move the prompter under your webcam. Resize it from any edge.
4. Check that **Recording Protection** is on, then press **Start Prompting** or **Ctrl+Alt+Space** from any app.

### Three ways to scroll

| Mode | What happens |
|---|---|
| Fixed Speed | Scrolls at a steady speed you can change while it runs. |
| Voice Activated | Scrolls while you talk and stops when you pause. |
| Follow My Voice | Keeps the line you're reading on the guide. It waits while you ad-lib and catches up if you skip ahead. |

Speech recognition runs on your PC with [Vosk](https://alphacephei.com/vosk/). The built-in model is English. For another language, download one from the [Vosk model list](https://alphacephei.com/vosk/models), unzip it and paste the folder path under **Settings > Voice > Speech Model Folder**.

### Floating prompter

Hover over the prompter for the toolbar: pause, change speed, switch modes or move one line at a time. **Click Through** lets you use the slides underneath. Under **Settings**, you can change the font, colours, spacing, background opacity and reading guide, or mirror the text for teleprompter glass.

<p align="center">
  <img src="docs/v2.0.0/overlay-light.png" width="49%" alt="Light prompter with playback controls and a blue reading guide" />
  <img src="docs/v2.0.0/overlay-dark.png" width="49%" alt="Dark prompter with a cue, elapsed time and progress bar" />
</p>

### Recording protection

**Recording Protection** hides both windows from supported capture tools. It turns green when Windows confirms protection for both. If it says **Error**, check your capture settings and make a test recording before presenting.

To take a screenshot, press **Ctrl+Alt+S** to toggle **Allow Screenshots**. This also makes both windows visible to recordings and screen sharing until you turn protection back on.

Both windows stay off the taskbar by default. Reopen the main window from the ghost icon near the clock or with **Ctrl+Alt+O**.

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

Change them under **Settings > Hotkeys**. Press **Ctrl+/** in either window to see every shortcut. If the prompter ends up off-screen, right-click the ghost near the clock to move it back.

### Script formatting

Use the toolbar or type the marks below. Press **Preview** to see the result.

```
**bold**   *italic*   __underline__   ==highlight==
[note to yourself]     shown in the cue colour, skipped by voice tracking
{red}coloured words{/} any colour name or #hex
blank line             new paragraph
\*  \_  \=  \[  \{     the character itself, not a mark
```

To add a picture or GIF, select **Picture**, paste it or drop it into the editor. Hover over it in the prompter and select the pencil to change its size, alignment or transparency.

Scripts save automatically. **Back Up All Scripts** downloads them all, with their pictures, as a ZIP.

### Assistant (experimental)

Draft a script, edit a passage or change prompter settings by asking.

1. Open **Assistant** in the sidebar and follow the setup panel to install [Ollama](https://ollama.com/download/windows).
2. Run `ollama pull gemma4:e4b` in PowerShell, or choose a model you already have.
3. Once the panel says **Ready**, try “Add a [PAUSE] cue after the first paragraph”.

It asks before replacing or deleting a whole script, and **Undo These Changes** reverses its latest edit.

![The Assistant creating a script and asking which text to make bold beside the dark editor](docs/v2.0.0/assistant.png)

## Hand gestures

Open **Settings > Remote**, turn on **Control The Prompter With Hand Gestures** and choose your camera. Select **Save**, then **Show Prompter**. Hold a gesture in view of the webcam for about half a second.

| Gesture | Action |
|---|---|
| Open palm | Play or pause |
| Thumb up or down | Speed up or slow down. Hold to keep adjusting. |
| Point up with one finger | Go back one line |
| Make a peace sign | Go forward one line |
| Pinch thumb and index finger on one hand, hold, then move | Move the prompter |
| Pinch with both hands, then move them apart or together | Enlarge or shrink the prompter |

The camera runs only while the prompter is visible. The [hand gesture guide](https://janithaillankoon.dev/ghost-in-the-script/guides/hand-gesture-teleprompter/) has tips and what to do if the camera is busy.

<p align="center">
  <img src="docs/v2.0.0/remote.png" width="400" alt="Remote settings with phone pairing, camera preview, camera selection and pinch controls" />
</p>

## Phone remote

Control the prompter from an Android phone with the **Ghost Remote** app.

1. Install `Ghost-Remote_x.y.z.apk` from the [latest release](https://github.com/JanithaIllankoon/ghost-in-the-script/releases/latest) on your phone.
2. On the PC, open **Settings > Remote** and turn on **Allow A Phone To Control The Prompter**. If Windows asks about network access, allow it on private networks.
3. In Ghost Remote, press **Scan QR Code** and scan the code on the PC.

Both devices need to be on the same Wi-Fi. The phone can play, pause, jump through the script, change the pace and scroll mode, and move or resize the prompter. Nothing connects without the pairing code. See the [Android remote guide](https://janithaillankoon.dev/ghost-in-the-script/guides/android-remote-control/).

## Limits

- It can't hide from a camera pointed at your screen or a hardware capture card.
- A full-screen recording can show the tray icon near the clock. You can keep it in the hidden icons menu (the ^ arrow).
- Windows only.

## Your data

Scripts and settings stay on your PC in `%APPDATA%\app.ghostprompter.desktop\`. Speech, hand gestures and the Assistant run on your PC too, and webcam video is never saved or sent. Ghost Remote uses your local network. Downloading Ollama and its models needs internet access.

## Build it yourself

You need Node.js 20 or newer, Rust with the MSVC toolchain, and the Visual Studio C++ build tools.

```bash
npm install
npm run app:dev     # run the app with live reload
npm run app:build   # build the installer into src-tauri/target/release/bundle/nsis
```

The first run downloads the speech files (about 55 MB) and the hand-gesture model (about 8 MB).

To work on the interface without the Rust side, run `npm run dev` and open `http://localhost:1420/dev/controls.html` or `/dev/prompter.html`.

| Folder | What's inside |
|---|---|
| `src/controls/` | Main window, scripts, editor, Assistant, playback controls and settings |
| `src/prompter/` | Floating prompter and hand gestures |
| `src/shared/` | Script formatting, voice matching (`align.ts`), settings |
| `src-tauri/src/` | Rust code for recording protection, hotkeys, speech, storage, Ghost Remote and Ollama |
| `scripts/` | Fetches speech and gesture files |
| `dev/` | Browser preview pages for development |

## Credits

Built with [Tauri 2](https://tauri.app) (MIT / Apache-2.0), [Vosk](https://github.com/alphacep/vosk-api) and its small English model (Apache-2.0), [MediaPipe](https://github.com/google-ai-edge/mediapipe), [DM Sans](https://fonts.google.com/specimen/DM+Sans) (SIL Open Font License 1.1) and [JSZip](https://stuk.github.io/jszip/) (MIT).

**AI-assisted project.** Much of the code was written with Claude, by Anthropic. I directed the design, reviewed the code, fixed issues by hand and tested every release.

**Not GhostPrompter.** That's a separate, paid teleprompter from another developer. Ghost In The Script is free, and its only official sources are this repository and [janithaillankoon.dev](https://janithaillankoon.dev/ghost-in-the-script/).

## Responsible use

> [!CAUTION]
> Follow your school, workplace and exam rules when you use this app. I don't endorse academic dishonesty and, to the extent permitted by law, I'm not responsible for misuse. The mascot animations are jokes, not encouragement.

## License

[MIT](LICENSE) © 2026 Janitha Illankoon. The bundled third-party parts keep their own licenses, listed above.

If it saves you a retake, a star on GitHub helps other presenters find it.
