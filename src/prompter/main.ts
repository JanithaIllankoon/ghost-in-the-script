import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

type ResizeDirection = Parameters<ReturnType<typeof getCurrentWindow>["startResizeDragging"]>[0];

import { VoiceTracker } from "../shared/align";
import { renderScript, type RenderedScript } from "../shared/markup";
import { fillPicture, stylePicture } from "../shared/images";
import { renderSections, shortcutSections } from "../shared/shortcuts";
import { initGestures, type GestureState } from "./gestures";
import {
  DATA_VERSION,
  DEFAULT_SETTINGS,
  MODE_LABELS,
  PROMPTER_PALETTES,
  linesPerSecond,
  normalizeData,
  type Action,
  type PrompterCommand,
  type PrompterStatus,
  type RemoteInfo,
  type ScrollMode,
  type ScriptImage,
  type ScriptPayload,
  type Settings,
} from "../shared/types";

const win = getCurrentWindow();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// ---------- DOM ----------
const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M6 4v16l14-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  rewind: '<svg viewBox="0 0 24 24"><path d="M5 5v14M19 5v14L8 12z"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M12 20V4M5 11l7-7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M12 4v16M5 13l7 7 7-7"/></svg>',
  wave: '<svg viewBox="0 0 24 24"><path d="M4 11v2M8 7v10M12 3v18M16 8v8M20 10v4"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" class="stroke"><path d="m6 9.5 6 6 6-6"/></svg>',
  chevL: '<svg viewBox="0 0 24 24" class="stroke"><path d="m14.5 6-6 6 6 6"/></svg>',
  chevR: '<svg viewBox="0 0 24 24" class="stroke"><path d="m9.5 6 6 6-6 6"/></svg>',
  cursor: '<svg viewBox="0 0 24 24"><path d="M6 3.5v15.2l4.2-3.7 2.8 6 2.6-1.2-2.8-5.9H19z"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" class="stroke"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/></svg>',
  eye: '<svg viewBox="0 0 24 24" class="stroke"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  help: '<svg viewBox="0 0 24 24" class="stroke"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.2 1-1.2 1.8M12 16.8h.01"/></svg>',
  clock: '<svg viewBox="0 0 24 24" class="stroke"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M5 19 19 5"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" class="stroke"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
};

document.getElementById("app")!.innerHTML = `
  <div id="root">
    <div id="stage">
      <div id="content"></div>
      <div id="guide"><div class="line"></div><div class="band"></div><div class="arrow left"></div><div class="arrow right"></div></div>
    </div>
    <div id="empty">No Script Yet<br/>Write or import one in the Ghost In The Script window.</div>
    <div id="countdown"></div>
    <div id="progress"><div id="progress-bar"></div></div>
    <div id="timer" class="line-icon">${ICON.clock}<span id="timer-text"></span></div>
    <div id="toast"></div>
    <div id="gesture-flash" aria-live="polite"></div>
    <div id="gesture-view" hidden><canvas id="gesture-canvas"></canvas><div id="gesture-status"></div></div>
    <div id="gesture-badge" hidden><span class="dot"></span><span id="gesture-text">Gestures</span></div>
    <div id="grab-frame" hidden></div>
    <div id="img-panel" role="dialog" aria-labelledby="ip-title" hidden>
      <div class="ip-head"><h3 id="ip-title">Picture</h3><button id="ip-close" aria-label="Close" title="Close">${ICON.close}</button></div>
      <label class="ip-field"><span class="ip-lbl">Size <b id="ip-size-val"></b></span><input type="range" id="ip-size" min="10" max="100" step="1" /></label>
      <div class="ip-field"><span class="ip-lbl">Position</span>
        <div class="ip-seg" role="group" aria-label="Position">
          <button data-align="left">Left</button><button data-align="center">Centre</button><button data-align="right">Right</button>
        </div>
      </div>
      <label class="ip-field"><span class="ip-lbl">Transparency <b id="ip-fade-val"></b></span><input type="range" id="ip-fade" min="0" max="90" step="1" /></label>
      <button class="danger-fill" id="ip-remove">Remove Picture</button>
    </div>
    <div id="ct-chip" class="pill" hidden></div>
    <div id="tip" role="dialog" aria-labelledby="tip-count" hidden>
      <div class="tip-count" id="tip-count"></div>
      <div id="tip-body"></div>
      <div class="tip-actions">
        <button id="tip-settings">Settings</button>
        <button id="tip-ok">Got It</button>
      </div>
    </div>
    <div id="help" role="dialog" aria-modal="true" aria-label="Shortcuts And Gestures" hidden>
      <div class="help-card">
        <div class="help-head"><h2>Shortcuts And Gestures</h2><button id="help-close" aria-label="Close" title="Close">${ICON.close}</button></div>
        <div class="help-body" id="help-body"></div>
      </div>
    </div>
    <div id="pair" role="dialog" aria-labelledby="pair-title" hidden>
      <div class="pair-card">
        <div class="pair-qr" id="pair-qr"></div>
        <div class="pair-text">
          <div class="pair-head"><h2 id="pair-title">Pair Your Phone</h2><button id="pair-close" aria-label="Close" title="Close">${ICON.close}</button></div>
          <ol>
            <li>Open <b>Ghost Remote</b> on your Android phone.</li>
            <li>Tap <b>Scan QR Code</b> and point the camera here.</li>
            <li>Keep the phone on the same Wi-Fi as this PC.</li>
          </ol>
          <p class="pair-addr" id="pair-addr"></p>
        </div>
      </div>
    </div>
    <button class="side-arrow left" id="side-prev" title="Back one line" aria-label="Back one line">${ICON.chevL}</button>
    <button class="side-arrow right" id="side-next" title="Forward one line" aria-label="Forward one line">${ICON.chevR}</button>
    <div id="toolbar" data-tauri-drag-region>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-play" title="Play or pause (Space)" aria-label="Play or pause">${ICON.play}</button>
        <span class="tb-label" id="tb-play-label" data-tauri-drag-region>Play</span>
      </div>
      <span class="sep" data-tauri-drag-region></span>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-prev" title="Back one line (Page Up)" aria-label="Back one line">${ICON.prev}</button>
        <span class="tb-label" data-tauri-drag-region>Previous</span>
      </div>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-next" title="Forward one line (Page Down)" aria-label="Forward one line">${ICON.next}</button>
        <span class="tb-label" data-tauri-drag-region>Next</span>
      </div>
      <span class="sep" data-tauri-drag-region></span>
      <div class="tb-item" data-tauri-drag-region>
        <div class="stepper" data-tauri-drag-region>
          <button id="tb-slower" class="sq" title="Slower (Down arrow)" aria-label="Slower">${ICON.minus}</button>
          <span class="speed" id="tb-speed" title="Speed" data-tauri-drag-region>22</span>
          <button id="tb-faster" class="sq" title="Faster (Up arrow)" aria-label="Faster">${ICON.plus}</button>
        </div>
        <span class="tb-label" data-tauri-drag-region>Speed</span>
      </div>
      <span class="sep" data-tauri-drag-region></span>
      <div class="tb-item mode-item" data-tauri-drag-region>
        <button id="tb-mode" class="select" title="Scroll mode (M)" aria-haspopup="menu" aria-expanded="false">${ICON.wave}<span id="tb-mode-text">Fixed Speed</span>${ICON.chevron}</button><span class="mic pill" id="tb-mic" hidden></span>
        <span class="tb-label" data-tauri-drag-region>Scrolling Mode</span>
        <div id="mode-menu" role="menu" hidden>
          ${(["manual", "voice", "follow"] as ScrollMode[]).map((m) => `<button role="menuitemradio" data-mode="${m}">${MODE_LABELS[m]}</button>`).join("")}
        </div>
      </div>
      <span class="sep" data-tauri-drag-region></span>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-through" class="toggle" role="switch" aria-checked="false" title="Clicks pass through to the app underneath">${ICON.cursor}<span class="knob" aria-hidden="true"><span></span></span></button>
        <span class="tb-label" data-tauri-drag-region>Click Through</span>
      </div>
      <span class="sep" data-tauri-drag-region></span>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-theme" title="Switch between dark and light" aria-label="Switch between dark and light">${ICON.moon}</button>
        <span class="tb-label" id="tb-theme-label" data-tauri-drag-region>Dark</span>
      </div>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-controls" title="Show or hide the main window" aria-label="Show or hide the main window">${ICON.eye}</button>
        <span class="tb-label" data-tauri-drag-region>Controls</span>
      </div>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-help" title="Shortcuts and gestures (Ctrl+/)" aria-label="Shortcuts and gestures">${ICON.help}</button>
        <span class="tb-label" data-tauri-drag-region>Help</span>
      </div>
      <span class="sep" data-tauri-drag-region></span>
      <div class="tb-item" data-tauri-drag-region>
        <button id="tb-hide" title="Hide the prompter" aria-label="Hide the prompter">${ICON.close}</button>
        <span class="tb-label" data-tauri-drag-region>Close</span>
      </div>
      <div id="drag-handle" data-tauri-drag-region title="Drag to move the prompter" aria-label="Drag to move the prompter">${"<i></i>".repeat(12)}</div>
    </div>
    ${["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((d) => `<div class="grip-r ${d}" data-dir="${d}"></div>`).join("")}
  </div>`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = $("root");
