export type ScrollMode = "manual" | "voice" | "follow";

export const MODE_LABELS: Record<ScrollMode, string> = {
  manual: "Fixed Speed",
  voice: "Voice Activated",
  follow: "Follow My Voice",
};

export const MODE_HINTS: Record<ScrollMode, string> = {
  manual: "Scrolls at a steady speed you choose.",
  voice: "Scrolls at your speed while you talk, stops when you go quiet.",
  follow: "Listens to your words and keeps the line you're reading on the guide.",
};

export type Action =
  | "play-pause"
  | "speed-up"
  | "speed-down"
  | "back"
  | "forward"
  | "rewind"
  | "cycle-mode"
  | "toggle-click-through"
  | "toggle-prompter"
  | "toggle-controls"
  | "screenshot";

export const ACTION_LABELS: Record<Action, string> = {
  "play-pause": "Play / Pause",
  "speed-up": "Speed Up",
  "speed-down": "Slow Down",
  back: "Back One Line",
  forward: "Forward One Line",
  rewind: "Back To Start",
  "cycle-mode": "Switch Scroll Mode",
  "toggle-click-through": "Click Through On/Off",
  "toggle-prompter": "Show / Hide Prompter",
  "toggle-controls": "Show / Hide Controls",
  screenshot: "Screenshots On/Off",
};

export const DEFAULT_HOTKEYS: Record<Action, string> = {
  "play-pause": "Ctrl+Alt+Space",
  "speed-up": "Ctrl+Alt+Up",
  "speed-down": "Ctrl+Alt+Down",
  back: "Ctrl+Alt+PageUp",
  forward: "Ctrl+Alt+PageDown",
  rewind: "Ctrl+Alt+Home",
  "cycle-mode": "Ctrl+Alt+M",
  "toggle-click-through": "Ctrl+Alt+K",
  "toggle-prompter": "Ctrl+Alt+P",
  "toggle-controls": "Ctrl+Alt+O",
  screenshot: "Ctrl+Alt+S",
};

export type PrompterTheme = "dark" | "light";

/** Colours applied when the prompter's light/dark switch changes. Everything else stays as the person set it. */
export const PROMPTER_PALETTES: Record<PrompterTheme, { textColor: string; bgColor: string; cueColor: string; highlightColor: string; guideColor: string; outlineColor: string }> = {
  dark: { textColor: "#f6f7fc", bgColor: "#15181f", cueColor: "#a5c1ff", highlightColor: "#2f6fe8", guideColor: "#a5c1ff", outlineColor: "#000000" },
  light: { textColor: "#101a32", bgColor: "#ffffff", cueColor: "#204fda", highlightColor: "#204fda", guideColor: "#204fda", outlineColor: "#ffffff" },
};

export interface Settings {
  // Text
  fontFamily: string;
  fontSize: number; // px
  fontWeight: number;
  lineHeight: number; // multiple of font size
  letterSpacing: number; // px
  wordSpacing: number; // px
  paragraphSpacing: number; // em
  textAlign: "left" | "center" | "right" | "justify";
  uppercase: boolean;
  marginX: number; // % of width on each side
  textOutline: boolean;
  outlineColor: string;

  // Colours
  prompterTheme: PrompterTheme;
  textColor: string;
  bgColor: string;
  bgOpacity: number; // 0-100
  cueColor: string;
  highlightColor: string;
  readOpacity: number; // 0-100, how visible already-read text stays

  // Reading guide
  guideEnabled: boolean;
  guidePosition: number; // % from top
  guideStyle: "line" | "band" | "arrows";
  guideColor: string;
  fadeEdges: boolean;

  // Playback
  mode: ScrollMode;
  speed: number; // 1-100
  countdown: number; // seconds
  showProgress: boolean;
  showTimer: boolean;

  // Voice
  micDevice: string;
  voiceSensitivity: number; // 0-100, higher = picks up quieter speech
  silenceHold: number; // ms to keep scrolling after you stop talking
  restrictVocabulary: boolean;
  modelPath: string;
  followSmoothing: number; // 1-10

