import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { PhysicalPosition, Window, primaryMonitor } from "@tauri-apps/api/window";

import logoUrl from "../assets/logo-256.png";
import JSZip from "jszip";
import { importFile } from "../shared/importers";
import { renderSections, shortcutSections } from "../shared/shortcuts";
import { creditHtml, initSplash, splashHtml } from "./splash";
import { initTheme } from "./theme";
import { initAssistant } from "./assistant";
import { countWords, imageToken, renderScript } from "../shared/markup";
import { PICTURE_ACCEPT, fillPicture, isPicture, savePicture } from "../shared/images";
import { WELCOME_SCRIPT, WELCOME_TITLE } from "../shared/sample";
import {
  ACTION_LABELS,
  PROMPTER_PALETTES,
  DATA_VERSION,
  DEFAULT_HOTKEYS,
  DEFAULT_SETTINGS,
  IMAGE_DEFAULTS,
  MODE_LABELS,
  normalizeData,
  uid,
  type Action,
  type AppData,
  type HotkeyProblem,
  type PrompterCommand,
  type PrompterStatus,
  type RemoteInfo,
  type ScrollMode,
  type Script,
  type ScriptImage,
  type ScriptPayload,
  type Settings,
} from "../shared/types";

// ---------- Data ----------
function freshData(): AppData {
  const now = Date.now();
  const s: Script = { id: uid(), title: WELCOME_TITLE, body: WELCOME_SCRIPT, createdAt: now, updatedAt: now };
  return { version: DATA_VERSION, settings: { ...DEFAULT_SETTINGS, hotkeys: { ...DEFAULT_HOTKEYS } }, scripts: [s], activeScriptId: s.id };
}

let data: AppData = freshData();
let ready = false;
const S = () => data.settings;
const active = () => data.scripts.find((s) => s.id === data.activeScriptId) ?? null;

let saveTimer: number | undefined;
function save() {
  if (!ready) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 300);
}
async function saveNow() {
  clearTimeout(saveTimer);
  try {
    // While Settings has unsaved changes, the file keeps the last saved settings.
    const toWrite = settingsBase ? { ...data, settings: settingsBase } : data;
    await invoke("save_data", { json: JSON.stringify(toWrite) });
    showBanner(null);
    setSaveStatus("saved");
  } catch (e) {
    showBanner(`Couldn't save your latest changes: ${e}`);
  }
}

/**
 * Settings as last saved, while the Settings drawer is open (null when it's closed).
 * Changes in the drawer preview right away but only reach the file when Save is pressed.
 */
let settingsBase: Settings | null = null;
const stableJson = (s: Settings) => JSON.stringify(s, [...new Set([...Object.keys(s), ...Object.keys(s.hotkeys)])].sort());
const settingsDirty = () => !!settingsBase && stableJson(settingsBase) !== stableJson(S());

let settingsQueued = false;
function pushSettings() {
  if (settingsQueued) return;
  settingsQueued = true;
  // A timer, not requestAnimationFrame: frames stop while this window is minimised.
  setTimeout(() => {
    settingsQueued = false;
    emitTo("prompter", "gp:settings", S()).catch(() => {});
  }, 16);
}

let scriptTimer: number | undefined;
function pushScript(immediate = false) {
  clearTimeout(scriptTimer);
  const send = () => {
    const s = active();
    const payload: ScriptPayload = { id: s?.id ?? null, body: s?.body ?? "", images: s?.images ?? {} };
    emitTo("prompter", "gp:script", payload).catch(() => {});
  };
  if (immediate) send();
  else scriptTimer = window.setTimeout(send, 250);
}

function cmd(c: PrompterCommand) {
  emitTo("prompter", "gp:cmd", c).catch(() => {});
}

function set<K extends keyof Settings>(key: K, value: Settings[K]) {
  // Switching the prompter between light and dark also swaps its text, background, cue, highlight and guide colours.
  const extra = key === "prompterTheme" ? PROMPTER_PALETTES[value as Settings["prompterTheme"]] : {};
  data.settings = { ...S(), [key]: value, ...extra };
  save();
  pushSettings();
  if (key === "hidePrompterFromCapture" || key === "hideControlsFromCapture") applyCapture();
  if (key === "hideFromTaskbar") applyTaskbar();
  if (key === "allowScreenshots") applyCapture();
  // Turning Phone Remote on shows the pairing code on the prompter, ready to scan.
  if (key === "remoteEnabled") applyRemote().then(() => { if (S().remoteEnabled && remote.running) invoke("remote_show_pairing").catch(() => {}); });
  refreshFields();
}

// ---------- Small helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.5" height="15"/><rect x="13.5" y="4.5" width="4.5" height="15"/></svg>';