const stage = $("stage");
const content = $("content");
const guide = $("guide");
const countdownEl = $("countdown");
const emptyEl = $("empty");
const toastEl = $("toast");
const progressEl = $("progress");
const progressBar = $("progress-bar");
const timerEl = $("timer");
const toolbar = $("toolbar");

// ---------- State ----------
let settings: Settings = { ...DEFAULT_SETTINGS };
/** Hand gestures (set up near the end of this file; null until then). */
let gestureCtl: ReturnType<typeof initGestures> | null = null;
let scriptId: string | null = null;
let scriptBody = "";
let scriptImages: Record<string, ScriptImage> = {};
/** The picture the picture panel is open for. */
let editingImage: string | null = null;
let rendered: RenderedScript = { words: [], tokens: [], vocabulary: [], wordCount: 0 };
const tracker = new VoiceTracker();

let y = 0; // scroll offset in px
let velocity = 0; // px/s (voice-activated mode)
let maxY = 0;
let lineH = 64;
let guideY = 100;
let viewH = 300;
let wordCenters: number[] = [];
let readUpTo = -1; // words < readUpTo have the .read class

let playing = false;
let counting = 0;
let countdownTimer: number | undefined;
let elapsed = 0;
let tween: { from: number; to: number; start: number; dur: number } | null = null;
let followTarget: number | null = null;

let voiceLevel = 0;
let lastSpeechAt = 0;
let heard = "";
const voice = {
  running: false,
  recognizing: false,
  loading: false,
  device: "",
  error: "",
  key: "",
};
const spokenLog: { t: number; word: number }[] = [];

// ---------- Helpers ----------
let toastTimer: number | undefined;
function toast(msg: string, error = false, ms = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.toggle("error", error);
  toastEl.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("on"), ms);
}

