// Puts the hand-gesture files in public/mediapipe, so the app never fetches anything at run time:
// the MediaPipe vision runtime (copied from node_modules) and Google's gesture model (downloaded
// once from the official source, checked against its SHA-256 hash). Kept out of git for their size.
//
//   node scripts/fetch-gestures.mjs          skip what's already there
//   node scripts/fetch-gestures.mjs --force  copy and download again

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dest = join(root, "public", "mediapipe");
const force = process.argv.includes("--force");

const MODEL = {
  name: "MediaPipe gesture recognizer (float16, v1)",
  url: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
  file: "gesture_recognizer.task",
  sha256: "97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482",
};
const RUNTIME = ["vision_wasm_internal.js", "vision_wasm_internal.wasm"];

await mkdir(dest, { recursive: true });

for (const f of RUNTIME) {
  const to = join(dest, f);
  if (existsSync(to) && !force) continue;
  await copyFile(join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm", f), to);
  console.log(`Copied ${f}`);
}

const modelPath = join(dest, MODEL.file);
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

if (existsSync(modelPath) && !force) {
  console.log("Gesture files already in place.");
} else {
  console.log(`Downloading ${MODEL.name}…`);
  const res = await fetch(MODEL.url);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha(buf);
  if (got !== MODEL.sha256) throw new Error(`The gesture model's SHA-256 is ${got}, expected ${MODEL.sha256}. Not saved.`);
  await writeFile(modelPath, buf);
  console.log(`Saved ${MODEL.file} (${(buf.length / 1e6).toFixed(1)} MB, SHA-256 ${got})`);
}
