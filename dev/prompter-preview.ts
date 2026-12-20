// Dev-only harness for the prompter overlay. Not part of the app build.
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { WELCOME_SCRIPT } from "../src/shared/sample";
import logoUrl from "../src/assets/logo-256.png";

// ?picture=1 puts a picture after the first paragraph, to try the picture panel.
const withPicture = new URLSearchParams(location.search).has("picture");
const paras = WELCOME_SCRIPT.split("\n\n");
const body = withPicture ? [paras[0], "{image:demo}", ...paras.slice(1)].join("\n\n") : WELCOME_SCRIPT;
const images = withPicture ? { demo: { file: "logo.png", width: 40, align: "center", opacity: 100 } } : undefined;
import { DEFAULT_SETTINGS } from "../src/shared/types";

mockWindows("prompter", "main");
mockIPC(
  async (cmd) => {
    if (cmd === "load_data") return JSON.stringify({ version: 1, settings: DEFAULT_SETTINGS, scripts: [{ id: "a", title: "Welcome", body, images, createdAt: 1, updatedAt: 1 }], activeScriptId: "a" });
    if (cmd === "image_read") return (await fetch(logoUrl)).arrayBuffer();
    if (cmd === "plugin:window|is_visible") return true;
    if (cmd === "voice_start") return { device: "Preview microphone", sampleRate: 48000, recognizing: false, vocabularySize: 0, unknownWords: [] };
    return null;
  },
  { shouldMockEvents: true },
);
await import("../src/prompter/main.ts");