function hexToRgba(hex: string, alpha: number) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(0,0,0,${alpha})`;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function patchSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  applySettings();
  emitTo("main", "gp:patch", patch).catch(() => {});
}

function pxPerSecond() {
  return linesPerSecond(settings.speed) * lineH;
}

// ---------- Layout ----------
function applySettings() {
  const s = settings;
  syncGestures();
  const r = document.documentElement.style;
  r.setProperty("--font", JSON.stringify(s.fontFamily));
  r.setProperty("--size", `${s.fontSize}px`);
  r.setProperty("--weight", String(s.fontWeight));
  r.setProperty("--lh", String(s.lineHeight));
  r.setProperty("--ls", `${s.letterSpacing}px`);
  r.setProperty("--ws", `${s.wordSpacing}px`);
  r.setProperty("--ps", `${s.paragraphSpacing}em`);
  r.setProperty("--align", s.textAlign);
  r.setProperty("--text", s.textColor);
  r.setProperty("--cue", s.cueColor);
  r.setProperty("--hl", s.highlightColor);
  r.setProperty("--guide", s.guideColor);
  r.setProperty("--read", String(s.readOpacity / 100));
  r.setProperty("--margin", `${s.marginX}%`);
  r.setProperty("--bg", hexToRgba(s.bgColor, s.bgOpacity / 100));
  r.setProperty("--outline", s.outlineColor);

  content.classList.toggle("upper", s.uppercase);
  content.classList.toggle("outline", s.textOutline);
  stage.classList.toggle("fade", s.fadeEdges);
  stage.style.transform = `scale(${s.mirrorH ? -1 : 1}, ${s.mirrorV ? -1 : 1})`;
  guide.className = s.guideEnabled ? `style-${s.guideStyle}` : "hidden";
  progressEl.classList.toggle("hidden", !s.showProgress);
  timerEl.classList.toggle("hidden", !s.showTimer);

  root.dataset.theme = s.prompterTheme;
  $("tb-theme").innerHTML = s.prompterTheme === "dark" ? ICON.moon : ICON.sun;
  $("tb-theme-label").textContent = s.prompterTheme === "dark" ? "Dark" : "Light";
  $("tb-theme").title = `Switch to ${s.prompterTheme === "dark" ? "light" : "dark"} mode`;
  $("tb-speed").textContent = String(s.speed);
  $("tb-mode-text").textContent = MODE_LABELS[s.mode];
  document.querySelectorAll<HTMLElement>("#mode-menu button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === s.mode)));
  const order: ScrollMode[] = ["manual", "voice", "follow"];
  const next = order[(order.indexOf(s.mode) + 1) % order.length];
  $("tb-mode").title = `Scroll mode: ${MODE_LABELS[s.mode]}. Click to switch to ${MODE_LABELS[next]} (M)`;
  // Tooltips name the current hotkeys, so they stay right after you change them.
  const showKeys = (k: string) => k.replace(/\+/g, " + ");
  const ctKeys = s.hotkeys["toggle-click-through"];
  const hideKeys = s.hotkeys["toggle-prompter"];
  $("tb-through").title = `Clicks pass through to the app underneath${ctKeys ? ` (${showKeys(ctKeys)})` : ""}`;
  $("tb-hide").title = hideKeys ? `Hide the prompter (${showKeys(hideKeys)} brings it back)` : "Hide the prompter (Show Prompter in the main window brings it back)";
  const chip = $("ct-chip");
  chip.hidden = !s.clickThrough;
  chip.textContent = ctKeys ? `Click Through · ${ctKeys}` : "Click Through · Tray Menu";
  $("tb-through").classList.toggle("active", s.clickThrough);
  $("tb-through").setAttribute("aria-checked", String(s.clickThrough));
  root.classList.toggle("click-through", s.clickThrough);
  // Clicks go to the app underneath now, so the panel couldn't be used.
  if (s.clickThrough) closeImagePanel();

  win.setAlwaysOnTop(s.alwaysOnTop).catch(() => {});
  win.setIgnoreCursorEvents(s.clickThrough).catch(() => {});

  relayout();
  syncVoice();
}

function relayout() {
  viewH = stage.clientHeight || window.innerHeight;
  // Measure the real line height in px for the current font settings.
  lineH = settings.fontSize * settings.lineHeight;
  guideY = Math.round((viewH * settings.guidePosition) / 100);
  const r = document.documentElement.style;
  r.setProperty("--guide-y", `${guideY}px`);
  r.setProperty("--line-px", `${lineH}px`);
  r.setProperty("--pad-top", `${Math.max(0, guideY - lineH / 2)}px`);
  r.setProperty("--pad-bottom", `${Math.max(0, viewH - guideY - lineH / 2)}px`);

  const oldMax = maxY;
  const frac = oldMax > 0 ? y / oldMax : 0;
  maxY = Math.max(0, content.scrollHeight - viewH);
  wordCenters = rendered.words.map((w) => w.offsetTop + w.offsetHeight / 2);
  if (oldMax > 0 && settings.mode !== "follow") y = frac * maxY;
  if (settings.mode === "follow") followTarget = targetForWord(tracker.currentWord());
  y = clamp(y);
  draw();
}

function clamp(v: number) {
  return Math.min(maxY, Math.max(0, v));
}

/** Index of the word whose line is at the reading guide. */
function wordAtGuide(): number {
  const at = y + guideY;
  let lo = 0;
  let hi = wordCenters.length - 1;
  if (hi < 0) return -1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (wordCenters[mid] < at - lineH / 2) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function targetForWord(word: number): number | null {
  if (word < 0) return 0;
  const el = rendered.words[word];
  if (!el) return null;
  // Ease towards the next line as you get through the current one.
  const width = content.clientWidth || 1;
  const across = Math.min(1, Math.max(0, (el.offsetLeft + el.offsetWidth) / width));
  return clamp(el.offsetTop + el.offsetHeight / 2 - guideY + across * lineH * 0.45);
}

function markRead(upTo: number) {
  if (upTo === readUpTo) return;
  const words = rendered.words;
  if (upTo > readUpTo) for (let i = Math.max(0, readUpTo); i < upTo && i < words.length; i++) words[i].classList.add("read");
  else for (let i = Math.max(0, upTo); i < readUpTo && i < words.length; i++) words[i].classList.remove("read");
  readUpTo = upTo;
}

function draw() {
  content.style.transform = `translate3d(0, ${-y}px, 0)`;
  progressBar.style.width = `${maxY > 0 ? (y / maxY) * 100 : 0}%`;
  if (settings.mode === "follow") markRead(tracker.currentWord() + 1);
  else markRead(wordAtGuide());
}

// ---------- Script ----------
function setScript(id: string | null, body: string, images: Record<string, ScriptImage> = {}) {
  const sameScript = id === scriptId;
  const keepWord = sameScript ? Math.max(0, wordAtGuide()) : 0;
  scriptId = id;
  scriptBody = body;
  scriptImages = images;
  readUpTo = -1;
  rendered = renderScript(body, content, { image: renderPicture });
  if (editingImage && (!sameScript || !scriptImages[editingImage])) closeImagePanel();
  else if (editingImage) markEditing();
  emptyEl.classList.toggle("on", rendered.wordCount === 0 && !content.querySelector(".img-block"));
  tracker.setTokens(rendered.tokens, sameScript ? keepWord : undefined);
  if (!sameScript) {
    y = 0;
    elapsed = 0;
    stop();
  }
  relayout();
  if (sameScript && settings.mode !== "follow") {
    const c = wordCenters[keepWord];
    if (c !== undefined) y = clamp(c - guideY);
  }
  syncVoice();
  draw();
}

// ---------- Pictures ----------
function renderPicture(id: string, block: HTMLElement) {
  const frame = fillPicture(block, scriptImages[id]);
  if (!frame) return;
  const edit = document.createElement("button");
  edit.className = "img-edit";
  edit.title = "Size, place and fade this picture";
  edit.setAttribute("aria-label", "Edit picture");
  edit.innerHTML = ICON.pencil;
  edit.onclick = (ev) => {
    ev.stopPropagation();
    openImagePanel(id);
  };
  frame.appendChild(edit);
}
const imagePanel = $("img-panel");
function markEditing() {
  content.querySelectorAll(".img-frame.editing").forEach((f) => f.classList.remove("editing"));
  if (editingImage) content.querySelector(`.img-block[data-img="${editingImage}"] .img-frame`)?.classList.add("editing");
}
function syncImagePanel() {
  const img = editingImage ? scriptImages[editingImage] : undefined;
  if (!img) return;
  $<HTMLInputElement>("ip-size").value = String(img.width);
  $("ip-size-val").textContent = `${img.width}%`;
  const fade = 100 - img.opacity;
  $<HTMLInputElement>("ip-fade").value = String(fade);
  $("ip-fade-val").textContent = `${fade}%`;
  imagePanel.querySelectorAll<HTMLButtonElement>("[data-align]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.align === img.align)));
}
function openImagePanel(id: string) {
  if (!scriptImages[id]) return;
  closeHelp();
  editingImage = id;
  syncImagePanel();
  markEditing();
  imagePanel.hidden = false;
  $("ip-size").focus();
}
function closeImagePanel() {
  editingImage = null;
  imagePanel.hidden = true;
  markEditing();
}
/** Applies a change on screen at once and sends it to the controls window to save. */
function updateImage(patch: Partial<ScriptImage>) {
  const id = editingImage;
  if (!id || !scriptId || !scriptImages[id]) return;
  const image = { ...scriptImages[id], ...patch };
  scriptImages = { ...scriptImages, [id]: image };
  content.querySelectorAll<HTMLElement>(`.img-block[data-img="${id}"]`).forEach((b) => stylePicture(b, image));
  syncImagePanel();
  emitTo("main", "gp:image-patch", { scriptId, id, image }).catch(() => {});
}
$("ip-size").oninput = (e) => updateImage({ width: Number((e.target as HTMLInputElement).value) });
$("ip-fade").oninput = (e) => updateImage({ opacity: 100 - Number((e.target as HTMLInputElement).value) });
imagePanel.querySelectorAll<HTMLButtonElement>("[data-align]").forEach((b) => (b.onclick = () => updateImage({ align: b.dataset.align as ScriptImage["align"] })));
$("ip-close").onclick = () => closeImagePanel();
$("ip-remove").onclick = () => {
  if (editingImage && scriptId) emitTo("main", "gp:image-remove", { scriptId, id: editingImage }).catch(() => {});
  closeImagePanel();
};

// ---------- Playback ----------
function play() {
  if (playing || counting) return;
  if (rendered.wordCount === 0) {
    toast("Add a script in the controls window first.");
    return;
  }
  if (y >= maxY - 1 && settings.mode !== "follow") {
    y = 0;
    tracker.setCursorToWord(0);
  }
  if (settings.mode === "follow") tracker.setCursorToWord(Math.max(0, wordAtGuide()));
  const secs = Math.round(settings.countdown);
  if (secs > 0) {
    counting = secs;
    countdownEl.textContent = String(counting);
    countdownEl.classList.add("on");
    clearInterval(countdownTimer);
    countdownTimer = window.setInterval(() => {
      counting--;
      if (counting <= 0) {
        clearInterval(countdownTimer);
        countdownEl.classList.remove("on");
        startPlaying();
      } else {
        countdownEl.textContent = String(counting);
      }
      sendStatus();
    }, 1000);
  } else {
    startPlaying();
  }
  syncVoice();
  sendStatus();
}

function startPlaying() {
  if (tipShowing) dismissTip();
  counting = 0;
  playing = true;
  velocity = 0;
  if (settings.mode === "follow") followTarget = y;
  $("tb-play").innerHTML = ICON.pause;
  $("tb-play-label").textContent = "Pause";
  sendStatus();
}

function stop() {
  playing = false;
  counting = 0;
  clearInterval(countdownTimer);
  countdownEl.classList.remove("on");
  $("tb-play").innerHTML = ICON.play;
  $("tb-play-label").textContent = "Play";
  syncVoice();
  sendStatus();
}

function togglePlay() {
  if (playing || counting) stop();
  else play();
}

function nudge(lines: number) {
  const from = y;
  const to = clamp(y + lines * lineH);
  if (settings.mode === "follow") {
    // Move the voice position to whatever word lands on the guide.
    y = to;
    tracker.setCursorToWord(Math.max(0, wordAtGuide()));
    followTarget = to;
    y = from;
  }
  tween = { from, to, start: performance.now(), dur: 220 };
}

function rewind() {
  stop();
  tween = { from: y, to: 0, start: performance.now(), dur: 350 };
  tracker.setCursorToWord(0);
  tracker.cursor = -1;
  followTarget = 0;
  elapsed = 0;
  spokenLog.length = 0;
}

function seek(fraction: number) {
  y = clamp(fraction * maxY);
  tween = null;
  tracker.setCursorToWord(Math.max(0, wordAtGuide()));
  if (fraction <= 0) tracker.cursor = -1;
  followTarget = settings.mode === "follow" ? targetForWord(tracker.currentWord()) : null;
  draw();
  sendStatus();
}

function setMode(mode: ScrollMode) {
  if (mode === settings.mode) return;
  if (mode === "follow") {
    tracker.setCursorToWord(Math.max(0, wordAtGuide()));
    followTarget = y;
  }
  velocity = 0;
  patchSettings({ mode });
  toast(MODE_LABELS[mode]);
}

function changeSpeed(delta: number) {
  const speed = Math.min(100, Math.max(1, settings.speed + delta));
  patchSettings({ speed });
}

function runAction(a: Action | string) {
  switch (a) {
    case "play-pause": togglePlay(); break;
    case "speed-up": changeSpeed(+1); break;
    case "speed-down": changeSpeed(-1); break;
    case "back": nudge(-1); break;
    case "forward": nudge(+1); break;
    case "rewind": rewind(); break;
    case "cycle-mode": {
      const order: ScrollMode[] = ["manual", "voice", "follow"];
      setMode(order[(order.indexOf(settings.mode) + 1) % order.length]);
      break;
    }
    case "toggle-click-through": {
      const on = !settings.clickThrough;
      patchSettings({ clickThrough: on });
      const k = settings.hotkeys["toggle-click-through"];
      if (on) {
        // The toolbar can't be clicked any more, so get it out of the way of the badge.
        hideToolbar();
      }
      toast(on
        ? `Click-through on: clicks go to the app underneath. ${k ? `Press ${k.replace(/\+/g, " + ")}` : "Use the tray icon"} to turn it off.`
        : "Click-through off", false, on ? 5000 : 2600);
      break;
    }
    case "click-through-off": {
      if (settings.clickThrough) {
        patchSettings({ clickThrough: false });
        toast("Click-through off");
      }
      break;
    }
  }
  sendStatus();
}

// ---------- Animation loop ----------
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const speaking = now - lastSpeechAt < settings.silenceHold;

  if (tween) {
    const t = reducedMotion.matches ? 1 : Math.min(1, (now - tween.start) / tween.dur);
    const e = 1 - Math.pow(1 - t, 3);
    y = tween.from + (tween.to - tween.from) * e;
    if (t >= 1) tween = null;
  } else if (playing) {
    if (settings.mode === "manual") {
      y += pxPerSecond() * dt;
    } else if (settings.mode === "voice") {
      const target = speaking ? pxPerSecond() : 0;
      // Speed up quickly when you start talking, slow down gently when you stop.
      const tau = target > velocity ? 0.18 : 0.35;
      velocity += (target - velocity) * (1 - Math.exp(-dt / tau));
      y += velocity * dt;
    } else if (settings.mode === "follow" && followTarget !== null) {
      const tau = 0.15 + settings.followSmoothing * 0.07;
      y += (followTarget - y) * (1 - Math.exp(-dt / tau));
    }
    elapsed += dt;
  }

  const clamped = clamp(y);
  if (playing && settings.mode !== "follow" && y >= maxY && maxY > 0) {
    y = maxY;
    stop();
    toast("End of script");
  }
  y = clamped;
  draw();

  const mic = $("tb-mic");
  const micState = voice.running ? (speaking && voiceLevel > 0 ? "live" : "idle") : "";
  if (mic.dataset.state !== micState) {
    mic.dataset.state = micState;
    mic.hidden = !micState;
    mic.textContent = micState === "live" ? "Speaking" : "Listening";
    mic.classList.toggle("good", micState === "live");
    mic.title = micState === "live" ? "Microphone: hearing you" : micState === "idle" ? "Microphone on, no speech right now" : "Microphone off (fixed speed mode)";
  }

  if (now - lastTimerDraw > 250) drawTimer(now);
  requestAnimationFrame(frame);
}
let lastTimerDraw = 0;

function fmt(sec: number) {
  if (!Number.isFinite(sec)) return "--:--";
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function measuredWpm(now: number): number {
  while (spokenLog.length && now - spokenLog[0].t > 20000) spokenLog.shift();
  if (spokenLog.length < 2) return 0;
  const a = spokenLog[0];
  const b = spokenLog[spokenLog.length - 1];
  const mins = (b.t - a.t) / 60000;
  return mins > 0.05 ? Math.max(0, (b.word - a.word) / mins) : 0;
}

function estimate(now: number) {
  const totalLines = maxY > 0 ? (maxY + lineH) / lineH : 1;
  const wordsPerLine = rendered.wordCount / Math.max(1, totalLines);
  let wpm = linesPerSecond(settings.speed) * wordsPerLine * 60;
  if (settings.mode === "follow") wpm = measuredWpm(now) || wpm;
  const wordsLeft = Math.max(0, rendered.wordCount - Math.max(0, settings.mode === "follow" ? tracker.currentWord() : wordAtGuide()));
  const remaining = settings.mode === "follow" ? (wpm > 0 ? (wordsLeft / wpm) * 60 : NaN) : (maxY - y) / pxPerSecond();
  return { wpm, remaining };
}

function drawTimer(now: number) {
  lastTimerDraw = now;
  const { remaining } = estimate(now);
  $("timer-text").textContent = `${fmt(elapsed)}  /  ${fmt(elapsed + remaining)}`;
}

// ---------- Status for the controls window ----------
let visible = true;
function sendStatus() {
  const now = performance.now();
  const { wpm, remaining } = estimate(now);
  const status: PrompterStatus = {
    playing,
    counting,
    mode: settings.mode,
    speed: settings.speed,
    progress: maxY > 0 ? y / maxY : 0,
    elapsed,
    remaining: Number.isFinite(remaining) ? remaining : -1,
    wpm: Math.round(wpm),
    voice: {
      running: voice.running,
      recognizing: voice.recognizing,
      speaking: now - lastSpeechAt < settings.silenceHold,
      heard,
      device: voice.device,
      error: voice.error,
      loading: voice.loading,
    },
    clickThrough: settings.clickThrough,
    visible,
    rid: lastRid,
  };
  emitTo("main", "gp:status", status).catch(() => {});
}
setInterval(async () => {
  const nowVisible = await win.isVisible().catch(() => true);
  if (nowVisible !== visible) {
    visible = nowVisible;
    if (visible) maybeShowTip();
    if (!visible) stop();
    syncVoice(); // release the microphone while hidden
    syncGestures(); // and the camera
  }
  checkStuckHidden();
  sendStatus();
}, 400);

// Some apps (Windows Photos, for one) opening or closing over the prompter can leave the
// WebView thinking it's covered, so it stops drawing while the window is still up.
// If the page is told it's hidden while the window is showing, wake it back up.
let lastWake = 0;
async function checkStuckHidden() {
  if (document.visibilityState !== "hidden" || !visible) return;
  if (Date.now() - lastWake < 2000) return;
  if (await win.isMinimized().catch(() => false)) return;
  lastWake = Date.now();
  invoke("wake_prompter").catch(() => {});
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") setTimeout(checkStuckHidden, 300);
});

// ---------- Voice ----------
let voiceTimer: number | undefined;
function syncVoice() {
  clearTimeout(voiceTimer);
  voiceTimer = window.setTimeout(applyVoice, 350);
}

async function applyVoice() {
  const wanted = settings.mode !== "manual" && visible && rendered.wordCount > 0;
  if (!wanted) {
    if (voice.running) {
      voice.running = false;
      voice.key = "";
      await invoke("voice_stop").catch(() => {});
    }
    return;
  }
  const recognize = settings.mode === "follow";
  const vocabulary = recognize && settings.restrictVocabulary ? rendered.vocabulary : null;
  const key = JSON.stringify([settings.micDevice, recognize, settings.modelPath, recognize ? scriptBody.length + ":" + rendered.vocabulary.join(" ").length : 0, settings.restrictVocabulary]);
  if (voice.running && voice.key === key) return;
  if (voice.loading) {
    syncVoice();
    return;
  }

  voice.loading = true;
  voice.error = "";
  if (recognize) toast("Starting voice tracking…", false, 1800);
  sendStatus();
  try {
    const info = await invoke<{ device: string; sampleRate: number; recognizing: boolean; vocabularySize: number; unknownWords: string[] }>(
      "voice_start",
      {
        config: {
          device: settings.micDevice || null,
          recognize,
          vocabulary,
          modelPath: settings.modelPath || null,
        },
      },
    );
    voice.running = true;
    voice.recognizing = info.recognizing;
    voice.device = info.device;
    voice.key = key;
    if (recognize) toast(`Listening on ${info.device}`, false, 2000);
  } catch (e) {
    voice.running = false;
    voice.key = "";
    voice.error = String(e);
    toast(String(e), true, 6000);
  } finally {
    voice.loading = false;
    sendStatus();
  }
}

function sensitivityThreshold() {
  // Sensitivity 0 -> needs a loud voice (level 0.75), 100 -> picks up a whisper (0.2).
  return 0.75 - (settings.voiceSensitivity / 100) * 0.55;
}

function onHeard(text: string, isFinal: boolean) {
  heard = text || heard;
  if (settings.mode !== "follow" || !playing) return;
  if (tracker.hear(text, isFinal)) {
    followTarget = targetForWord(tracker.currentWord());
    spokenLog.push({ t: performance.now(), word: tracker.currentWord() });
  }
  if (text) lastSpeechAt = performance.now();
}

// ---------- Events ----------
listen<{ level: number }>("gp:voice-level", (e) => {
  voiceLevel = e.payload.level;
  if (voiceLevel >= sensitivityThreshold()) lastSpeechAt = performance.now();
});
listen<{ text: string }>("gp:voice-partial", (e) => onHeard(e.payload.text, false));
listen<{ text: string }>("gp:voice-final", (e) => onHeard(e.payload.text, true));
listen<{ message: string }>("gp:voice-error", (e) => {
  voice.error = e.payload.message;
  toast(e.payload.message, true, 6000);
  sendStatus();
});

listen<Settings>("gp:settings", (e) => {
  const prevMode = settings.mode;
  settings = { ...DEFAULT_SETTINGS, ...e.payload };
  if (settings.mode !== prevMode) {
    velocity = 0;
    if (settings.mode === "follow") {
      tracker.setCursorToWord(Math.max(0, wordAtGuide()));
      followTarget = y;
    }
  }
  applySettings();
  // Hotkeys may have changed while the list was open.
  if (!$("help").hidden) renderHelp();
});
listen<ScriptPayload>("gp:script", (e) => {
  const { id, body, images = {} } = e.payload;
  if (id !== scriptId || body !== scriptBody || JSON.stringify(images) !== JSON.stringify(scriptImages)) setScript(id, body, images);
});
/** Id of the last phone remote command carried out, sent back in the status so the phone can time it. */
let lastRid = 0;
listen<PrompterCommand & { rid?: number }>("gp:cmd", (e) => {
  const c = e.payload;
  if (typeof c.rid === "number") lastRid = c.rid;
  if (c.type === "play") play();
  else if (c.type === "pause") stop();
  else if (c.type === "seek") seek(c.fraction);
  else if (c.type === "set-mode") setMode(c.mode);
  else if (c.type === "set-speed") patchSettings({ speed: Math.min(100, Math.max(1, Math.round(c.speed))) });
  else if (c.type === "set-click-through") {
    if (c.on !== settings.clickThrough) runAction("toggle-click-through");
  } else if (c.type !== "status") runAction(c.type);
  sendStatus();
});
listen<string>("gp:hotkey", (e) => runAction(e.payload));

// ---------- Phone Remote ----------
let remotePhones: string[] = [];
function closePair() {
  $("pair").hidden = true;
}
listen<RemoteInfo>("gp:remote-pair", (e) => {
  const r = e.payload;
  if (!r.running || !r.qrSvg) return;
  $("pair-qr").innerHTML = r.qrSvg;
  $("pair-addr").textContent = r.addresses.length
    ? `This PC: ${r.addresses[0]}:${r.port}`
    : "This PC doesn't seem to be on a network. Connect it to Wi-Fi first.";
  closeHelp();
  $("pair").hidden = false;
  $("pair-close").focus();
});
listen<RemoteInfo>("gp:remote-state", (e) => {
  const r = e.payload;
  const added = r.phones.filter((p) => !remotePhones.includes(p));
  const gone = remotePhones.length > r.phones.length;
  remotePhones = r.phones;
  if (!r.running) closePair();
  if (added.length) {
    closePair();
    toast(`${added[0]} connected as a remote`);
  } else if (gone && r.running) {
    toast("Phone remote disconnected");
  }
});
$("pair-close").onclick = () => closePair();
$("pair").addEventListener("mousedown", (ev) => {
  if (ev.target === ev.currentTarget) closePair();
});

// Toolbar
$("tb-play").onclick = () => togglePlay();
$("tb-prev").onclick = () => runAction("back");
$("tb-next").onclick = () => runAction("forward");
$("side-prev").onclick = () => runAction("back");
$("side-next").onclick = () => runAction("forward");
$("tb-theme").onclick = () => {
  const next = settings.prompterTheme === "dark" ? "light" : "dark";
  patchSettings({ prompterTheme: next, ...PROMPTER_PALETTES[next] });
  toast(next === "dark" ? "Dark prompter" : "Light prompter");
};

// Scrolling mode picker: a small menu under the toolbar.
const modeMenu = $("mode-menu");
function closeModeMenu() {
  modeMenu.hidden = true;
  $("tb-mode").setAttribute("aria-expanded", "false");
}
$("tb-mode").onclick = (e) => {
  e.stopPropagation();
  modeMenu.hidden = !modeMenu.hidden;
  $("tb-mode").setAttribute("aria-expanded", String(!modeMenu.hidden));
};
modeMenu.querySelectorAll<HTMLElement>("button").forEach((b) => {
  b.onclick = (e) => {
    e.stopPropagation();
    setMode(b.dataset.mode as ScrollMode);
    sendStatus();
    closeModeMenu();
  };
});
document.addEventListener("click", closeModeMenu);
$("tb-slower").onclick = () => changeSpeed(-1);
$("tb-faster").onclick = () => changeSpeed(+1);
$("tb-through").onclick = () => runAction("toggle-click-through");
$("tb-controls").onclick = () => invoke("run_action", { action: "toggle-controls" });
$("tb-hide").onclick = () => {
  emitTo("main", "gp:prompter-hidden", null).catch(() => {});
  win.hide();
};
$("tb-help").onclick = () => openHelp();
$("help-close").onclick = () => closeHelp();
$("help").addEventListener("mousedown", (ev) => {
  if (ev.target === ev.currentTarget) closeHelp();
});
$("tip-ok").onclick = () => dismissTip();

function renderHelp() {
  const body = $("help-body");
  body.textContent = "";
  body.appendChild(renderSections(shortcutSections(settings, [], { editor: false })));
}
function openHelp() {
  renderHelp();
  $("help").hidden = false;
  $("help-close").focus();
}
function closeHelp() {
  $("help").hidden = true;
}

// ---------- First-run tips ----------
// Three short tips, one after another, each pointing at what it's about:
// moving the prompter, Click Through, and the reading guide. The last two offer a Settings button.
interface Tip {
  html: () => string;
  /** What the tip points at and highlights. Not on screen: the tip is skipped. */
  target: () => HTMLElement | null;
  /** The Settings tab with this feature's options. */
  tab?: string;
  /** Outline the window edges and pulse the drag handle. */
  teach?: boolean;
}
const onScreen = (el: HTMLElement | null) => (el && el.getClientRects().length ? el : null);
const TIPS: Tip[] = [
  {
    html: () =>
      "<p><b>Drag the dotted handle</b> on the toolbar to move the prompter. <b>Drag any edge</b> to resize it.</p>" +
      "<p>Press <b>?</b> on the bar for every shortcut. Hold Alt and drag to move it from anywhere.</p>",
    target: () => onScreen($("drag-handle")),
    teach: true,
  },
  {
    html: () => {
      const k = settings.hotkeys["toggle-click-through"];
      return "<p><b>Click Through</b> lets your clicks go to the slides behind the prompter." +
        (k ? ` Turn it off from any app with <b>${k.replace(/\+/g, " + ")}</b>.` : "") + "</p>" +
        "<p>Change it in <b>Settings</b> under Window, and its hotkey under Hotkeys.</p>";
    },
    target: () => onScreen($("tb-through")),
    tab: "window",
  },
  {
    html: () =>
      "<p>The blue <b>reading guide</b> marks the line to read. Keep your eyes there and the words come to you.</p>" +
      "<p>Change its style, colour and height in <b>Settings</b> under Colours.</p>",
    target: () => {
      if (!settings.guideEnabled) return null;
      return settings.guideStyle === "arrows" ? onScreen(document.querySelector<HTMLElement>("#guide .arrow.right")) : onScreen($("guide"));
    },
    tab: "look",
  },
];
let tipShowing = false;
let tipIndex = 0;
let tipTarget: HTMLElement | null = null;

function maybeShowTip() {
  if (tipShowing || !visible || rendered.wordCount === 0 || settings.clickThrough || playing || counting) return;
  // Keep the toolbar up so its buttons can be measured and pointed at.
  toolbar.classList.add("on");
  let i = settings.prompterTipsSeen;
  // Skip tips whose target isn't showing (say the reading guide is off, or the toolbar is too narrow).
  while (i < TIPS.length && !TIPS[i].target()) i++;
  if (i !== settings.prompterTipsSeen) patchSettings({ prompterTipsSeen: i });
  if (i >= TIPS.length) return;
  const tip = TIPS[i];
  tipShowing = true;
  tipIndex = i;
  tipTarget = tip.target();
  $("tip-count").textContent = `Tip ${i + 1} Of ${TIPS.length}`;
  $("tip-body").innerHTML = tip.html();
  $("tip-settings").hidden = !tip.tab;
  root.classList.toggle("teaching", !!tip.teach);
  (tipTarget?.closest("#guide") ?? tipTarget)?.classList.add("tip-focus");
  $("tip").hidden = false;
  placeTip();
}

/** Keep the tip reachable even when the user resizes the overlay mid-tour. */
function placeTip() {
  if (!tipShowing || !tipTarget) return;
  const tipEl = $("tip");
  const r = tipTarget.getBoundingClientRect();
  const w = tipEl.offsetWidth;
  const h = tipEl.offsetHeight;
  const centre = r.left + r.width / 2;
  const left = Math.max(12, Math.min(innerWidth - w - 12, centre - w / 2));
  const below = r.bottom + 12 + h < innerHeight - 8;
  tipEl.style.left = `${left}px`;
  tipEl.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, below ? r.bottom + 12 : r.top - 12 - h))}px`;
}
addEventListener("resize", placeTip);

