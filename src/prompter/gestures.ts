// Hand gestures: the prompter watches the webcam with Google's MediaPipe gesture model, which runs
// on this PC (its files ship with the app, nothing is fetched). The video never leaves the machine.
//
//   ✋ open palm   play / pause          ☝️ pointing up   back one line
//   👍 thumb up    faster (repeats)      ✌️ peace sign    forward one line
//   👎 thumb down  slower (repeats)
//   both hands pinched, apart / together   resize the prompter around its centre
//   one hand pinched and held, then moved  move the prompter

import { FilesetResolver, GestureRecognizer, type GestureRecognizerResult, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { PhysicalPosition, PhysicalSize, currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";

export type GestureAction = "play-pause" | "speed-up" | "speed-down" | "back" | "forward";
export type GestureState = "off" | "starting" | "on" | "busy" | "denied" | "no-camera" | "error";
export interface Camera { id: string; label: string }

export interface GestureOptions {
  enabled: boolean;
  camera: string;
  resize: boolean;
  move: boolean;
  /** Show the camera with the tracked hand points, to see what the model picks up. */
  preview: boolean;
}

/** Where the camera view is drawn: a box holding a canvas and a line of status text. */
export interface GesturePreview {
  box: HTMLElement;
  canvas: HTMLCanvasElement;
  label: HTMLElement;
}

export interface GestureHost {
  action(a: GestureAction): void;
  /** A gesture was recognised: show it briefly. */
  flash(text: string): void;
  state(s: GestureState, detail?: string): void;
  /** The cameras this PC has, once the browser is allowed to name them. */
  cameras(list: Camera[]): void;
  /** The prompter is being resized or moved by hand (null when let go). */
  grabbing(kind: "resize" | "move" | null): void;
}

const NAMES: Record<string, string> = {
  Open_Palm: "✋ Open palm",
  Thumb_Up: "👍 Thumb up",
  Thumb_Down: "👎 Thumb down",
  Pointing_Up: "☝️ Pointing up",
  Victory: "✌️ Peace sign",
  Closed_Fist: "✊ Fist (does nothing)",
  ILoveYou: "🤟 Rock on (does nothing)",
};

const GESTURES: Record<string, { action: GestureAction; label: string; repeat?: boolean }> = {
  Open_Palm: { action: "play-pause", label: "✋ Play / Pause" },
  Thumb_Up: { action: "speed-up", label: "👍 Faster", repeat: true },
  Thumb_Down: { action: "speed-down", label: "👎 Slower", repeat: true },
  Pointing_Up: { action: "back", label: "☝️ Back One Line" },
  Victory: { action: "forward", label: "✌️ Forward One Line" },
};

/** How often the camera is read. Ten times a second is plenty for hands and light on the processor. */
const FRAME_MS = 100;
/** A gesture must be held this long before it counts, so passing hand shapes don't trigger anything. */
const HOLD_MS = 450;
const REPEAT_MS = 350;
const MIN_SCORE = 0.6;
/** One-hand pinch must be held this long before it grabs the prompter to move it. */
const MOVE_HOLD_MS = 500;
/** Moving the hand this fraction of the camera's width moves the prompter across the whole screen. */
const MOVE_GAIN = 1.8;
/** Smoothing for resize and move: 0 never moves, 1 follows every shake of the hand. */
const SMOOTH = 0.35;
const MIN_W = 260;
const MIN_H = 120;

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Thumb and index tips together, measured against the hand's own size so distance from the camera doesn't matter. */
function pinchRatio(lm: NormalizedLandmark[]) {
  const size = dist(lm[0], lm[9]) || 1;
  return dist(lm[4], lm[8]) / size;
}
const pinchPoint = (lm: NormalizedLandmark[]) => ({ x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 });

export function initGestures(host: GestureHost, view?: GesturePreview) {
  let opts: GestureOptions = { enabled: false, camera: "", resize: true, move: true, preview: false };
  /** What the camera view says the model sees right now. */
  let status = "";
  let recognizer: GestureRecognizer | null = null;
  let loading: Promise<GestureRecognizer> | null = null;
  let stream: MediaStream | null = null;
  let video: HTMLVideoElement | null = null;
  let timer: number | undefined;
  let runId = 0;

  // ----- One-shot gestures -----
  let candidate = "";
  let candidateSince = 0;
  let fired = "";
  let lastRepeat = 0;
  let noneFrames = 0;

  // ----- Pinch: per hand, with a gap between "pinched" and "let go" so it doesn't flicker -----
  const pinched = [false, false];
  let oneHandSince = 0;
  type Grab =
    | { kind: "resize"; d0: number; w0: number; h0: number; cx: number; cy: number; scale: number }
    | { kind: "move"; p0: { x: number; y: number }; x0: number; y0: number; dx: number; dy: number };
  let grab: Grab | null = null;
  let releaseFrames = 0;
  let pending = false;
  let area = { x: 0, y: 0, w: 1920, h: 1080 };

  async function loadRecognizer() {
    if (recognizer) return recognizer;
    loading ??= (async () => {
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      const make = (delegate: "GPU" | "CPU") => GestureRecognizer.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/mediapipe/gesture_recognizer.task", delegate },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5,
      });
      // The graphics card is faster and spares the processor; fall back if it isn't available.
      recognizer = await make("GPU").catch(() => make("CPU"));
      return recognizer;
    })();
    try {
      return await loading;
    } finally {
      loading = null;
    }
  }

  async function start() {
    const id = ++runId;
    host.state("starting");
    try {
      const constraints: MediaStreamConstraints = {
        video: { ...(opts.camera ? { deviceId: { exact: opts.camera } } : {}), width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15 } },
        audio: false,
      };
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (e) {
        // The chosen camera was unplugged: use any camera instead.
        if (opts.camera && (e as DOMException)?.name === "OverconstrainedError") {
          s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        } else throw e;
      }
      if (id !== runId) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = s;
      await video.play();
      listCameras();
      await loadRecognizer();
      if (id !== runId) return;
      // The camera can be taken by another app or unplugged while in use.
      s.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (id === runId) fail("busy", "The camera stopped. Another app may have taken it, or it was unplugged.");
      });
      updateArea();
      host.state("on");
      loop(id);
    } catch (e) {
      if (id !== runId) return;
      const name = (e as DOMException)?.name ?? "";
      if (name === "NotReadableError" || name === "AbortError") fail("busy", "Another app is using the camera. Two apps can't use the same camera at once unless Windows allows it: see the main window.");
      else if (name === "NotAllowedError" || name === "SecurityError") fail("denied", "Windows isn't letting apps use the camera. Turn on camera access in Windows Settings, Privacy & security, Camera.");
      else if (name === "NotFoundError" || name === "OverconstrainedError") fail("no-camera", "No camera was found.");
      else fail("error", `Hand gestures couldn't start: ${e}`);
    }
  }

  function fail(s: GestureState, detail: string) {
    stopCamera();
    host.state(s, detail);
  }

  function stopCamera() {
    runId++;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    if (video) video.srcObject = null;
    video = null;
    endGrab();
    candidate = fired = "";
    hidePreview();
  }

  async function listCameras() {
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
    host.cameras(all.filter((d) => d.kind === "videoinput").map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` })));
  }

  async function updateArea() {
    const m = await currentMonitor().catch(() => null);
    if (m) area = { x: m.workArea.position.x, y: m.workArea.position.y, w: m.workArea.size.width, h: m.workArea.size.height };
  }

  function loop(id: number) {
    if (id !== runId || !video || !recognizer) return;
    timer = window.setTimeout(() => loop(id), FRAME_MS);
    if (video.readyState < 2) return;
    let result: GestureRecognizerResult;
    try {
      result = recognizer.recognizeForVideo(video, performance.now());
    } catch {
      return;
    }
    handle(result, performance.now());
    if (opts.preview) drawPreview(result);
  }

  // ---------- Camera view: what the model sees ----------
  function drawPreview(r: GestureRecognizerResult) {
    if (!view || !video) return;
    view.box.hidden = false;
    const c = view.canvas;
    const w = 240;
    const h = Math.round(w * (video.videoHeight / (video.videoWidth || 1)) || 180);
    if (c.width !== w * 2 || c.height !== h * 2) {
      c.width = w * 2;
      c.height = h * 2;
    }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.save();
    // Mirrored, like looking in a mirror, so moving your right hand moves the right one on screen.
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, c.width, c.height);
    ctx.fillStyle = "rgba(16, 26, 50, .25)";
    ctx.fillRect(0, 0, c.width, c.height);
    (r.landmarks ?? []).forEach((lm, i) => {
      const colour = pinched[i] ? "#f2c230" : "#4f8bff";
      ctx.strokeStyle = colour;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      for (const { start, end } of GestureRecognizer.HAND_CONNECTIONS) {
        ctx.beginPath();
        ctx.moveTo(lm[start].x * c.width, lm[start].y * c.height);
        ctx.lineTo(lm[end].x * c.width, lm[end].y * c.height);
        ctx.stroke();
      }
      for (const [j, p] of lm.entries()) {
        // Thumb and index tips are what pinching uses, so they're drawn bigger.
        const tip = j === 4 || j === 8;
        ctx.beginPath();
        ctx.arc(p.x * c.width, p.y * c.height, tip ? 9 : 5, 0, Math.PI * 2);
        ctx.fillStyle = tip ? colour : "#fff";
        ctx.fill();
      }
    });
    ctx.restore();
    view.label.textContent = status;
  }

  function hidePreview() {
    if (view) view.box.hidden = true;
  }

  // ---------- Reading a frame ----------
  function handle(r: GestureRecognizerResult, now: number) {
    const hands = r.landmarks ?? [];
    // Pinch state per hand, with hysteresis: tighter to start a pinch than to keep one.
    for (let i = 0; i < 2; i++) {
      const lm = hands[i];
      if (!lm) pinched[i] = false;
      else {
        const ratio = pinchRatio(lm);
        pinched[i] = pinched[i] ? ratio < 0.5 : ratio < 0.3;
      }
    }
    const both = hands.length >= 2 && pinched[0] && pinched[1];
    const one = !both && hands.length >= 1 && (pinched[0] || pinched[1]);

    status = hands.length ? "" : "No hand in view";
    if (grab?.kind === "resize") {
      status = "🤏🤏 Resizing: move your hands apart or together";
      if (both) {
        releaseFrames = 0;
        resizeTo(hands);
      } else if (++releaseFrames >= 2) endGrab();
      return;
    }
    if (grab?.kind === "move") {
      status = "🤏 Moving: let go to drop it";
      const i = pinched[0] ? 0 : pinched[1] ? 1 : -1;
      if (both && opts.resize) {
        endGrab();
      } else if (i >= 0) {
        releaseFrames = 0;
        moveTo(pinchPoint(hands[i]));
        return;
      } else {
        if (++releaseFrames >= 2) endGrab();
        return;
      }
    }

    if (both && opts.resize) {
      status = "🤏🤏 Both hands pinched";
      startResize(hands);
      return;
    }
    if (one && opts.move) {
      status = "🤏 Pinch: keep holding to move";
      oneHandSince ||= now;
      if (now - oneHandSince >= MOVE_HOLD_MS) startMove(pinchPoint(hands[pinched[0] ? 0 : 1]));
      return;
    }
    oneHandSince = 0;
    // A pinch is never also a gesture.
    if (both || one) {
      status = "🤏 Pinch";
      return;
    }

    // The most confident recognised gesture among the hands in view.
    let best = "None";
    let score = 0;
    for (const g of r.gestures ?? []) {
      const top = g[0];
      if (top && top.score > score) {
        best = top.categoryName;
        score = top.score;
      }
    }
    const known = score >= MIN_SCORE && best in GESTURES ? best : "";
    if (hands.length) status = best in NAMES ? `${NAMES[best]} · ${Math.round(score * 100)}%${score < MIN_SCORE ? " (not sure yet)" : ""}` : "Hand seen, no gesture";
    if (!known) {
      // Hand gone or relaxed for a moment: the next gesture can fire again.
      if (++noneFrames >= 2) fired = "";
      candidate = "";
      return;
    }
    noneFrames = 0;
    if (known !== candidate) {
      candidate = known;
      candidateSince = now;
    }
    const g = GESTURES[known];
    if (now - candidateSince < HOLD_MS) {
      status += " · hold…";
      return;
    }
    status = `${g.label} ✓`;
    if (fired === known) {
      // Held on: only the speed gestures keep going.
      if (g.repeat && now - lastRepeat >= REPEAT_MS) {
        lastRepeat = now;
        host.action(g.action);
        host.flash(g.label);
      }
      return;
    }
    fired = known;
    lastRepeat = now;
    host.action(g.action);
    host.flash(g.label);
  }

  // ---------- Resize and move ----------
  async function startResize(hands: NormalizedLandmark[][]) {
    if (grab || pending) return;
    pending = true;
    try {
      const w = getCurrentWindow();
      const [size, pos] = await Promise.all([w.outerSize(), w.outerPosition()]);
      await updateArea();
      grab = {
        kind: "resize",
        d0: Math.max(0.05, dist(pinchPoint(hands[0]), pinchPoint(hands[1]))),
        w0: size.width,
        h0: size.height,
        cx: pos.x + size.width / 2,
        cy: pos.y + size.height / 2,
        scale: 1,
      };
      releaseFrames = 0;
      host.grabbing("resize");
      host.flash("🤏 Resizing");
    } finally {
      pending = false;
    }
  }

  async function startMove(p: { x: number; y: number }) {
    if (grab || pending) return;
    pending = true;
    try {
      const pos = await getCurrentWindow().outerPosition();
      await updateArea();
      grab = { kind: "move", p0: p, x0: pos.x, y0: pos.y, dx: 0, dy: 0 };
      releaseFrames = 0;
      host.grabbing("move");
      host.flash("🤏 Moving");
    } finally {
      pending = false;
    }
  }

  let applying = false;
  function resizeTo(hands: NormalizedLandmark[][]) {
    if (grab?.kind !== "resize") return;
    const target = dist(pinchPoint(hands[0]), pinchPoint(hands[1])) / grab.d0;
    grab.scale += (target - grab.scale) * SMOOTH;
    const w = Math.round(Math.min(area.w, Math.max(MIN_W, grab.w0 * grab.scale)));
    const h = Math.round(Math.min(area.h, Math.max(MIN_H, grab.h0 * grab.scale)));
    // Grows and shrinks around its centre, but never off the screen.
    const x = Math.round(Math.min(area.x + area.w - w, Math.max(area.x, grab.cx - w / 2)));
    const y = Math.round(Math.min(area.y + area.h - h, Math.max(area.y, grab.cy - h / 2)));
    place(x, y, w, h);
  }

  function moveTo(p: { x: number; y: number }) {
    if (grab?.kind !== "move") return;
    // The camera isn't mirrored: a hand moving to your right moves left in its picture.
    const tx = -(p.x - grab.p0.x) * MOVE_GAIN * area.w;
    const ty = (p.y - grab.p0.y) * MOVE_GAIN * area.h;
    grab.dx += (tx - grab.dx) * SMOOTH;
    grab.dy += (ty - grab.dy) * SMOOTH;
    place(Math.round(grab.x0 + grab.dx), Math.round(grab.y0 + grab.dy));
  }

  /** One window change at a time; frames that arrive meanwhile are skipped. */
  async function place(x: number, y: number, w?: number, h?: number) {
    if (applying) return;
    applying = true;
    try {
      const win = getCurrentWindow();
      if (w && h) await win.setSize(new PhysicalSize(w, h));
      if (!w) {
        const size = await win.outerSize();
        x = Math.min(area.x + area.w - size.width, Math.max(area.x, x));
        y = Math.min(area.y + area.h - size.height, Math.max(area.y, y));
      }
      await win.setPosition(new PhysicalPosition(x, y));
    } catch {
      // The window couldn't change (in the browser preview there is no window): ignore.
    } finally {
      applying = false;
    }
  }

  function endGrab() {
    if (!grab) return;
    grab = null;
    oneHandSince = 0;
    host.grabbing(null);
  }

  return {
    apply(next: GestureOptions) {
      const restart = next.enabled !== opts.enabled || (next.enabled && next.camera !== opts.camera);
      opts = { ...next };
      if (!opts.preview) hidePreview();
      if (!opts.resize && grab?.kind === "resize") endGrab();
      if (!opts.move && grab?.kind === "move") endGrab();
      if (!restart) return;
      stopCamera();
      if (opts.enabled) start();
      else host.state("off");
    },
    /** Feeds one frame's result straight in. Only the dev preview uses it, to test without a camera. */
    feed: (r: GestureRecognizerResult, now: number) => handle(r, now),
    /** Loads the model without a camera (dev preview check). */
    load: loadRecognizer,
    /** Try again after the camera was busy or missing. */
    retry() {
      if (!opts.enabled) return;
      stopCamera();
      start();
    },
  };
}