// Line icons for the layout. They inherit the text colour.
const icon = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  download: icon('<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'),
  trash: icon('<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>'),
  marker: icon('<path d="m5 13 10-10 6 6-10 10H7l-2-2zM9 9l6 6M3 21h18"/>'),
  cue: icon('<path d="M8 4H4v16h4M16 4h4v16h-4M9 12h6"/>'),
  picture: icon('<rect x="3" y="4" width="18" height="16"/><circle cx="9" cy="10" r="2"/><path d="m3 18 6-5 4 3 3-2 5 4"/>'),
  scripts: icon('<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4M9.5 12h5M9.5 15.5h5"/>'),
  settings: icon('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>'),
  hotkeys: icon('<rect x="3" y="6" width="18" height="12"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17 10h.01M8 14h8"/>'),
  appearance: icon('<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.1-1.6-1.1-2.7 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.7 17 3 12 3z"/><path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01"/>'),
  about: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6h.01"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  upload: icon('<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 15v4.5h15V15"/>'),
  archive: icon('<path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4"/>'),
  spark: icon('<path d="M11 3.5 13 9l5.5 2L13 13l-2 5.5L9 13l-5.5-2L9 9z"/><path d="M18.5 3v4M16.5 5h4"/>'),
  undo: icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  search: icon('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'),
  moon: icon('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'),
  sun: icon('<circle cx="12" cy="12" r="4.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>'),
  manual: icon('<path d="M5 7h14M5 12h14M5 17h9"/>'),
  voice: icon('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>'),
  follow: icon('<path d="M4 12h.01M7.5 9v6M11 5.5v13M14.5 8v8M18 10.5v3M21 12h.01"/>'),
  check: icon('<path d="m6 12.5 4 4 8-9"/>'),
  chevronDown: icon('<path d="m6 9.5 6 6 6-6"/>'),
  close: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
  eyeOff: icon('<path d="M3 3l18 18"/><path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4 9.5 6a14 14 0 0 1-2.9 3.6M6.4 7.6A14 14 0 0 0 2.5 12c1 2 4.5 6 9.5 6 1.4 0 2.6-.3 3.7-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  eye: icon('<path d="M2.5 12c1-2 4.5-6 9.5-6s8.5 4 9.5 6c-1 2-4.5 6-9.5 6s-8.5-4-9.5-6z"/><circle cx="12" cy="12" r="3"/>'),
  pencil: icon('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  pin: icon('<path d="M9 4h6l-1 5 3 3v1.5H7V12l3-3z"/><path d="M12 13.5V20"/>'),
  toStart: icon('<path d="M6 5v14M18 6l-8 6 8 6z"/>'),
  lineUp: icon('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  lineDown: icon('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  copy: icon('<rect x="8.5" y="8.5" width="11.5" height="11.5"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
  tray: icon('<rect x="3.5" y="4.5" width="17" height="15"/><path d="M3.5 14h5l1 2h5l1-2h5"/>'),
};

const MODE_SHORT: Record<ScrollMode, string> = {
  manual: "Scrolls at a steady pace.",
  voice: "Scrolls while you talk. Stops when you pause.",
  follow: "Keeps the line you're reading on the guide.",
};

// ---------- Layout ----------
document.getElementById("app")!.innerHTML = `
  ${splashHtml()}

  <div class="shell">
    <aside class="scripts" aria-label="Scripts">
      <div class="brand">
        <img src="${logoUrl}" alt="Ghost In The Script logo" />
        <div class="name">Ghost In<br />The Script</div>
        <span class="version">v2.0.0</span>
      </div>
      <nav class="nav" aria-label="Library">
        <button aria-current="page" id="nav-scripts">${ICONS.scripts}<span>Scripts</span></button>
        <button id="nav-assistant" title="Ask for changes in plain words (experimental)">${ICONS.spark}<span>Assistant</span><span class="ribbon" aria-label="Experimental">Experimental</span></button>
      </nav>
      <nav class="nav tools" aria-label="Preferences">
        <button id="btn-settings">${ICONS.settings}Settings</button>
        <button id="nav-hotkeys">${ICONS.hotkeys}Hotkeys</button>
        <button id="nav-appearance">${ICONS.appearance}Appearance</button>
        <button id="nav-about">${ICONS.about}About</button>
      </nav>
      <div class="scripts-actions">
        <button id="btn-new" title="New Script">${ICONS.plus}New</button>
        <button id="btn-import" title="Import File">${ICONS.upload}Import</button>
        <button id="btn-backup" title="Back Up All Scripts (a .zip of .txt files)" aria-label="Back Up All Scripts">${ICONS.archive}</button>
      </div>
      <div class="search-wrap">
        ${ICONS.search}
        <input class="search" id="search" type="search" placeholder="Search Scripts" aria-label="Search scripts" />
      </div>
      <ul class="script-list" id="list"></ul>
      <div class="list-empty" id="list-empty" hidden>
        <p id="list-empty-text"></p>
        <button class="btn small" id="btn-clear-search">Clear Search</button>
      </div>
      <input type="file" id="file" accept=".txt,.md,.markdown,.docx,.rtf" multiple hidden />
      <div class="side-foot">
        <button class="theme-toggle" id="theme-toggle" role="switch" aria-checked="false" aria-label="Dark mode">
          <span id="theme-label">Light Mode</span><span class="theme-track" aria-hidden="true"><span class="theme-knob"><span class="sun">${ICONS.sun}</span><span class="moon">${ICONS.moon}</span></span></span>
        </button>
        ${creditHtml()}
      </div>
    </aside>

    <main class="write" aria-label="Script editor">
      <div class="banner" id="save-error" role="alert" hidden>
        <span id="save-error-text"></span>
        <button class="btn small" id="btn-retry-save">Try Again</button>
      </div>
      <header class="write-head">
        <span class="editor-label">${ICONS.pencil}Script Editor</span>
        <span class="saved" id="saved" role="status"></span>
        <div class="write-actions">
          <button id="btn-dup" title="Duplicate Script" aria-label="Duplicate Script">${ICONS.copy}</button>
          <button id="btn-export" title="Save As .txt" aria-label="Save As">${ICONS.download}</button>
          <button id="btn-del" title="Delete Script" aria-label="Delete Script">${ICONS.trash}</button>
        </div>
      </header>
      <div class="write-title">
        <textarea rows="1" class="title-input" id="title" placeholder="Untitled Script" aria-label="Script Name"></textarea>
        <span class="write-meta"><b id="wc">0</b> Words · <b id="dur">0:00</b> At 150 wpm</span>
      </div>
      <div class="format-bar" role="toolbar" aria-label="Formatting">
        <button data-wrap="**" title="Bold (Ctrl+B)" aria-label="Bold"><span class="fmt-icon"><b>B</b></span><span class="fmt-label">Bold</span></button>
        <button data-wrap="*" title="Italic (Ctrl+I)" aria-label="Italic"><span class="fmt-icon"><i>I</i></span><span class="fmt-label">Italic</span></button>
        <button data-wrap="__" title="Underline (Ctrl+U)" aria-label="Underline"><span class="fmt-icon"><u>U</u></span><span class="fmt-label">Underline</span></button>
        <button data-wrap="==" title="Highlight (Ctrl+H)" aria-label="Highlight"><span class="fmt-icon">${ICONS.marker}</span><span class="fmt-label">Highlight</span></button>
        <button id="btn-cue" title="Add Cue" aria-label="Add Cue"><span class="fmt-icon">${ICONS.cue}</span><span class="fmt-label">Cue</span></button>
        <label class="color-pick" title="Text Colour"><input type="color" id="fmt-color" value="#204fda" aria-label="Text Colour" /><span class="fmt-label">Colour</span></label>
        <button id="btn-pic" title="Add A Picture Or GIF (or paste one)" aria-label="Add Picture"><span class="fmt-icon">${ICONS.picture}</span><span class="fmt-label">Picture</span></button>
        <input type="file" id="pic-file" accept="${PICTURE_ACCEPT}" multiple hidden />
        <button class="info" id="btn-help" aria-label="Formatting Help" title="Formatting Help" aria-expanded="false" aria-controls="help-pop">${ICONS.about}</button>
        <div class="help-pop" id="help-pop" role="dialog" aria-label="Formatting Help" hidden>
          <h3>Formatting Help</h3>
          <dl>
            <dt>**bold**</dt><dd><b>bold</b></dd>
            <dt>*italic*</dt><dd><i>italic</i></dd>
            <dt>__underline__</dt><dd><u>underline</u></dd>
            <dt>==highlight==</dt><dd>highlighted words</dd>
            <dt>[note]</dt><dd><span class="cue-sample">a cue for you</span>, not read by voice tracking</dd>
            <dt>{red}words{/}</dt><dd>any colour name or #hex</dd>
            <dt>{image:…}</dt><dd>a picture or GIF, added with the Picture button. Size and place it from the prompter</dd>
            <dt>blank line</dt><dd>new paragraph</dd>
            <dt>\\*  \\_  \\=</dt><dd>the character itself, not a mark</dd>
          </dl>
        </div>
      </div>
      <div class="editor-wrap">
        <textarea class="script" id="body" spellcheck="true" aria-label="Script text"
          placeholder="Paste or type your script here.&#10;&#10;Or drop a .txt, .md or .docx file onto this window."></textarea>
        <div class="script-preview" id="preview" tabindex="0" aria-label="Formatted preview of the script" hidden></div>
        <div class="drop-hint" id="drop" hidden>Drop To Import</div>
      </div>
      <div class="write-foot">
        <button class="link" id="btn-shortcuts">${ICONS.hotkeys}Shortcuts <kbd>Ctrl+/</kbd></button>
        <button class="preview-toggle" id="btn-preview" aria-pressed="false" aria-label="Preview: see the script formatted, the way the prompter shows it" title="Preview: see the script formatted, the way the prompter shows it">${ICONS.eye}Preview</button>
      </div>
    </main>

    <aside class="present" aria-label="Present">
      <div class="present-body">
        <header class="present-head" hidden><h2>Present</h2><span class="pill" id="play-state">Ready</span></header>
        <button class="start" id="start"><span class="start-main" id="start-main">${PLAY}<span>Start Prompting</span></span></button>
        <p id="start-hint"></p>
        <div class="progress">
          <button class="bar" id="bar" aria-label="Jump to a point in the script" title="Click to jump to that point in the script"><span class="fill gs-fill" id="fill"></span><span class="p-head" aria-hidden="true"></span></button>
          <div class="meta"><span id="elapsed">0:00</span><span id="wpm"></span><span id="remaining">-0:00</span></div>
        </div>
        <div class="nav-row">
          <button class="btn small nav-btn" id="t-rewind">${ICONS.toStart}<span>To Start</span></button>
          <button class="btn small nav-btn" id="t-back">${ICONS.lineUp}<span>Line Up</span></button>
          <button class="btn small nav-btn" id="t-fwd">${ICONS.lineDown}<span>Line Down</span></button>
        </div>

        <section class="protection">
          <div class="rec-head">
            <label for="rec-switch">Recording Protection</label>
            <span class="pill" id="rec-state"></span>
            <span class="switch rec-switch"><input type="checkbox" role="switch" id="rec-switch" aria-label="Hide the prompter and this window from recordings" /><span></span></span>
          </div>
        </section>
        <div class="notices" id="notices" aria-live="polite"></div>
        <section>
          <div class="mode-head">
            <h2 class="group-title" id="modes-title">Scrolling Mode</h2>
            <button class="info" id="mode-info" aria-label="About Scrolling Modes" title="About Scrolling Modes">${ICONS.about}</button>
          </div>
          <fieldset class="modes collapsed" id="modes" aria-labelledby="modes-title">
            ${(["manual", "voice", "follow"] as ScrollMode[]).map((m) => `
              <label class="mode">
                <input type="radio" name="mode" value="${m}" />
                <span class="tick" aria-hidden="true">${ICONS.check}</span>
                <span class="mode-chev" aria-hidden="true">${ICONS.chevronDown}</span>
                <span class="mode-icon" aria-hidden="true">${ICONS[m]}</span>
                <b>${MODE_LABELS[m]}</b>
              </label>`).join("")}
          </fieldset>
        </section>

        <div class="voice-box" id="voice-box" hidden>
          <div class="meter" aria-hidden="true" title="Your microphone level. The vertical mark is how loud you need to be for it to count as talking."><div class="fill" id="p-meter"></div><div class="mark" id="p-mark"></div></div>
          <div class="heard" id="heard" role="status"></div>
          <button class="link" id="btn-sensitivity">Adjust Sensitivity</button>
        </div>

        <div class="quick" id="quick"></div>

        <div class="panel-actions">
          <button id="btn-prompter">${ICONS.pin}<span id="btn-prompter-label">Show Prompter</span></button>
          <button class="btn" id="btn-tray" title="Minimise To Tray">${ICONS.tray}<span>Minimise</span></button>
        </div>
      </div>
    </aside>
  </div>

  <section class="assistant" id="assistant" aria-labelledby="as-title" hidden>
    <header class="as-head">
      <h2 id="as-title">${ICONS.spark}Assistant<span class="as-tag">Experimental</span></h2>
      <span class="pill" id="as-state">Checking</span>
      <button class="icon-btn close-x" id="as-close" aria-label="Close" title="Close">${ICONS.close}</button>
    </header>
    <label class="as-model"><span>Model</span><select id="as-model"></select></label>
    <div class="as-log" id="as-log" aria-live="polite"></div>
    <div class="as-compose">
      <input id="as-input" type="text" placeholder="Ask a question or request an edit" aria-label="Your request" autocomplete="off">
      <button class="btn go" id="as-send" type="button">Send</button>
    </div>
  </section>

  <dialog id="info-dialog" aria-labelledby="info-title">
    <header><h2 id="info-title"></h2><button class="icon-btn" id="info-close" aria-label="Close">${ICONS.close}</button></header>
    <p id="info-body"></p>
  </dialog>
  <div class="backdrop" id="drawer-backdrop" hidden>
    <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" id="drawer">
      <div class="drawer-head">
        <h2 id="drawer-title">Settings</h2>
        <button class="icon-btn close-x" id="btn-close-settings" aria-label="Close" title="Close">${ICONS.close}</button>
      </div>
      <div class="tabs" role="tablist" id="tabs"></div>
      <div id="panels" style="display:contents"></div>
      <div class="drawer-foot">
        <div class="drawer-foot-actions">
          <button class="btn small danger-fill" id="btn-reset">Reset Settings</button>
          <button class="btn small go" id="btn-save-settings"><span class="save-label">Save</span></button>
        </div>
      </div>
    </div>
  </div>

  <div class="backdrop" id="dialog-backdrop" hidden>
    <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-body">
      <h2 id="dialog-title"></h2>
      <p id="dialog-body"></p>
      <div class="actions">
        <button class="btn" id="dialog-cancel">Cancel</button>
        <button class="btn" id="dialog-alt" hidden></button>
        <button class="btn primary" id="dialog-ok"></button>
      </div>
    </div>
  </div>

  <div class="backdrop" id="sheet-backdrop" hidden>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" id="sheet">
      <div class="sheet-head">
        <h2 id="sheet-title">Shortcuts And Gestures</h2>
        <button class="btn small" id="btn-change-hotkeys">Change Hotkeys</button>
        <button class="icon-btn close-x" id="btn-close-sheet" aria-label="Close" title="Close">${ICONS.close}</button>
      </div>
      <div class="sheet-body" id="sheet-body"></div>
    </div>
  </div>

  <div class="toast" id="toast" role="status" hidden></div>`;

initTheme();

const infoDialog = $<HTMLDialogElement>("info-dialog");
function explain(title: string, body: string) {
  $("info-title").textContent = title;
  $("info-body").textContent = body;
  infoDialog.showModal();
}
$("info-close").onclick = () => infoDialog.close();
$("mode-info").onclick = () => explain("Scrolling Modes",
  (Object.keys(MODE_SHORT) as ScrollMode[]).map((m) => `${MODE_LABELS[m]}\n${MODE_SHORT[m]}`).join("\n\n"));

// ---------- Toast, dialog, save errors ----------
let toastTimer: number | undefined;
function toast(msg: string, error = false) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.toggle("error", error);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), error ? 6000 : 2600);
}

function setSaveStatus(state: "saving" | "saved" | "error") {
  const el = $("saved");
  el.className = `saved pill is-${state}`;
  el.textContent = state === "saving" ? "Saving" : state === "saved" ? "Saved" : "Not Saved";
}

function showBanner(msg: string | null) {
  $("save-error").hidden = !msg;
  if (msg) {
    $("save-error-text").textContent = msg;
    setSaveStatus("error");
  }
}
$("btn-retry-save").onclick = () => saveNow();

type DialogChoice = "ok" | "alt" | "cancel";
let dialogResolve: ((choice: DialogChoice) => void) | null = null;
let dialogReturnFocus: HTMLElement | null = null;
/**
 * Shows the dialog with Cancel, an optional middle button (`altLabel`) and the main button.
 * `okClass` styles the main button, e.g. "btn primary" or "btn danger-fill".
 */
function choiceDialog(title: string, body: string, okLabel: string, okClass: string, altLabel?: string, altClass = "btn"): Promise<DialogChoice> {
  $("dialog-title").textContent = title;
  $("dialog-body").textContent = body;
  const ok = $("dialog-ok");
  ok.textContent = okLabel;
  ok.className = okClass;
  const alt = $("dialog-alt");
  alt.hidden = !altLabel;
  alt.textContent = altLabel ?? "";
  alt.className = altClass;
  // Red title and edge whenever one of the choices is the risky one.
  $("dialog-title").closest(".dialog")!.classList.toggle("risky", `${okClass} ${altClass}`.includes("danger-fill"));
  dialogReturnFocus = document.activeElement as HTMLElement;
  $("dialog-backdrop").hidden = false;
  $("dialog-cancel").focus();
  return new Promise((resolve) => (dialogResolve = resolve));
}
function confirmDialog(title: string, body: string, okLabel: string, danger = true): Promise<boolean> {
  return choiceDialog(title, body, okLabel, danger ? "btn danger-fill" : "btn primary").then((c) => c === "ok");
}
function closeDialog(choice: DialogChoice) {
  $("dialog-backdrop").hidden = true;
  dialogResolve?.(choice);
  dialogResolve = null;
  dialogReturnFocus?.focus();
}
$("dialog-ok").onclick = () => closeDialog("ok");
$("dialog-alt").onclick = () => closeDialog("alt");
$("dialog-cancel").onclick = () => closeDialog("cancel");
$("dialog-backdrop").addEventListener("mousedown", (e) => {
  if (e.target === e.currentTarget) closeDialog("cancel");
});