function dismissTip() {
  if (!tipShowing) return;
  tipShowing = false;
  $("tip").hidden = true;
  root.classList.remove("teaching");
  document.querySelectorAll(".tip-focus").forEach((el) => el.classList.remove("tip-focus"));
  tipTarget = null;
  patchSettings({ prompterTipsSeen: tipIndex + 1 });
  showToolbar();
  // The next tip follows shortly, unless the script has started.
  setTimeout(maybeShowTip, reducedMotion.matches ? 0 : 350);
}
$("tip-settings").onclick = () => {
  const tab = TIPS[tipIndex]?.tab;
  if (tab) emitTo("main", "gp:open-settings", tab).catch(() => {});
  dismissTip();
};

listen("gp:main-to-tray", () => {
  const k = settings.hotkeys["toggle-controls"];
  toast(`The main window is in the tray, near the clock. ${k ? `${k.replace(/\+/g, " + ")} brings it back.` : "Click the ghost there to bring it back."}`, false, 4500);
});

// Toolbar shows while the mouse is over the window
let hideToolbarTimer: number | undefined;
function hideToolbar() {
  toolbar.classList.remove("on");
  root.classList.remove("hovered");
  closeModeMenu();
}
function showToolbar() {
  if (settings.clickThrough || tipShowing) return;
  toolbar.classList.add("on");
  root.classList.add("hovered");
  clearTimeout(hideToolbarTimer);
  hideToolbarTimer = window.setTimeout(() => {
    if (!toolbar.matches(":hover") && modeMenu.hidden) hideToolbar();
  }, 2200);
}
document.addEventListener("mousemove", showToolbar);
document.addEventListener("mouseleave", () => {
  if (tipShowing) return;
  hideToolbar();
});