  // Window
  mirrorH: boolean;
  mirrorV: boolean;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  hidePrompterFromCapture: boolean;
  hideControlsFromCapture: boolean;
  /** Shows both windows to screenshots (and recordings), overriding the two hide settings. */
  allowScreenshots: boolean;
  /** Keep both windows off the taskbar so recordings can't show a taskbar button. */
  hideFromTaskbar: boolean;
  /** Phone Remote: lets the Ghost Remote Android app on the same Wi-Fi control the prompter. */
  remoteEnabled: boolean;
  /** Hand gestures: the prompter watches the webcam for gestures. The video stays on this PC. */
  gesturesEnabled: boolean;
  /** Camera for gestures, by its device id ("" is the first camera). */
  gestureCamera: string;
  /** Pinch with both hands and move them apart or together to resize the prompter. */
  gestureResize: boolean;
  /** Pinch and hold with one hand, then move it, to move the prompter. */
  gestureMove: boolean;
  /** Shows a small camera view with the tracked hand points on the prompter. */
  gesturePreview: boolean;

  // One-time tips (not shown in settings)
  /** How many of the prompter's first-run tips have been seen (moving it, Click Through, reading guide). */
  prompterTipsSeen: number;
  seenTrayTip: boolean;

  /** The Ollama model the assistant uses ("" picks one). */
  assistantModel: string;

  hotkeys: Record<Action, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  fontFamily: "DM Sans",
  fontSize: 44,
  fontWeight: 600,
  lineHeight: 1.45,
  letterSpacing: 0,
  wordSpacing: 0,
  paragraphSpacing: 0.9,
  textAlign: "left",
  uppercase: false,
  marginX: 6,
  textOutline: false,
  outlineColor: "#ffffff",

  // New installs start with the light prompter.
  prompterTheme: "light",
  textColor: "#101a32",
  bgColor: "#ffffff",
  bgOpacity: 50,
  cueColor: "#204fda",
  highlightColor: "#204fda",
  readOpacity: 45,

  guideEnabled: true,
  guidePosition: 30,
  guideStyle: "arrows",
  guideColor: "#204fda",
  fadeEdges: false,

  mode: "manual",
  speed: 22,
  countdown: 3,
  showProgress: true,
  showTimer: true,

  micDevice: "",
  voiceSensitivity: 55,
  silenceHold: 700,
  restrictVocabulary: true,
  modelPath: "",
  followSmoothing: 5,

  mirrorH: false,
  mirrorV: false,
  alwaysOnTop: true,
  clickThrough: false,
  hidePrompterFromCapture: true,
  hideControlsFromCapture: true,
  allowScreenshots: false,
  hideFromTaskbar: true,
  remoteEnabled: false,
  gesturesEnabled: false,
  gestureCamera: "",
  gestureResize: true,
  gestureMove: true,
  gesturePreview: false,

  prompterTipsSeen: 0,
  seenTrayTip: false,

  assistantModel: "",

  hotkeys: { ...DEFAULT_HOTKEYS },
};

export type ImageAlign = "left" | "center" | "right";

/** A picture or GIF in a script. The script's text holds `{image:id}` where it goes. */
export interface ScriptImage {
  /** File name in the app's images folder. */
  file: string;
  /** Width as a % of the text column, 10-100. */
  width: number;
  align: ImageAlign;
  /** 10-100. */
  opacity: number;
}

export const IMAGE_DEFAULTS: Omit<ScriptImage, "file"> = { width: 60, align: "center", opacity: 100 };

export interface Script {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  /** Pictures placed in the script, by id. */
  images?: Record<string, ScriptImage>;
}

/** What the controls window sends the prompter for the open script. */
export interface ScriptPayload {
  id: string | null;
  body: string;
  images: Record<string, ScriptImage>;
}

/** Version of the save file layout. Each step in `migrate` runs once, then the file is saved at this version. */
export const DATA_VERSION = 2;

export interface AppData {
  version: number;
  settings: Settings;
  scripts: Script[];
  activeScriptId: string | null;
}

// Colours that shipped as defaults in 1.0. A saved value that still equals one of these
// was never changed, so it moves to the night-sky palette.
const OLD_DEFAULT_COLORS: Partial<Record<keyof Settings, string>> = {
  textColor: "#ffffff",
  bgColor: "#0b0c10",
  cueColor: "#ffc857",
  highlightColor: "#6d5dfc",
  guideColor: "#ff4d6d",
};