// ---------- Fields ----------
/** Fixed text, or a function for hints that mention settings which can change (like hotkeys). */
type Hint = string | (() => string);

type Field =
  | { type: "range"; key: keyof Settings; label: string; min: number; max: number; step: number; unit?: string; fmt?: (v: number) => string; hint?: Hint }
  | { type: "color"; key: keyof Settings; label: string }
  | { type: "toggle"; key: keyof Settings; label: string; hint?: Hint }
  | { type: "select"; key: keyof Settings; label: string; options: [string, string][] | (() => [string, string][]); hint?: Hint }
  | { type: "seg"; key: keyof Settings; label: string; options: [string, string][] }
  | { type: "text"; key: keyof Settings; label: string; placeholder?: string; hint?: Hint }
  | { type: "group"; title: string; fields: Field[] }
  | { type: "custom"; render: () => HTMLElement };

const refreshers: (() => void)[] = [];
let fieldSeq = 0;

function renderField(f: Field): HTMLElement {
  if (f.type === "custom") return f.render();
  if (f.type === "group") {
    const section = el("section", "group");
    const body = el("div", "group-body");
    for (const child of f.fields) body.appendChild(renderField(child));
    section.append(el("h3", "group-title", f.title), body);
    return section;
  }
  const id = `f${++fieldSeq}`;
  const wrap = el("div", "field");
  const lbl = el("div", "lbl");
  const label = el("label", undefined, f.label);
  label.htmlFor = id;
  lbl.appendChild(label);
  const key = f.key;
  const get = () => S()[key] as unknown;

  if (f.type === "range") {
    const val = el("span", "val");
    lbl.appendChild(val);
    const input = el("input");
    input.id = id;
    input.type = "range";
    input.min = String(f.min);
    input.max = String(f.max);
    input.step = String(f.step);
    input.oninput = () => set(key, Number(input.value) as never);
    wrap.append(lbl, input);
    refreshers.push(() => {
      const v = Number(get());
      if (document.activeElement !== input) input.value = String(v);
      wrap.style.setProperty("--fraction", String((v - f.min) / (f.max - f.min)));
      const text = f.fmt ? f.fmt(v) : `${v}${f.unit ? " " + f.unit : ""}`;
      val.textContent = text;
      input.setAttribute("aria-valuetext", text);
    });
  } else if (f.type === "color") {
    wrap.classList.add("inline");
    const input = el("input", "swatch");
    input.id = id;
    input.type = "color";
    input.oninput = () => set(key, input.value as never);
    wrap.append(lbl, input);
    refreshers.push(() => (input.value = String(get())));
  } else if (f.type === "toggle") {
    wrap.classList.add("inline");
    const sw = el("span", "switch");
    const input = el("input");
    input.id = id;
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.onchange = () => set(key, input.checked as never);
    sw.append(input, el("span"));
    wrap.append(lbl, sw);
    refreshers.push(() => (input.checked = Boolean(get())));
  } else if (f.type === "select") {
    const sel = el("select");
    sel.id = id;
    sel.onchange = () => {
      const isNum = typeof DEFAULT_SETTINGS[key] === "number";
      set(key, (isNum ? Number(sel.value) : sel.value) as never);
    };
    wrap.append(lbl, sel);
    refreshers.push(() => {
      const opts = typeof f.options === "function" ? f.options() : f.options;
      const sig = opts.map((o) => o[0]).join("|");
      if (sel.dataset.sig !== sig) {
        sel.innerHTML = "";
        for (const [v, l] of opts) sel.add(new Option(l, v));
        sel.dataset.sig = sig;
      }
      sel.value = String(get());
    });
  } else if (f.type === "seg") {
    const seg = el("div", "seg");
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", f.label);
    for (const [v, l] of f.options) {
      const b = el("button", undefined, l);
      b.type = "button";
      b.dataset.v = v;
      b.onclick = () => set(key, v as never);
      seg.appendChild(b);
    }
    label.removeAttribute("for");
    wrap.append(lbl, seg);
    refreshers.push(() => seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(get())))));
  } else if (f.type === "text") {
    const input = el("input", "text");
    input.id = id;
    input.placeholder = f.placeholder ?? "";
    input.onchange = () => set(key, input.value.trim() as never);
    wrap.append(lbl, input);
    refreshers.push(() => {
      if (document.activeElement !== input) input.value = String(get());
    });
  }
  if ("hint" in f && f.hint) {
    const hint = f.hint;
    const info = button("", () => explain(f.label, typeof hint === "function" ? hint() : hint), "info");
    info.innerHTML = ICONS.about;
    info.setAttribute("aria-label", `About ${f.label}`);
    info.title = `About ${f.label}`;
    label.after(info);
  }
  return wrap;
}

function note(html: string) {
  const d = el("div", "note");
  d.innerHTML = html;
  return d;
}
function button(label: string, onClick: () => void, cls = "btn small") {
  const b = el("button", cls, label);
  b.onclick = onClick;
  return b;
}
/** A button on its own row inside a settings group. */
function actionRow(label: string, onClick: () => void) {
  const row = el("div", "field action");
  row.appendChild(button(label, onClick));
  return row;
}

// ---------- Settings content ----------
const FONTS = [
  "DM Sans",
  "Segoe UI", "Arial", "Verdana", "Tahoma", "Calibri", "Bahnschrift", "Candara", "Corbel",
  "Trebuchet MS", "Georgia", "Cambria", "Times New Roman", "Sitka Text", "Consolas", "Comic Sans MS",
];
let micDevices: string[] = [];
/** Cameras the prompter found, and how hand gestures are doing there. */
let gestureCameras: { id: string; label: string }[] = [];
let gestureState: { state: string; detail: string } = { state: "off", detail: "" };
let hotkeyProblems: HotkeyProblem[] = [];

const threshold = () => 0.75 - (S().voiceSensitivity / 100) * 0.55;

const fontSizeField: Field = { type: "range", key: "fontSize", label: "Text Size", min: 16, max: 160, step: 1, unit: "px" };
const speedField: Field = { type: "range", key: "speed", label: "Speed", min: 1, max: 100, step: 1 };