// Resize from the edges (the window has no frame)
const DIRS: Record<string, ResizeDirection> = {
  n: "North", s: "South", e: "East", w: "West",
  ne: "NorthEast", nw: "NorthWest", se: "SouthEast", sw: "SouthWest",
};
document.querySelectorAll<HTMLElement>(".grip-r").forEach((g) => {
  g.addEventListener("mousedown", (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    win.startResizeDragging(DIRS[g.dataset.dir!]).catch(() => {});
  });
});

// Drag the window by holding Alt anywhere, or by the toolbar
stage.addEventListener("mousedown", (ev) => {
  if (ev.button === 0 && ev.altKey) {
    ev.preventDefault();
    win.startDragging().catch(() => {});
  }
});

// Mouse wheel scrolls the script by hand
let wheelTimer: number | undefined;
stage.addEventListener(
  "wheel",
  (ev) => {
    ev.preventDefault();
    tween = null;
    const dir = settings.mirrorV ? -1 : 1;
    y = clamp(y + ev.deltaY * 0.6 * dir);
    if (settings.mode === "follow") followTarget = y;
    clearTimeout(wheelTimer);
    wheelTimer = window.setTimeout(() => {
      if (settings.mode === "follow") {
        tracker.setCursorToWord(Math.max(0, wordAtGuide()));
        followTarget = y;
      }
    }, 250);
    draw();
  },
  { passive: false },
);

