// Dev-only harness for the prompter overlay. Not part of the app build.
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { WELCOME_SCRIPT } from "../src/shared/sample";
import logoUrl from "../src/assets/logo-256.png";

// ?picture=1 puts a picture after the first paragraph, to try the picture panel.
// ?gestures=1 turns hand gestures on (uses this computer's webcam).
const withPicture = new URLSearchParams(location.search).has("picture");
const withGestures = new URLSearchParams(location.search).has("gestures");
const paras = WELCOME_SCRIPT.split("\n\n");
const body = withPicture ? [paras[0], "{image:demo}", ...paras.slice(1)].join("\n\n") : WELCOME_SCRIPT;
const images = withPicture ? { demo: { file: "logo.png", width: 40, align: "center", opacity: 100 } } : undefined;
import { DEFAULT_SETTINGS } from "../src/shared/types";

mockWindows("prompter", "main");
mockIPC(
  async (cmd, args) => {
    if (cmd === "load_data") return JSON.stringify({ version: 1, settings: { ...DEFAULT_SETTINGS, gesturesEnabled: withGestures }, scripts: [{ id: "a", title: "Welcome", body, images, createdAt: 1, updatedAt: 1 }], activeScriptId: "a" });
    if (cmd === "image_read") return (await fetch(logoUrl)).arrayBuffer();
    if (cmd === "plugin:window|is_visible") return true;
    // A pretend 1600 × 900 prompter on a 1920 × 1040 work area, so gesture resizing and moving can be tried.
    if (cmd === "plugin:window|outer_size") return { width: 1600, height: 900 };
    if (cmd === "plugin:window|outer_position") return { x: 160, y: 70 };
    if (cmd === "plugin:window|current_monitor") return { name: "Preview", size: { width: 1920, height: 1080 }, position: { x: 0, y: 0 }, workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } }, scaleFactor: 1 };
    if (cmd === "plugin:window|set_size" || cmd === "plugin:window|set_position") { (window as any).__placed = [...((window as any).__placed ?? []), { cmd, args }]; return null; }
    if (cmd === "voice_start") return { device: "Preview microphone", sampleRate: 48000, recognizing: false, vocabularySize: 0, unknownWords: [] };
    return null;
  },
  { shouldMockEvents: true },
);
await import("../src/prompter/main.ts");