const TABS: { id: string; label: string; fields: Field[] }[] = [
  {
    id: "text", label: "Text",
    fields: [
      { type: "group", title: "Font", fields: [
        { type: "select", key: "fontFamily", label: "Font", options: () => {
          const list = FONTS.includes(S().fontFamily) ? FONTS : [S().fontFamily, ...FONTS];
          return list.map((f) => [f, f] as [string, string]);
        } },
        { type: "select", key: "fontWeight", label: "Weight", options: [["300", "Light"], ["400", "Regular"], ["600", "Semibold"], ["700", "Bold"], ["900", "Black"]] },
        fontSizeField,
        { type: "toggle", key: "uppercase", label: "All Capitals" },
      ] },
      { type: "group", title: "Layout", fields: [
        { type: "seg", key: "textAlign", label: "Alignment", options: [["left", "Left"], ["center", "Centre"], ["right", "Right"], ["justify", "Justify"]] },
        { type: "range", key: "marginX", label: "Side Margins", min: 0, max: 30, step: 1, unit: "%" },
      ] },
      { type: "group", title: "Spacing", fields: [
        { type: "range", key: "lineHeight", label: "Line Spacing", min: 1, max: 3, step: 0.05, fmt: (v) => `${v.toFixed(2)}×` },
        { type: "range", key: "paragraphSpacing", label: "Space Between Paragraphs", min: 0, max: 3, step: 0.1, fmt: (v) => `${v.toFixed(1)} lines` },
        { type: "range", key: "letterSpacing", label: "Letter Spacing", min: -2, max: 12, step: 0.5, unit: "px" },
        { type: "range", key: "wordSpacing", label: "Word Spacing", min: 0, max: 40, step: 1, unit: "px" },
      ] },
      { type: "group", title: "Outline", fields: [
        { type: "toggle", key: "textOutline", label: "Outline Around Letters", hint: "Keeps text readable when the background is see-through." },
        { type: "color", key: "outlineColor", label: "Outline Colour" },
      ] },
    ],
  },
  {
    id: "look", label: "Colours",
    fields: [
      { type: "group", title: "Quick Colour Sets", fields: [{ type: "custom", render: renderPresets }] },
      { type: "group", title: "Colours", fields: [
        { type: "color", key: "textColor", label: "Text" },
        { type: "color", key: "bgColor", label: "Background" },
        { type: "color", key: "cueColor", label: "Cues [Notes]" },
        { type: "color", key: "highlightColor", label: "Highlight" },
      ] },
      { type: "group", title: "Transparency", fields: [
        { type: "range", key: "bgOpacity", label: "Background Opacity", min: 0, max: 100, step: 1, unit: "%", hint: "Lower it to see your slides or webcam through the prompter." },
        { type: "range", key: "readOpacity", label: "Text You've Already Read", min: 5, max: 100, step: 1, unit: "%", hint: "Dims lines above the reading guide so your eye finds its place." },
        { type: "toggle", key: "fadeEdges", label: "Fade Text At The Top And Bottom" },
      ] },
      { type: "group", title: "Reading Guide", fields: [
        { type: "toggle", key: "guideEnabled", label: "Show Reading Guide" },
        { type: "seg", key: "guideStyle", label: "Style", options: [["arrows", "Arrows"], ["line", "Line"], ["band", "Band"]] },
        { type: "range", key: "guidePosition", label: "Height On Screen", min: 5, max: 90, step: 1, unit: "% from top", hint: "Near the top keeps your eyes close to the webcam." },
        { type: "color", key: "guideColor", label: "Guide Colour" },
      ] },
    ],
  },
  {
    id: "voice", label: "Voice",
    fields: [
      { type: "custom", render: () => note("Speech recognition runs on this PC. Nothing you say leaves it.") },
      { type: "group", title: "Microphone", fields: [
        { type: "select", key: "micDevice", label: "Microphone", options: () => [["", "Windows Default"], ...micDevices.map((d) => [d, d] as [string, string])] },
        { type: "custom", render: renderMicTools },
        { type: "range", key: "voiceSensitivity", label: "Sensitivity", min: 0, max: 100, step: 1, unit: "%", hint: "Raise it if quiet speech doesn't scroll. Lower it if background noise does. The vertical mark on the level meter is the trigger point." },
      ] },
      { type: "group", title: "Voice Activated", fields: [
        { type: "range", key: "silenceHold", label: "Keep Scrolling After You Stop", min: 100, max: 3000, step: 50, fmt: (v) => `${(v / 1000).toFixed(2)} s` },
      ] },
      { type: "group", title: "Follow My Voice", fields: [
        { type: "range", key: "followSmoothing", label: "Follow Mode Smoothness", min: 1, max: 10, step: 1, hint: "Higher glides more, lower reacts faster." },
        { type: "toggle", key: "restrictVocabulary", label: "Only Listen For Words In The Script", hint: "Much more accurate. Turn it off if you ad-lib a lot." },
        { type: "text", key: "modelPath", label: "Speech Model Folder (Optional)", placeholder: "Built-in English model", hint: "For another language or better accuracy, download a Vosk model from alphacephei.com/vosk/models, unzip it, and paste the folder path here." },
      ] },
    ],
  },
  {
    id: "window", label: "Window",
    fields: [
      { type: "group", title: "Recording", fields: [
        { type: "toggle", key: "hidePrompterFromCapture", label: "Hide The Prompter From Recordings", hint: "Panopto, OBS, Teams, Zoom, Snipping Tool and screen sharing see through it." },
        { type: "toggle", key: "hideControlsFromCapture", label: "Hide This Window From Recordings" },
        { type: "toggle", key: "allowScreenshots", label: "Allow Screenshots", hint: () => {
          const k = keysFor("screenshot");
          return `Shows the prompter and this window to Print Screen and Snipping Tool. Windows can't allow screenshots without also allowing recordings, so turn it off before you record.${k ? ` ${k} flips it from any app.` : ""}`;
        } },
        { type: "toggle", key: "hideFromTaskbar", label: "Hide From The Taskbar", hint: () => {
          const k = keysFor("toggle-controls");
          return `Your recording won't show a ghost button in the taskbar. Open the app from the ghost in the tray, near the clock${k ? `, or with ${k}` : ""}. Minimising sends this window to the tray.`;
        } },
      ] },
      { type: "group", title: "Prompter Window", fields: [
        { type: "toggle", key: "alwaysOnTop", label: "Keep The Prompter On Top" },
        { type: "toggle", key: "clickThrough", label: "Clicks Pass Through The Prompter", hint: () => {
          const k = keysFor("toggle-click-through");
          return `Lets you click the app underneath. Turn it off with this switch${k ? `, ${k}` : ""} or the tray menu.`;
        } },
        { type: "toggle", key: "mirrorH", label: "Mirror Left To Right", hint: "For teleprompter glass." },
        { type: "toggle", key: "mirrorV", label: "Flip Upside Down" },
        { type: "custom", render: () => actionRow("Move Under Webcam", centerPrompter) },
      ] },
      { type: "group", title: "While Prompting", fields: [
        { type: "range", key: "countdown", label: "Countdown Before Scrolling", min: 0, max: 10, step: 1, fmt: (v) => (v ? `${v} s` : "Off") },
        { type: "toggle", key: "showProgress", label: "Progress Line On The Prompter" },
        { type: "toggle", key: "showTimer", label: "Time Elapsed And Left On The Prompter" },
      ] },
    ],
  },
  {
    id: "remote", label: "Remote",
    fields: [
      { type: "custom", render: () => note("Control the prompter from your Android phone with the <b>Ghost Remote</b> app: play, pause, speed, scroll mode, click-through, and moving or resizing the prompter. The phone and this PC need to be on the same Wi-Fi.") },
      { type: "group", title: "Phone Remote", fields: [
        { type: "toggle", key: "remoteEnabled", label: "Allow A Phone To Control The Prompter", hint: "The first time, Windows may ask whether Ghost In The Script can use the network. Allow it on private networks, or the phone can't connect." },
        { type: "custom", render: renderRemote },
      ] },
      { type: "group", title: "Hand Gestures", fields: [
        { type: "toggle", key: "gesturesEnabled", label: "Control The Prompter With Hand Gestures", hint: "Hold a gesture in front of the webcam for half a second:\n✋ Open palm: play or pause\n👍 Thumb up: faster (keeps going while held)\n👎 Thumb down: slower (keeps going while held)\n☝️ Pointing up: back one line\n✌️ Peace sign: forward one line\n\nThe camera is only used while the prompter is showing. It runs on this PC: the video is never recorded, saved or sent anywhere.\n\nUsing the same webcam as Panopto or Zoom? Two apps can't use the same camera at once unless Windows allows it. Open Settings, Bluetooth & devices, Cameras, choose your webcam, open Advanced camera options and turn on the option that lets multiple apps use the camera." },
        { type: "toggle", key: "gesturePreview", label: "Show What The Camera Sees", hint: "Puts a small camera view on the prompter, with the hand points the model tracks and the gesture it recognises, so you can see what it picks up. Like the rest of the prompter, recordings don't show it while Hide The Prompter From Recordings is on." },
        { type: "select", key: "gestureCamera", label: "Camera", options: () => [["", "First Camera"], ...gestureCameras.map((c) => [c.id, c.label] as [string, string])] },
        { type: "toggle", key: "gestureResize", label: "Pinch With Both Hands To Resize", hint: "Pinch thumb and index finger on both hands, then move your hands apart or together. Let go to keep that size." },
        { type: "toggle", key: "gestureMove", label: "Pinch And Hold With One Hand To Move", hint: "Hold a pinch for half a second, then move your hand. Let go to drop the prompter there." },
      ] },
    ],
  },
  {
    id: "hotkeys", label: "Hotkeys",
    fields: [
      { type: "custom", render: () => note("These work from <b>any app</b>, even while Panopto is recording. Select a box, then press the new keys. Backspace removes a hotkey. Escape cancels.") },
      { type: "group", title: "From Any App", fields: [
        { type: "custom", render: renderHotkeys },
        { type: "custom", render: () => actionRow("Restore Default Hotkeys", restoreDefaultHotkeys) },
      ] },
    ],
  },
];

function renderPresets(): HTMLElement {
  const presets: { name: string; text: string; bg: string; outline: string; opacity?: number }[] = [
    { name: "Night Sky", text: "#f4f5ff", bg: "#050d2e", outline: "#000000" },
    { name: "Gold On Black", text: "#ffd27a", bg: "#000000", outline: "#000000" },
    { name: "Ink On Paper", text: "#111a3a", bg: "#f4f1ea", outline: "#ffffff", opacity: 92 },
    { name: "White On Black", text: "#ffffff", bg: "#000000", outline: "#000000" },
    { name: "Yellow On Blue", text: "#ffe14d", bg: "#0b2a6f", outline: "#000000" },
    { name: "Black On Yellow", text: "#111111", bg: "#ffe14d", outline: "#ffffff", opacity: 92 },
    { name: "Mint On Charcoal", text: "#a8f0d0", bg: "#1e2326", outline: "#000000" },
    { name: "Rose On Plum", text: "#ffd6e7", bg: "#2a0f2e", outline: "#000000" },
  ];
  // The group's title names this row, so there's no separate label here.
  const wrap = el("div", "field");
  const grid = el("div", "presets");
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Quick Colour Sets");
  for (const p of presets) {
    const b = el("button", "preset", "Aa");
    b.style.background = p.bg;
    b.style.color = p.text;
    b.title = p.name;
    b.setAttribute("aria-label", `Colour set: ${p.name}`);
    b.onclick = () => {
      data.settings = { ...S(), textColor: p.text, bgColor: p.bg, outlineColor: p.outline, ...(p.opacity ? { bgOpacity: p.opacity } : {}) };
      save();
      pushSettings();
      refreshFields();
      toast(`Colour set: ${p.name}`);
    };
    grid.appendChild(b);
  }
  wrap.appendChild(grid);
  return wrap;
}

let drawerMeter: HTMLElement | null = null;
let drawerMark: HTMLElement | null = null;
function renderMicTools(): HTMLElement {
  const wrap = el("div", "field");
  const lbl = el("div", "lbl");
  lbl.append(el("span", undefined, "Input Level"));
  const state = el("span", "val");
  lbl.append(state);
  const meter = el("div", "meter");
  drawerMeter = el("div", "fill");
  drawerMark = el("div", "mark");
  meter.append(drawerMeter, drawerMark);
  wrap.append(lbl, meter, button("Refresh Microphone List", () => loadDevices(true)));
  refreshers.push(() => {
    state.textContent = status?.voice.running ? status.voice.device : "Choose A Voice Mode";
    drawerMark!.style.left = `${threshold() * 100}%`;
  });
  return wrap;
}

let remote: RemoteInfo = { running: false, port: 0, addresses: [], qrSvg: "", phones: [], error: null };

function renderRemote(): HTMLElement {
  const wrap = el("div", "field remote");
  const box = el("div", "remote-box");
  const qr = el("div", "remote-qr");
  const info = el("div", "remote-info");
  const state = el("div", "remote-state");
  const detail = el("div", "hint");
  const addr = el("div", "hint");
  const actions = el("div", "remote-actions");
  actions.append(
    button("Show Code On Prompter", () => invoke("remote_show_pairing").catch((e) => toast(String(e), true))),
    button("New Pairing Code", async () => {
      const ok = await confirmDialog("New Pairing Code?", "Phones paired with the old code are disconnected and need to scan the new one.", "New Code", false);
      if (!ok) return;
      remote = await invoke<RemoteInfo>("remote_new_code").catch(() => remote);
      refreshFields();
      toast("New pairing code made");
    }),
  );
  info.append(state, detail, addr, actions);
  box.append(qr, info);
  wrap.append(box);
  let shownSvg = "";
  refreshers.push(() => {
    const on = S().remoteEnabled;
    wrap.hidden = !on && !remote.error;
    box.classList.toggle("off", !remote.running);
    if (remote.qrSvg !== shownSvg) {
      shownSvg = remote.qrSvg;
      qr.innerHTML = remote.qrSvg;
    }
    qr.hidden = !remote.running;
    actions.hidden = !remote.running;
    if (remote.error && on) {
      state.className = "remote-state bad";
      state.textContent = "Unavailable";
      detail.textContent = remote.error;
      addr.textContent = "";
    } else if (!remote.running) {
      state.className = "remote-state";
      state.textContent = on ? "Starting" : "Off";
      detail.textContent = "";
      addr.textContent = "";
    } else {
      const n = remote.phones.length;
      state.className = `remote-state ${n ? "good" : ""}`;
      state.textContent = n ? "Connected" : "Waiting";
      detail.textContent = n ? remote.phones.join(", ") : "Scan the code with Ghost Remote.";
      addr.textContent = remote.addresses.length
        ? `This PC: ${remote.addresses[0]}, port ${remote.port}`
        : "This PC doesn't seem to be on a network. Connect it to Wi-Fi first.";
    }
  });
  return wrap;
}

async function applyRemote() {
  try {
    remote = await invoke<RemoteInfo>("remote_set_enabled", { enabled: S().remoteEnabled });
  } catch (e) {
    remote = { ...remote, running: false, error: String(e) };
    toast(`Couldn't start Phone Remote: ${e}`, true);
  }
  refreshFields();
}

listen<RemoteInfo>("gp:remote-state", (e) => {
  remote = e.payload;
  refreshFields();
});