// Double-click a word to jump there
content.addEventListener("dblclick", (ev) => {
  const w = (ev.target as HTMLElement).closest<HTMLElement>(".w");
  if (!w) return;
  const i = Number(w.dataset.i);
  const c = wordCenters[i];
  if (c === undefined) return;
  tween = { from: y, to: clamp(c - guideY), start: performance.now(), dur: 300 };
  tracker.setCursorToWord(i);
  followTarget = clamp(c - guideY);
});

// Keyboard (when the prompter itself has focus)
window.addEventListener("keydown", (ev) => {
  const k = ev.key;
  // Keys in the picture panel move its sliders, not the script.
  if ((ev.target as HTMLElement).closest?.("#img-panel")) {
    if (k === "Escape") { ev.preventDefault(); closeImagePanel(); }
    return;
  }
  if (!$("help").hidden) {
    if (k === "Escape" || k === "?") { ev.preventDefault(); closeHelp(); }
    return;
  }
  if (!$("pair").hidden && k === "Escape") { ev.preventDefault(); closePair(); return; }
  if (!imagePanel.hidden && k === "Escape") { ev.preventDefault(); closeImagePanel(); return; }
  if (k === "Tab" && $("pair").hidden) showToolbar();
  if (k === " " && ev.target instanceof HTMLButtonElement && ev.target.matches(":focus-visible")) return;
  if ((ev.ctrlKey && (k === "/" || ev.code === "Slash")) || k === "?") { ev.preventDefault(); openHelp(); return; }
  if (k === " ") { ev.preventDefault(); if (tipShowing) dismissTip(); togglePlay(); }
  else if (k === "ArrowUp" || k === "+" || k === "=") changeSpeed(+1);
  else if (k === "ArrowDown" || k === "-") changeSpeed(-1);
  else if (k === "PageUp" || k === "ArrowLeft") nudge(-1);
  else if (k === "PageDown" || k === "ArrowRight") nudge(+1);
  else if (k === "Home") rewind();
  else if (k === "End") seek(1);
  else if (k === "Escape") stop();
  else if (k.toLowerCase() === "m") runAction("cycle-mode");
  else return;
  sendStatus();
});