function migrate(settings: Settings, raw: Record<string, unknown>, from: number) {
  const out = settings as unknown as Record<string, unknown>;
  if (from < 2) {
    for (const [key, oldValue] of Object.entries(OLD_DEFAULT_COLORS)) {
      // 1.x was always dark, so its old default colours become the dark palette's.
      if (String(out[key]).toLowerCase() === oldValue) out[key] = PROMPTER_PALETTES.dark[key as keyof (typeof PROMPTER_PALETTES)["dark"]];
    }
    // 1.x only had "show the prompter in the taskbar". It's replaced by one setting for both windows.
    delete out.showInTaskbar;
    out.hideFromTaskbar = raw.hideFromTaskbar ?? DEFAULT_SETTINGS.hideFromTaskbar;
  }
}

/** Fills in settings added in newer versions and runs one-time migrations, so old save files keep working. */
export function normalizeData(raw: unknown, fallback: () => AppData): AppData {
  if (!raw || typeof raw !== "object") return fallback();
  const d = raw as Partial<AppData>;
  const savedSettings = (d.settings ?? {}) as Partial<Settings>;
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...savedSettings,
    hotkeys: { ...DEFAULT_HOTKEYS, ...(savedSettings.hotkeys ?? {}) },
  };
  const from = typeof d.version === "number" ? d.version : 1;
  migrate(settings, savedSettings as Record<string, unknown>, from);
  // The prompter used to start dark. Saves from before the light/dark switch stay dark, matching their colours.
  if (Object.keys(savedSettings).length && savedSettings.prompterTheme === undefined) settings.prompterTheme = "dark";
  // Saves from before the outline colour setting: dark used a black outline, light a white one.
  if (savedSettings.outlineColor === undefined) settings.outlineColor = PROMPTER_PALETTES[settings.prompterTheme].outlineColor;
  // Before there were three prompter tips there was one, the moving tip. Seen it: carry on from the second.
  const rawSettings = savedSettings as Record<string, unknown>;
  if (rawSettings.prompterTipsSeen === undefined && rawSettings.seenPrompterTip === true) settings.prompterTipsSeen = 1;
  delete (settings as unknown as Record<string, unknown>).seenPrompterTip;
  const scripts = Array.isArray(d.scripts) ? d.scripts.filter((s) => s && typeof s.id === "string") : [];
  if (scripts.length === 0) return { ...fallback(), settings };
  const activeScriptId =
    d.activeScriptId && scripts.some((s) => s.id === d.activeScriptId) ? d.activeScriptId : scripts[0].id;
  return { version: DATA_VERSION, settings, scripts, activeScriptId };
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Speed setting -> lines per second. Speed 25 is about half a line per second. */
export function linesPerSecond(speed: number): number {
  return Math.max(0.01, speed) / 50;
}

/** A global hotkey Windows wouldn't register (usually because another app owns it). */
export interface HotkeyProblem {
  action: string;
  keys: string;
  message: string;
}

export interface PrompterStatus {
  playing: boolean;
  counting: number; // countdown seconds left, 0 if none
  mode: ScrollMode;
  speed: number;
  progress: number; // 0-1
  elapsed: number; // seconds
  remaining: number; // seconds, estimated
  wpm: number;
  voice: {
    running: boolean;
    recognizing: boolean;
    speaking: boolean;
    heard: string;
    device: string;
    error: string;
    loading: boolean;
  };
  clickThrough: boolean;
  visible: boolean;
  /** Id of the last phone remote command the prompter carried out (for measuring latency). */
  rid?: number;
}

/** Phone Remote server state, from the Rust side. */
export interface RemoteInfo {
  running: boolean;
  port: number;
  /** This PC's network addresses, best first. */
  addresses: string[];
  /** Pairing QR code as SVG markup, empty while off. */
  qrSvg: string;
  /** Names of the phones connected right now. */
  phones: string[];
  error: string | null;
}

export type PrompterCommand =
  | { type: Action }
  | { type: "play" }
  | { type: "pause" }
  | { type: "seek"; fraction: number }
  | { type: "set-mode"; mode: ScrollMode }
  | { type: "set-speed"; speed: number }
  | { type: "set-click-through"; on: boolean }
  /** Just send a fresh status (a phone remote connected). */
  | { type: "status" };