function comboFromEvent(e: KeyboardEvent): string | null {
  const k = e.key;
  if (["Control", "Shift", "Alt", "Meta", "OS"].includes(k)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Super");
  const map: Record<string, string> = {
    " ": "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
    PageUp: "PageUp", PageDown: "PageDown", Home: "Home", End: "End", Enter: "Enter", Insert: "Insert",
  };
  let key = map[k];
  if (!key) {
    if (/^F\d{1,2}$/.test(k)) key = k;
    else if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
    else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
    else if (e.code === "Minus" || e.code === "Equal") key = e.code;
    else if (e.code.startsWith("Numpad")) key = e.code;
    else return null;
  }
  parts.push(key);
  return parts.join("+");
}

function restoreDefaultHotkeys() {
  data.settings = { ...S(), hotkeys: { ...DEFAULT_HOTKEYS } };
  save();
  // The prompter shows hotkeys in its help and tooltips, so it needs the new ones too.
  pushSettings();
  applyHotkeys();
  toast("Default hotkeys restored");
}

function renderHotkeys(): HTMLElement {
  const wrap = el("div", "field");
  const grid = el("div", "hk");
  for (const action of Object.keys(ACTION_LABELS) as Action[]) {
    const id = `hk-${action}`;
    const name = el("label", "name", ACTION_LABELS[action]);
    name.htmlFor = id;
    const input = el("input");
    input.id = id;
    input.readOnly = true;
    input.onkeydown = (e) => {
      if (e.key === "Tab") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") { input.blur(); return; }
      if ((e.key === "Backspace" || e.key === "Delete") && !e.ctrlKey && !e.altKey) {
        setHotkey(action, "");
        input.blur();
        return;
      }
      const combo = comboFromEvent(e);
      if (!combo) return;
      if (!combo.includes("+")) {
        input.value = "Add Ctrl, Alt or Shift";
        return;
      }
      setHotkey(action, combo);
      input.blur();
    };
    input.onfocus = () => {
      input.value = "Press keys…";
      input.classList.add("listening");
    };
    input.onblur = () => {
      input.classList.remove("listening");
      refreshFields();
    };
    grid.append(name, input);
    refreshers.push(() => {
      if (document.activeElement !== input) input.value = S().hotkeys[action] || "None";
    });
  }
  const problems = el("div", "problems");
  problems.setAttribute("role", "alert");
  wrap.append(grid, problems);
  refreshers.push(() => {
    problems.textContent = hotkeyProblems
      .map((p) => `${p.keys} (${ACTION_LABELS[p.action as Action] ?? p.action}) can't be used: ${p.message}. Another app may already own these keys.`)
      .join(" ");
  });
  return wrap;
}

function setHotkey(action: Action, combo: string) {
  data.settings = { ...S(), hotkeys: { ...S().hotkeys, [action]: combo } };
  save();
  pushSettings();
  applyHotkeys();
}

function buildSettings() {
  const tabs = $("tabs");
  const panels = $("panels");
  TABS.forEach((t, i) => {
    const tab = el("button", "tab", t.label);
    tab.id = `tab-${t.id}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `panel-${t.id}`);
    tab.onclick = () => selectTab(t.id);
    tab.onkeydown = (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
      selectTab(next.id);
      $(`tab-${next.id}`).focus();
    };
    tabs.appendChild(tab);
    const panel = el("div", "tab-panel");
    panel.id = `panel-${t.id}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    for (const f of t.fields) panel.appendChild(renderField(f));
    panels.appendChild(panel);
  });
  selectTab("text");
}

/** Highlights one sidebar item: Scripts normally, or whatever is open over the scripts. */
function setNav(id: string) {
  document.querySelectorAll<HTMLButtonElement>(".nav button").forEach((b) => {
    if (b.id === id) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
}
/** The sidebar item for each Settings tab; other tabs belong to Settings itself. */
const NAV_FOR_TAB: Record<string, string> = { hotkeys: "nav-hotkeys", look: "nav-appearance" };
let currentTab = "text";

function selectTab(id: string) {
  currentTab = id;
  if (!$("drawer-backdrop").hidden) setNav(NAV_FOR_TAB[id] ?? "btn-settings");
  for (const t of TABS) {
    const on = t.id === id;
    $(`tab-${t.id}`).setAttribute("aria-selected", String(on));
    $(`tab-${t.id}`).tabIndex = on ? 0 : -1;
    $(`panel-${t.id}`).hidden = !on;
  }
}

let drawerReturnFocus: HTMLElement | null = null;
function openSettings(tab?: string) {
  if (tab) selectTab(tab);
  if (!settingsBase) settingsBase = structuredClone(S());
  drawerReturnFocus = document.activeElement as HTMLElement;
  $("drawer-backdrop").hidden = false;
  setNav(NAV_FOR_TAB[currentTab] ?? "btn-settings");
  refreshFields();
  $("btn-close-settings").focus();
}
async function closeSettings() {
  if (settingsDirty()) {
    const ok = await confirmDialog("Discard Unsaved Changes?", "Your settings go back to how they were when you last pressed Save.", "Discard Changes");
    if (!ok) return;
    revertSettings();
  }
  settingsBase = null;
  $("drawer-backdrop").hidden = true;
  setNav("nav-scripts");
  drawerReturnFocus?.focus();
}
function revertSettings() {
  if (!settingsBase) return;
  data.settings = structuredClone(settingsBase);
  pushSettings();
  applyCapture();
  applyTaskbar();
  applyHotkeys();
  applyRemote();
  refreshFields();
}
function updateSaveState() {
  const dirty = settingsDirty();
  $("btn-save-settings").classList.toggle("pending", dirty);
  $("btn-save-settings").title = dirty ? "You have unsaved changes" : "";
}
$("btn-save-settings").onclick = async () => {
  if (!settingsBase) return;
  const wasDirty = settingsDirty();
  settingsBase = structuredClone(S());
  await saveNow();
  updateSaveState();
  toast(wasDirty ? "Settings saved" : "No changes to save");
};
$("btn-settings").onclick = () => openSettings();
$("btn-close-settings").onclick = closeSettings;
$("drawer-backdrop").addEventListener("mousedown", (e) => {
  if (e.target === e.currentTarget) closeSettings();
});
$("btn-reset").onclick = async () => {
  const ok = await confirmDialog("Reset All Settings?", "Text, colours, voice, window and hotkey settings go back to their defaults. Your scripts are kept. Press Save afterwards to keep the defaults.", "Reset Settings");
  if (!ok) return;
  data.settings = { ...DEFAULT_SETTINGS, hotkeys: { ...DEFAULT_HOTKEYS } };
  pushSettings();
  applyCapture();
  applyTaskbar();
  applyHotkeys();
  refreshFields();
  toast("Defaults loaded. Press Save to keep them.");
};

/** Keeps Tab inside an open drawer or dialog. */
function trapFocus(container: HTMLElement, e: KeyboardEvent) {
  const items = Array.from(container.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]"))
    .filter((x) => !x.hasAttribute("disabled") && x.tabIndex >= 0 && x.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

document.addEventListener("keydown", (e) => {
  if (infoDialog.open || !$("splash").hidden) return;
  if (!$("dialog-backdrop").hidden) {
    if (e.key === "Escape") closeDialog("cancel");
    else if (e.key === "Tab") trapFocus($("dialog-backdrop"), e);
    return;
  }
  if (!$("sheet-backdrop").hidden) {
    if (e.key === "Escape") closeSheet();
    else if (e.key === "Tab") trapFocus($("sheet"), e);
    return;
  }
  if (!$("drawer-backdrop").hidden) {
    if (e.key === "Escape") closeSettings();
    else if (e.key === "Tab") trapFocus($("drawer"), e);
    return;
  }
  if (e.ctrlKey && (e.key === "/" || e.code === "Slash")) {
    e.preventDefault();
    openSheet();
    return;
  }
  if (e.key === "Escape" && !$("help-pop").hidden) {
    toggleHelp(false);
    $("btn-help").focus();
  }
});

// ---------- Shortcuts sheet ----------
let sheetReturnFocus: HTMLElement | null = null;
function openSheet() {
  const body = $("sheet-body");
  body.textContent = "";
  body.appendChild(renderSections(shortcutSections(S(), hotkeyProblems, { editor: true })));
  sheetReturnFocus = document.activeElement as HTMLElement;
  $("sheet-backdrop").hidden = false;
  $("btn-close-sheet").focus();
}
function closeSheet() {
  $("sheet-backdrop").hidden = true;
  sheetReturnFocus?.focus();
}
$("btn-shortcuts").onclick = openSheet;
$("btn-close-sheet").onclick = closeSheet;
$("btn-change-hotkeys").onclick = () => {
  closeSheet();
  openSettings("hotkeys");
};
$("sheet-backdrop").addEventListener("mousedown", (e) => {
  if (e.target === e.currentTarget) closeSheet();
});
$("btn-sensitivity").onclick = () => openSettings("voice");

// ---------- Status strip: anything unusual, each with a one-click fix ----------
interface Notice {
  id: string;
  kind: "error" | "warn" | "info";
  text: string;
  action?: { label: string; run: () => void };
  /** A second button, beside the first. */
  action2?: { label: string; run: () => void };
  /** Runs when the message times out, besides hiding it for now (e.g. remember it was read). */
  onClose?: () => void;
}
let splashDone = false;
/** The prompter has been shown at some point this session. */
let prompterOpened = false;
const dismissedNotices = new Set<string>();

const keysFor = (a: Action) => S().hotkeys[a]?.replace(/\+/g, " + ") ?? "";

function currentNotices(): Notice[] {
  const s = S();
  const out: Notice[] = [];
  if (s.clickThrough) {
    const k = keysFor("toggle-click-through");
    out.push({
      id: "click-through",
      kind: "warn",
      text: `Click-through is on: clicks go to the app under the prompter.${k ? ` ${k} turns it off from any app.` : ""}`,
      action: { label: "Turn Off", run: () => set("clickThrough", false) },
    });
  }
  if (s.gesturesEnabled && ["busy", "denied", "no-camera", "error"].includes(gestureState.state)) {
    const retry = { label: "Try Again", run: () => { emitTo("prompter", "gp:gesture-retry", null).catch(() => {}); } };
    out.push(gestureState.state === "busy"
      ? {
        id: "gestures-busy",
        kind: "error",
        // Most webcams work for one app at a time. Newer Windows 11 can share one between apps.
        text: "Another app, like Panopto, is using the camera. Two apps can't use the same camera at once unless Windows allows it. In Camera Settings, choose your webcam, open Advanced camera options and turn on the option that lets multiple apps use the camera. Then press Try Again.",
        action: { label: "Open Camera Settings", run: () => { invoke("open_camera_settings").catch((e) => toast(`Couldn't open Settings: ${e}`, true)); } },
        action2: retry,
      }
      : { id: `gestures-${gestureState.state}`, kind: "error", text: gestureState.detail || "Hand gestures couldn't use the camera.", action: retry });
  }
  if (hotkeyProblems.length) {
    const first = hotkeyProblems[0];
    const name = ACTION_LABELS[first.action as Action] ?? "a hotkey";
    out.push({
      id: "hotkeys",
      kind: "error",
      text: hotkeyProblems.length === 1
        ? `${first.keys.replace(/\+/g, " + ")} (${name}) is already used by another app, so it won't work.`
        : `${hotkeyProblems.length} hotkeys are already used by other apps, so they won't work.`,
      action: { label: hotkeyProblems.length === 1 ? "Change Hotkey" : "Change Hotkeys", run: () => openSettings("hotkeys") },
    });
  }
  // Only once the prompter has been opened: at launch it's hidden on purpose.
  if (splashDone && status && !status.visible && prompterOpened) {
    const k = keysFor("toggle-prompter");
    out.push({
      id: "prompter-hidden",
      kind: "info",
      text: `The prompter is hidden.${k ? ` ${k} shows it from any app.` : ""}`,
      action: { label: "Show", run: () => showPrompter(true) },
    });
  }
  if (s.mode !== "manual" && status && !status.playing && !status.counting && active()?.body.trim()) {
    out.push({
      id: "voice-wait",
      kind: "info",
      text: s.mode === "follow"
        ? "Follow My Voice starts when you press Start Prompting. Then read aloud."
        : "Voice scrolling starts when you press Start Prompting. Then start talking.",
    });
  }
  if (splashDone && s.hideFromTaskbar && !s.seenTrayTip) {
    const k = keysFor("toggle-controls");
    out.push({
      id: "tray-tip",
      kind: "info",
      text: `This window stays off the taskbar. Minimising sends it to the tray, by the clock.${k ? ` ${k} brings it back.` : ""}`,
      onClose: () => set("seenTrayTip", true),
    });
  }
  return out;
}

/** Rows on screen, by message id, so a message that stays keeps its timer running. */
const noticeRows = new Map<string, HTMLElement>();

function renderNotices() {
  // Messages wait until the start screen is gone, so their timers don't run out unseen.
  if (!splashDone) return;
  const all = currentNotices();
  // A message that goes away and comes back later should show again.
  for (const id of [...dismissedNotices]) if (!all.some((n) => n.id === id)) dismissedNotices.delete(id);
  const list = all.filter((n) => !dismissedNotices.has(n.id));
  const host = $("notices");
  // A message whose reason has gone leaves straight away.
  for (const [id, row] of noticeRows) {
    if (!row.dataset.leaving && !list.some((n) => n.id === id)) {
      row.remove();
      noticeRows.delete(id);
    }
  }
  let fresh: Notice["kind"] | null = null;
  for (const n of list) {
    const existing = noticeRows.get(n.id);
    if (existing) {
      const text = existing.querySelector(".text")!;
      if (text.textContent !== n.text) text.textContent = n.text;
      continue;
    }
    const row = el("div", `notice ${n.kind}`);
    row.append(el("span", "text", n.text));
    for (const a of [n.action, n.action2]) {
      if (!a) continue;
      const b = el("button", "btn small", a.label);
      b.onclick = a.run;
      row.appendChild(b);
    }
    // The bar along the bottom shrinks as the time runs out. Hovering pauses it.
    const ms = Math.max(6000, n.text.length * 70);
    const bar = el("span", "notice-timer");
    bar.style.animationDuration = `${ms}ms`;
    bar.addEventListener("animationend", () => dismissNotice(n, row));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(() => dismissNotice(n, row), ms);
    row.appendChild(bar);
    host.appendChild(row);
    noticeRows.set(n.id, row);
    if (fresh !== "warn" && fresh !== "error") fresh = n.kind;
  }
  if (fresh) noticeSound(fresh);
}

function dismissNotice(n: Notice, row: HTMLElement) {
  if (row.dataset.leaving || !row.isConnected) return;
  row.dataset.leaving = "true";
  dismissedNotices.add(n.id);
  const finish = () => {
    row.remove();
    if (noticeRows.get(n.id) === row) noticeRows.delete(n.id);
    n.onClose?.();
    renderNotices();
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
  row.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: 240, easing: "ease-in", fill: "forwards" },
  ).onfinish = finish;
}

/** A soft two-note chime when a message pops up; lower for warnings. */
let noticeAudio: AudioContext | null = null;
function noticeSound(kind: Notice["kind"]) {
  try {
    noticeAudio ??= new AudioContext();
    const ctx = noticeAudio;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const notes = kind === "info" ? [784, 1175] : [660, 880];
    notes.forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch {
    // No sound is fine.
  }
}

// ---------- Present panel ----------
function buildPresent() {
  // The same plain sliders as in Settings.
  $("quick").append(renderField(speedField), renderField(fontSizeField));
  // The list shows just the chosen mode. A click opens it; picking a mode closes it again.
  const modes = $("modes");
  // Arrow keys move between radios with a "click" too; those change the mode without opening the list.
  let arrowKey = false;
  modes.addEventListener("keydown", (e) => (arrowKey = e.key.startsWith("Arrow")));
  document.querySelectorAll<HTMLInputElement>('#modes input[name="mode"]').forEach((r) => {
    r.onchange = () => r.checked && set("mode", r.value as ScrollMode);
    r.onclick = () => {
      if (arrowKey) arrowKey = false;
      else modes.classList.toggle("collapsed");
    };
  });
  document.addEventListener("click", (e) => {
    if (!modes.contains(e.target as Node)) modes.classList.add("collapsed");
  });
  refreshers.push(() => {
    const s = S();
    document.querySelectorAll<HTMLInputElement>('#modes input[name="mode"]').forEach((r) => (r.checked = r.value === s.mode));
    $("voice-box").hidden = s.mode === "manual";
    $<HTMLInputElement>("rec-switch").checked = isProtected();
    renderProtection();
    $("p-mark").style.left = `${threshold() * 100}%`;
    renderStatus();
  });
}

/** Recording protection is on when both windows are hidden from recordings and screenshots aren't allowed. */
const isProtected = () => S().hidePrompterFromCapture && S().hideControlsFromCapture && !S().allowScreenshots;
let captureState = "Pending";
function renderProtection() {
  const state = $("rec-state");
  state.textContent = captureState;
  state.classList.toggle("good", captureState === "On");
  state.classList.toggle("bad", captureState === "Off" || captureState === "Error");
}

$("start").onclick = async () => {
  if (!active()?.body.trim()) return;
  const running = status?.playing || status?.counting;
  // Starting while recordings can see the prompter: warn first.
  if (!running && captureState !== "On") {
    const choice = await choiceDialog(
      captureState === "Off" ? "Recording Protection Is Off" : "Recording Protection Unconfirmed",
      "Recordings and screen sharing may show the prompter and this window.",
      "Turn On And Start",
      "btn primary",
      "Start Anyway",
      "btn danger-fill",
    );
    if (choice === "cancel") return;
    if (choice === "ok" && !(await setProtection(true))) return;
  }
  cmd({ type: running ? "pause" : "play" });
  showPrompter();
};

/**
 * Protection was just turned off (switch, Settings or the screenshot hotkey).
 * If the script is scrolling, pause it at once and ask what to do.
 */
async function protectionTurnedOff() {
  if (!(status?.playing || status?.counting)) return;
  cmd({ type: "pause" });
  if (dialogResolve) return; // a dialog is already up; the pause is what matters
  const choice = await choiceDialog(
    "Recording Protection Is Off",
    "The script is paused. Recordings and screen sharing will now show the prompter and this window.",
    "Turn On And Resume",
    "btn primary",
    "Resume Anyway",
    "btn danger-fill",
  );
  if (choice === "cancel") return;
  if (choice === "ok" && !(await setProtection(true))) return;
  cmd({ type: "play" });
}
$("t-rewind").onclick = () => cmd({ type: "rewind" });
$("t-back").onclick = () => cmd({ type: "back" });
$("t-fwd").onclick = () => cmd({ type: "forward" });
$("bar").onclick = (e) => {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  cmd({ type: "seek", fraction: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) });
};
$("bar").onkeydown = (e) => {
  if (!status) return;
  if (e.key === "ArrowRight") cmd({ type: "seek", fraction: Math.min(1, status.progress + 0.05) });
  else if (e.key === "ArrowLeft") cmd({ type: "seek", fraction: Math.max(0, status.progress - 0.05) });
  else return;
  e.preventDefault();
};
$("nav-hotkeys").onclick = () => openSettings("hotkeys");
$("nav-appearance").onclick = () => openSettings("look");
$("nav-scripts").onclick = () => $("search").focus();
let aboutTimer: number | undefined;
$("nav-about").onclick = () => {
  // About stays highlighted while its message shows, then Scripts takes it back.
  setNav("nav-about");
  clearTimeout(aboutTimer);
  aboutTimer = window.setTimeout(() => {
    if ($("drawer-backdrop").hidden) setNav("nav-scripts");
  }, 2600);
  const credit = $("credit");
  credit.classList.remove("highlight");
  void credit.offsetWidth;
  credit.classList.add("highlight");
  toast("Made by Janitha Illankoon. A star on GitHub helps other presenters find it.");
};
$("btn-tray").onclick = async () => {
  const w = await Window.getByLabel("main");
  if (!w) return;
  const k = keysFor("toggle-controls");
  toast(`Minimised to the tray${k ? `. ${k} brings it back` : ""}.`);
  await w.hide();
};
async function setProtection(on: boolean) {
  // Turning protection on also ends "Allow screenshots", otherwise the switch would stay off and look broken.
  data.settings = { ...S(), hidePrompterFromCapture: on, hideControlsFromCapture: on, ...(on ? { allowScreenshots: false } : {}) };
  save();
  pushSettings();
  const applied = applyCapture();
  refreshFields();
  await applied;
  return captureState === (on ? "On" : "Off");
}
$("rec-switch").onchange = (e) => setProtection((e.target as HTMLInputElement).checked);

let status: PrompterStatus | null = null;
function fmt(sec: number) {
  if (sec < 0 || !Number.isFinite(sec)) return "--:--";
  sec = Math.round(sec);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

function renderStatus() {
  const st = status;
  const hasText = !!active()?.body.trim();
  const start = $<HTMLButtonElement>("start");
  start.disabled = !hasText;
  start.dataset.playing = String(hasText && !!st && (st.playing || st.counting > 0));
  const hk = S().hotkeys["play-pause"];
  const hkBroken = hotkeyProblems.some((p) => p.action === "play-pause");
  $("start-hint").textContent = !hasText
    ? "Write or import a script first."
    : !hk ? "No play/pause hotkey set."
    : hkBroken ? `${hk.replace(/\+/g, " + ")} isn't available right now.`
    : "";
  const state = $("play-state");
  state.textContent = !hasText ? "Empty" : st?.counting ? "Starting" : st?.playing ? "Playing" : st?.progress ? "Paused" : "Ready";
  state.classList.toggle("good", !!st?.playing);
  renderNotices();
  const startMain = $("start-main");
  if (!hasText) startMain.innerHTML = `${PLAY}<span>Start Prompting</span>`;
  if (!st) return;
  if (hasText) {
    const running = st.playing || st.counting > 0;
    const label = st.counting ? `Starting In ${st.counting}` : st.playing ? "Pause" : st.progress > 0.001 ? "Resume" : "Start Prompting";
    startMain.innerHTML = `${running ? PAUSE : PLAY}<span>${label}</span>`;
  }
  $("bar").style.setProperty("--p", String(st.progress));
  $("bar").classList.toggle("playing", st.playing);
  $("bar").setAttribute("aria-valuetext", `${Math.round(st.progress * 100)}% through`);
  $("elapsed").textContent = fmt(st.elapsed);
  $("remaining").textContent = `-${fmt(st.remaining)}`;
  $("wpm").textContent = st.wpm > 0 ? `about ${st.wpm} words/min` : "";
  $("btn-prompter-label").textContent = st.visible ? "Hide Prompter" : "Show Prompter";

  const box = $("voice-box");
  const heard = $("heard");
  box.classList.toggle("error", !!st.voice.error);
  if (st.voice.error) heard.textContent = st.voice.error;
  else if (st.voice.loading) heard.textContent = "Starting the microphone…";
  else if (!st.voice.running) heard.textContent = st.visible ? "Microphone off" : "Microphone off while the prompter is hidden";
  else if (!st.playing && !st.counting) heard.textContent = `Microphone ready: ${st.voice.device}`;
  else if (st.voice.recognizing) heard.textContent = st.voice.heard ? `Heard: "${st.voice.heard}"` : `Listening on ${st.voice.device}`;
  else heard.textContent = st.voice.speaking ? "Hearing you, scrolling" : `Quiet, paused. Listening on ${st.voice.device}`;
}

listen<PrompterStatus>("gp:status", (e) => {
  status = e.payload;
  if (status.visible) prompterOpened = true;
  renderStatus();
});

listen<{ level: number }>("gp:voice-level", (e) => {
  const pct = `${Math.round(e.payload.level * 100)}%`;
  const hot = e.payload.level >= threshold();
  for (const m of [drawerMeter, $("p-meter")]) {
    if (!m) continue;
    m.style.width = pct;
    m.classList.toggle("hot", hot);
  }
});

listen<Partial<Settings>>("gp:patch", (e) => {
  data.settings = { ...S(), ...e.payload };
  // Changes made on the prompter itself save as before, even with Settings open.
  if (settingsBase) settingsBase = { ...settingsBase, ...e.payload };
  save();
  refreshFields();
});

// A Settings button on one of the prompter's tips: bring this window up on that tab.
listen<string>("gp:open-settings", async (e) => {
  const w = await Window.getByLabel("main");
  if (w) {
    await w.unminimize().catch(() => {});
    await w.show().catch(() => {});
    await w.setFocus().catch(() => {});
  }
  if ($("drawer-backdrop").hidden) openSettings(e.payload);
  else selectTab(e.payload);
});

listen("gp:prompter-hidden", () => {
  const k = keysFor("toggle-prompter");
  toast(`Prompter hidden. Use Show Prompter${k ? ` or ${k}` : ""} to bring it back.`);
});

// The screenshot hotkey flips the setting, so the switch in All settings always shows the real state.
listen("gp:toggle-screenshots", () => {
  const on = !S().allowScreenshots;
  if (settingsBase) settingsBase = { ...settingsBase, allowScreenshots: on };
  set("allowScreenshots", on);
  toast(on ? "Screenshots allowed. The prompter and this window show in screenshots and recordings." : "Screenshots off. The prompter and this window are hidden again.");
});

// The window's close button asks before quitting while a script is scrolling.
listen("gp:close-requested", async () => {
  const running = status?.playing || (status?.counting ?? 0) > 0;
  if (running) {
    const ok = await confirmDialog(
      "Quit While The Script Is Scrolling?",
      "Closing this window quits Ghost In The Script, and the prompter closes too.",
      "Quit",
    );
    if (!ok) return;
  }
  await saveNow();
  invoke("quit_app");
});

listen("gp:prompter-ready", () => {
  pushSettings();
  pushScript(true);
});

function refreshFields() {
  for (const r of refreshers) r();
  updateSaveState();
}

// ---------- Scripts list + editor ----------
const bodyEl = $<HTMLTextAreaElement>("body");
const titleEl = $<HTMLTextAreaElement>("title");
titleEl.onkeydown = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    bodyEl.focus();
  }
};

function relTime(t: number) {
  const d = (Date.now() - t) / 1000;
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}

function renderList() {
  const q = $<HTMLInputElement>("search").value.trim().toLowerCase();
  const list = $("list");
  list.innerHTML = "";
  const scripts = [...data.scripts].sort((a, b) => b.updatedAt - a.updatedAt);
  let shown = 0;
  for (const s of scripts) {
    if (q && !s.title.toLowerCase().includes(q) && !s.body.toLowerCase().includes(q)) continue;
    shown++;
    const li = el("li");
    const b = el("button", "script-item");
    b.setAttribute("aria-current", String(s.id === data.activeScriptId));
    const tile = el("span", "si-icon");
    tile.innerHTML = ICONS.scripts;
    const text = el("span", "si-text");
    text.append(el("span", "t", s.title.trim() || "Untitled Script"), el("span", "m", `${countWords(s.body)} words \u2022 ${relTime(s.updatedAt)}`));
    b.append(tile, text);
    b.title = s.title || "Untitled Script";
    b.onclick = () => selectScript(s.id);
    li.appendChild(b);
    list.appendChild(li);
  }
  $("list-empty").hidden = shown > 0;
  $("list-empty-text").textContent = `No scripts match "${q}".`;
}

function loadEditor() {
  const s = active();
  titleEl.value = s?.title ?? "";
  bodyEl.value = s?.body ?? "";
  updateStats();
  renderStatus();
  if (previewing) renderPreview();
}

// ---------- Preview: the script with its formatting applied, instead of the markup ----------
let previewing = false;
function renderPreview() {
  const box = $("preview");
  const images = active()?.images ?? {};
  renderScript(bodyEl.value, box, { image: (id, block) => fillPicture(block, images[id]) });
  if (!box.childElementCount) box.innerHTML = '<p class="preview-empty">Nothing to preview yet.</p>';
}
function setPreview(on: boolean) {
  previewing = on;
  if (on) renderPreview();
  $("preview").hidden = !on;
  bodyEl.hidden = on;
  $("btn-preview").setAttribute("aria-pressed", String(on));
  // Shows the eye while editing (press to preview) and the pencil while previewing (press to edit).
  $("btn-preview").innerHTML = on ? ICONS.pencil + "Edit" : ICONS.eye + "Preview";
  const tip = on ? "Edit: back to the script's text and formatting marks" : "Preview: see the script formatted, the way the prompter shows it";
  $("btn-preview").title = tip;
  $("btn-preview").setAttribute("aria-label", tip);
  // The formatting buttons only work on the editable text.
  document.querySelectorAll<HTMLButtonElement | HTMLInputElement>(".format-bar [data-wrap], #btn-cue, #fmt-color, #btn-pic").forEach((b) => (b.disabled = on));
  (on ? $("preview") : bodyEl).focus();
}
$("btn-preview").onclick = () => setPreview(!previewing);
// Double-click the preview to go back to editing.
$("preview").ondblclick = () => setPreview(false);

function updateStats() {
  const wc = countWords(bodyEl.value);
  const secs = Math.round((wc / 150) * 60);
  const dur = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  $("wc").textContent = String(wc);
  $("dur").textContent = dur;
}

function selectScript(id: string) {
  data.activeScriptId = id;
  save();
  loadEditor();
  renderList();
  pushScript(true);
}

function addScript(title: string, body: string, images?: Record<string, ScriptImage>) {
  const now = Date.now();
  const s: Script = { id: uid(), title, body, createdAt: now, updatedAt: now };
  if (images && Object.keys(images).length) s.images = structuredClone(images);
  data.scripts.push(s);
  selectScript(s.id);
  return s;
}

let listTimer: number | undefined;
bodyEl.addEventListener("input", () => {
  const s = active();
  if (!s) return;
  s.body = bodyEl.value;
  s.updatedAt = Date.now();
  setSaveStatus("saving");
  save();
  pushScript();
  updateStats();
  renderStatus();
  clearTimeout(listTimer);
  listTimer = window.setTimeout(renderList, 600);
});
titleEl.addEventListener("input", () => {
  const s = active();
  if (!s) return;
  if (/[\r\n]/.test(titleEl.value)) titleEl.value = titleEl.value.replace(/[\r\n]+/g, " ");
  s.title = titleEl.value;
  s.updatedAt = Date.now();
  setSaveStatus("saving");
  save();
  renderList();
});

function wrapSelection(before: string, after = before) {
  const s = bodyEl.selectionStart;
  const e = bodyEl.selectionEnd;
  const sel = bodyEl.value.slice(s, e);
  bodyEl.focus();
  bodyEl.setRangeText(before + sel + after, s, e, "select");
  if (!sel) bodyEl.setSelectionRange(s + before.length, s + before.length);
  bodyEl.dispatchEvent(new Event("input"));
}

document.querySelectorAll<HTMLButtonElement>("[data-wrap]").forEach((b) => (b.onclick = () => wrapSelection(b.dataset.wrap!)));
$("btn-cue").onclick = () => wrapSelection("[", "]");
$<HTMLInputElement>("fmt-color").onchange = (e) => wrapSelection(`{${(e.target as HTMLInputElement).value}}`, "{/}");
bodyEl.addEventListener("keydown", (e) => {
  if (!e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const marks: Record<string, string> = { b: "**", i: "*", u: "__", h: "==" };
  if (marks[k]) {
    e.preventDefault();
    wrapSelection(marks[k]);
  }
});

function toggleHelp(force?: boolean) {
  const pop = $("help-pop");
  const open = force ?? pop.hidden;
  pop.hidden = !open;
  $("btn-help").setAttribute("aria-expanded", String(open));
}
$("btn-help").onclick = () => toggleHelp();
document.addEventListener("mousedown", (e) => {
  const t = e.target as Node;
  if (!$("help-pop").hidden && !$("help-pop").contains(t) && !$("btn-help").contains(t)) toggleHelp(false);
});

$("btn-new").onclick = () => {
  addScript("", "");
  if (previewing) setPreview(false); // a new script needs the editor
  titleEl.focus();
};
$("btn-import").onclick = () => $<HTMLInputElement>("file").click();
$<HTMLInputElement>("file").onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  await importFiles(Array.from(input.files ?? []));
  input.value = "";
};
$("btn-dup").onclick = () => {
  const s = active();
  if (!s) return;
  addScript(`${s.title || "Untitled Script"} (copy)`, s.body, s.images);
  toast("Copy created");
};
async function deleteScript(s: Script): Promise<boolean> {
  const name = s.title.trim() || "Untitled Script";
  const ok = await confirmDialog(`Delete "${name}"?`, "The script is removed from this PC. This can't be undone.", "Delete Script");
  if (!ok) return false;
  data.scripts = data.scripts.filter((x) => x.id !== s.id);
  if (data.scripts.length === 0) addScript("", "");
  else if (data.activeScriptId === s.id) selectScript([...data.scripts].sort((a, b) => b.updatedAt - a.updatedAt)[0].id);
  else {
    save();
    renderList();
  }
  toast(`Deleted "${name}"`);
  return true;
}
$("btn-del").onclick = () => {
  const s = active();
  if (s) deleteScript(s);
};
$("btn-export").onclick = () => {
  const s = active();
  if (!s) return;
  const blob = new Blob([s.body], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(s.title.trim() || "script").replace(/[\\/:*?"<>|]+/g, "_")}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast("Saved to your Downloads folder");
};
$("search").oninput = () => renderList();
$("btn-clear-search").onclick = () => {
  $<HTMLInputElement>("search").value = "";
  renderList();
  $("search").focus();
};

// ---------- Backup: every script as a .txt file, zipped into one download ----------
async function backupScripts() {
  if (!data.scripts.length) {
    toast("No scripts to back up yet.");
    return;
  }
  const zip = new JSZip();
  const names = new Set<string>();
  const pictures = new Set<string>();
  for (const s of [...data.scripts].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const base = (s.title.trim() || "Untitled Script").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
    let name = base;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base} (${n})`;
    names.add(name.toLowerCase());
    zip.file(`${name}.txt`, s.body, { date: new Date(s.updatedAt) });
    for (const img of Object.values(s.images ?? {})) pictures.add(img.file);
  }
  // Pictures the scripts use go in a folder of their own, so nothing is lost.
  for (const file of pictures) {
    try {
      zip.file(`pictures/${file}`, await invoke<ArrayBuffer>("image_read", { file }));
    } catch {
      // A missing picture file doesn't stop the backup.
    }
  }
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Ghost In The Script Backup ${stamp}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const n = data.scripts.length;
  toast(`Backed up ${n} ${n === 1 ? "script" : "scripts"} to your Downloads folder`);
}
$("btn-backup").onclick = () => {
  backupScripts().catch((e) => toast(`Couldn't make the backup: ${e}`, true));
};

async function importFiles(files: File[]) {
  let ok = 0;
  for (const f of files) {
    try {
      const { title, body } = await importFile(f);
      addScript(title, body);
      ok++;
    } catch (err) {
      toast(`Couldn't import ${f.name}: ${err}`, true);
    }
  }
  if (ok) toast(ok === 1 ? "Script imported" : `${ok} scripts imported`);
}

// Drag-and-drop import
const drop = $("drop");
let dragDepth = 0;
window.addEventListener("dragenter", (e) => {
  if (e.dataTransfer?.types.includes("Files")) {
    dragDepth++;
    drop.hidden = false;
  }
});
window.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) drop.hidden = true;
});
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  drop.hidden = true;
  const files = Array.from(e.dataTransfer?.files ?? []);
  const pictures = files.filter(isPicture);
  if (pictures.length) addPictures(pictures);
  const scripts = files.filter((f) => !isPicture(f));
  if (scripts.length) importFiles(scripts);
});

// ---------- Pictures and GIFs ----------
/** Saves the pictures and puts each on its own line at the cursor. */
async function addPictures(files: File[]) {
  const s = active();
  if (!s) return;
  if (previewing) setPreview(false);
  const tokens: string[] = [];
  for (const f of files) {
    try {
      const file = await savePicture(f);
      const id = uid();
      s.images = { ...(s.images ?? {}), [id]: { file, ...IMAGE_DEFAULTS } };
      tokens.push(imageToken(id));
    } catch (err) {
      toast(`Couldn't add ${f.name}: ${err}`, true);
    }
  }
  if (!tokens.length) return;
  // A picture is a paragraph of its own: blank lines either side.
  const start = bodyEl.selectionStart;
  const end = bodyEl.selectionEnd;
  const before = bodyEl.value.slice(0, start);
  const after = bodyEl.value.slice(end);
  const lead = !before.trim() ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = !after.trim() ? "" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  bodyEl.focus();
  bodyEl.setRangeText(lead + tokens.join("\n\n") + tail, start, end, "end");
  bodyEl.dispatchEvent(new Event("input"));
  toast(tokens.length === 1 ? "Picture added. In the prompter, hover it and press the pencil to size and place it." : `${tokens.length} pictures added`);
}
$("btn-pic").onclick = () => $<HTMLInputElement>("pic-file").click();
$<HTMLInputElement>("pic-file").onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  await addPictures(Array.from(input.files ?? []));
  input.value = "";
};
bodyEl.addEventListener("paste", (e) => {
  const pictures = Array.from(e.clipboardData?.files ?? []).filter(isPicture);
  if (!pictures.length) return;
  e.preventDefault();
  addPictures(pictures);
});