window.addEventListener("resize", () => relayout());
new ResizeObserver(() => relayout()).observe(content);

// ---------- Start ----------
async function init() {
  try {
    const raw = await invoke<string | null>("load_data");
    if (raw) {
      const data = normalizeData(JSON.parse(raw), () => ({ version: DATA_VERSION, settings: { ...DEFAULT_SETTINGS }, scripts: [], activeScriptId: null }));
      settings = data.settings;
      const s = data.scripts.find((x) => x.id === data.activeScriptId);
      applySettings();
      setScript(s?.id ?? null, s?.body ?? "", s?.images ?? {});
    } else {
      applySettings();
      setScript(null, "");
    }
  } catch {
    applySettings();
  }
  // Ask the controls window for the latest (possibly unsaved) state.
  emitTo("main", "gp:prompter-ready", null).catch(() => {});
  visible = await win.isVisible().catch(() => true);
  maybeShowTip();
  requestAnimationFrame(frame);
}

// ---------- Hand gestures ----------
const GESTURE_TEXT: Record<GestureState, string> = {
  off: "",
  starting: "Starting Camera…",
  on: "Gestures On",
  busy: "Camera Busy",
  denied: "Camera Blocked",
  "no-camera": "No Camera",
  error: "Gestures Off",
};
let flashTimer: number | undefined;
gestureCtl = initGestures({
  action: (a) => runAction(a),
  flash: (text) => {
    const f = $("gesture-flash");
    f.textContent = text;
    f.classList.remove("on");
    void f.offsetWidth;
    f.classList.add("on");
    clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => f.classList.remove("on"), 900);
  },
  state: (s, detail) => {
    const badge = $("gesture-badge");
    badge.hidden = s === "off";
    badge.className = s;
    $("gesture-text").textContent = GESTURE_TEXT[s];
    badge.title = detail ?? "";
    if (detail && s !== "on" && s !== "starting") toast(detail, true, 6000);
    emitTo("main", "gp:gesture-state", { state: s, detail: detail ?? "" }).catch(() => {});
  },
  cameras: (list) => emitTo("main", "gp:gesture-cameras", list).catch(() => {}),
  grabbing: (kind) => {
    $("grab-frame").hidden = !kind;
    $("grab-frame").dataset.kind = kind ?? "";
  },
}, { box: $("gesture-view"), canvas: $<HTMLCanvasElement>("gesture-canvas"), label: $("gesture-status") });
/** Gestures run only while they're turned on and the prompter is showing, so the camera rests otherwise. */
function syncGestures() {
  const s = settings;
  gestureCtl?.apply({ enabled: s.gesturesEnabled && visible, camera: s.gestureCamera, resize: s.gestureResize, move: s.gestureMove, preview: s.gesturePreview });
}
listen("gp:gesture-retry", () => gestureCtl?.retry());
if (import.meta.env.DEV) (window as unknown as { __gestures: unknown }).__gestures = gestureCtl;
syncGestures();

document.fonts?.ready.then(() => relayout());
init();