/** Takes `{image:id}` and the blank line around it out of the text. */
function removeImageToken(body: string, id: string) {
  const re = new RegExp(`\\n*[ \\t]*\\{image:${id}\\}[ \\t]*\\n*`);
  return body.replace(re, (m, at: number) => (at === 0 || at + m.length >= body.length ? "" : "\n\n"));
}

// The prompter's picture panel: changes arrive as the sliders move, so they save as they go.
listen<{ id: string; label: string }[]>("gp:gesture-cameras", (e) => {
  gestureCameras = e.payload;
  refreshFields();
});
listen<{ state: string; detail: string }>("gp:gesture-state", (e) => {
  gestureState = e.payload;
  renderNotices();
});
listen<{ scriptId: string; id: string; image: ScriptImage }>("gp:image-patch", (e) => {
  const { scriptId, id, image } = e.payload;
  const s = data.scripts.find((x) => x.id === scriptId);
  if (!s?.images?.[id]) return;
  s.images = { ...s.images, [id]: image };
  s.updatedAt = Date.now();
  setSaveStatus("saving");
  save();
  pushScript();
  if (previewing && s === active()) renderPreview();
});
listen<{ scriptId: string; id: string }>("gp:image-remove", (e) => {
  const { scriptId, id } = e.payload;
  const s = data.scripts.find((x) => x.id === scriptId);
  if (!s) return;
  s.body = removeImageToken(s.body, id);
  if (s.images) {
    const { [id]: _gone, ...rest } = s.images;
    s.images = rest;
  }
  s.updatedAt = Date.now();
  if (s === active()) {
    bodyEl.value = s.body;
    updateStats();
    if (previewing) renderPreview();
  }
  setSaveStatus("saving");
  save();
  pushScript(true);
  renderList();
  toast("Picture removed");
});

// ---------- Window, capture & hotkeys ----------
/** Protection state the last time it was applied (null before the first time). */
let wasProtected: boolean | null = null;
let captureRequest = 0;
async function applyCapture() {
  const request = ++captureRequest;
  const nowProtected = isProtected();
  captureState = "Pending";
  renderProtection();
  if (wasProtected === true && !nowProtected) protectionTurnedOff();
  wasProtected = nowProtected;
  const results = await Promise.all(
    ([["prompter", S().hidePrompterFromCapture && !S().allowScreenshots], ["main", S().hideControlsFromCapture && !S().allowScreenshots]] as [string, boolean][]).map(([label, hidden]) =>
      invoke<{ hidden: boolean }>("set_capture_hidden", { label, hidden }).then((r) => r.hidden).catch(() => null),
    ),
  );
  if (request !== captureRequest) return;
  const failed = results.some((r) => r === null) || (nowProtected && !results.every(Boolean));
  captureState = failed ? "Error" : nowProtected ? "On" : "Off";
  renderProtection();
  if (failed) toast("Couldn't confirm recording visibility. Check your capture settings before presenting.", true);
}

async function applyTaskbar() {
  await invoke("set_taskbar_hidden", { hidden: S().hideFromTaskbar }).catch((e) => toast(`Couldn't change the taskbar setting: ${e}`, true));
}

async function applyHotkeys() {
  hotkeyProblems = await invoke<HotkeyProblem[]>("set_hotkeys", { hotkeys: S().hotkeys }).catch((e) => [
    { action: "", keys: "Hotkeys", message: String(e) },
  ]);
  refreshFields();
}

async function showPrompter(focus = false) {
  const w = await Window.getByLabel("prompter");
  if (!w) return;
  if (!(await w.isVisible())) await w.show();
  if (focus) await w.setFocus();
}

$("btn-prompter").onclick = async () => {
  const w = await Window.getByLabel("prompter");
  if (!w) return;
  // A minimised prompter counts as hidden, so one click always brings it back.
  if ((await w.isVisible()) && !(await w.isMinimized())) await w.hide();
  else {
    await w.unminimize().catch(() => {});
    await w.show();
    await w.setFocus();
  }
};

async function centerPrompter() {
  const w = await Window.getByLabel("prompter");
  if (!w) return;
  const mon = await primaryMonitor();
  const size = await w.outerSize();
  if (mon) await w.setPosition(new PhysicalPosition(mon.position.x + Math.round((mon.size.width - size.width) / 2), mon.position.y + 16));
  await w.show();
  toast("Prompter moved to the top centre of the screen");
}

async function loadDevices(announce = false) {
  micDevices = await invoke<string[]>("voice_devices").catch(() => []);
  refreshFields();
  if (announce) toast(micDevices.length ? `${micDevices.length} microphone${micDevices.length > 1 ? "s" : ""} found` : "No microphones found", !micDevices.length);
}

// ---------- Assistant ----------
/** Changes the open script as if it were typed, so the editor, list and prompter all follow. */
function editActive(change: (s: Script) => void) {
  const s = active();
  if (!s) return;
  change(s);
  s.updatedAt = Date.now();
  setSaveStatus("saving");
  save();
  loadEditor();
  renderList();
  pushScript(true);
}
const assistant = initAssistant({
  settings: S,
  set,
  scripts: () => data.scripts,
  active,
  countWords,
  editBody: (body) => editActive((s) => (s.body = body)),
  setTitle: (title) => editActive((s) => (s.title = title)),
  newScript: (title, body) => {
    $<HTMLInputElement>("search").value = "";
    addScript(title, body);
    if (previewing) setPreview(false);
  },
  selectScript,
  deleteScript: async (id) => {
    const s = data.scripts.find((x) => x.id === id);
    return s ? deleteScript(s) : false;
  },
  playback: (command) => {
    const running = status?.playing || (status?.counting ?? 0) > 0;
    // Starting goes through the Start button, so the recording-protection check still runs.
    if (command === "play") { if (!running) $("start").click(); }
    else if (command === "pause") { if (running) cmd({ type: "pause" }); }
    else cmd({ type: command });
  },
  updatePicture: (id, patch) => editActive((s) => {
    if (s.images?.[id]) s.images = { ...s.images, [id]: { ...s.images[id], ...patch } };
  }),
  confirm: (title, body, okLabel) => confirmDialog(title, body, okLabel),
  snapshot: () => structuredClone({ settings: S(), scripts: data.scripts, activeScriptId: data.activeScriptId }),
  restore: (snap) => {
    data.settings = structuredClone(snap.settings);
    data.scripts = structuredClone(snap.scripts);
    data.activeScriptId = snap.activeScriptId;
    save();
    pushSettings();
    loadEditor();
    renderList();
    pushScript(true);
    refreshFields();
    toast("Undone");
  },
  fonts: FONTS,
  icons: { close: ICONS.close, check: ICONS.check, cross: ICONS.close, undo: ICONS.undo, spark: ICONS.spark },
});
$("nav-assistant").onclick = () => {
  if (assistant.isOpen()) {
    assistant.close();
    return;
  }
  setNav("nav-assistant");
  assistant.open(() => setNav("nav-scripts"));
};
$("assistant").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !dialogResolve) {
    e.stopPropagation();
    assistant.close();
    $("nav-assistant").focus();
  }
});

// ---------- Start ----------
const splash = initSplash({
  // The prompter stays hidden until the person opens it.
  onContinue: () => {
    splashDone = true;
    renderNotices();
  },
  onError: (msg) => toast(msg, true),
});

async function init() {
  let loadProblem = "";
  try {
    const raw = await invoke<string | null>("load_data");
    data = raw ? normalizeData(JSON.parse(raw), freshData) : freshData();
  } catch (e) {
    loadProblem = String(e);
    data = freshData();
  }
  if (!data.activeScriptId && data.scripts[0]) data.activeScriptId = data.scripts[0].id;
  buildSettings();
  buildPresent();
  renderList();
  loadEditor();
  refreshFields();
  ready = !loadProblem;
  pushSettings();
  pushScript(true);
  applyCapture();
  applyTaskbar();
  applyHotkeys();
  if (S().remoteEnabled) applyRemote();
  loadDevices();
  setInterval(renderList, 60000);
  splash.ready();
  if (loadProblem) {
    // Don't overwrite a file we couldn't read; let the person decide.
    showBanner(`Your saved scripts couldn't be read (${loadProblem}). Nothing is saved until you select Save anyway, which replaces the old file.`);
    $("btn-retry-save").textContent = "Save Anyway";
    $("btn-retry-save").onclick = () => {
      ready = true;
      $("btn-retry-save").textContent = "Try Again";
      $("btn-retry-save").onclick = () => saveNow();
      saveNow();
    };
  } else {
    save();
  }
}

init().catch((e) => splash.failed(`Something went wrong while opening: ${e}`));
