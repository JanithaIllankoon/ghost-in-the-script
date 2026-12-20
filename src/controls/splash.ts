import { invoke } from "@tauri-apps/api/core";

export const AUTHOR = "Janitha Illankoon";

/**
 * Start-screen animations: every .gif (or .webp) in src/assets/splash is bundled, and one is picked
 * at random each time the app opens, never the same one twice in a row. With none, the drawing shows.
 */
const SPLASH_GIFS = Object.values(
  import.meta.glob<string>("../assets/splash/*.{gif,webp}", { eager: true, query: "?url", import: "default" }),
);
const LAST_GIF = "gp-last-splash-gif";

function pickSplashGif(): string | null {
  if (!SPLASH_GIFS.length) return null;
  let last = -1;
  try {
    last = SPLASH_GIFS.indexOf(localStorage.getItem(LAST_GIF) ?? "");
  } catch { /* storage unavailable: any one will do */ }
  const choices = SPLASH_GIFS.length > 1 ? SPLASH_GIFS.filter((_, i) => i !== last) : SPLASH_GIFS;
  const pick = choices[Math.floor(Math.random() * choices.length)];
  try {
    localStorage.setItem(LAST_GIF, pick);
  } catch { /* fine */ }
  return pick;
}

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>';

export function splashHtml(): string {
  const gif = pickSplashGif();
  return `
  <div class="splash" id="splash" role="dialog" aria-modal="true" aria-labelledby="splash-title" aria-describedby="splash-ask">
    <div class="splash-art">
      ${gif ? `<img class="splash-gif" id="splash-gif" src="${gif}" alt="" draggable="false" />` : `<svg viewBox="0 0 520 410" aria-hidden="true">
        <circle cx="260" cy="205" r="196" fill="#204fda"/>
        <path fill="#101a32" d="M227 36h66v62h-66zM239 287h42v71h-42zM152 356h216v16H152z"/>
        <circle cx="260" cy="64" r="18" fill="#92b4ff"/>
        <circle cx="260" cy="64" r="8" fill="#101a32"/>
        <path fill="#fff" d="M52 88h416v214H52z"/>
        <path fill="#101a32" d="M66 102h388v186H66z"/>
        <path fill="#92b4ff" d="M128 132h264v12H128zM128 159h212v12H128zM128 221h248v12H128zM128 248h160v12H128z"/>
        <path fill="#fff" d="M128 188h266v15H128zM80 181l24 14-24 14zM440 181l-24 14 24 14z"/>
      </svg>`}
    </div>
    <div class="splash-copy">
      <h1 id="splash-title">Ghost In<br />The Script</h1>
      <p class="splash-made">Made by <strong>${AUTHOR}</strong></p>
      <p class="splash-ask" id="splash-ask">If it saves you a retake, a star on GitHub helps other presenters find it.</p>
      <div class="splash-actions">
        <button id="splash-star">${STAR}Star On GitHub</button>
        <button class="primary" id="splash-continue" aria-disabled="true">Continue</button>
      </div>
      <p class="splash-status pill" id="splash-status" role="status">Opening Scripts</p>
    </div>
  </div>`;
}

export function creditHtml(): string {
  return `
  <div class="credit" id="credit">
    <div class="credit-text"><span>Made By</span><b>${AUTHOR}</b></div>
    <button class="btn small credit-star" id="credit-star" title="Opens the project on GitHub" aria-label="Star Ghost In The Script on GitHub">${STAR}</button>
  </div>`;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface SplashOptions {
  /** Called once the splash is gone and the app is showing. */
  onContinue: () => void;
  onError: (message: string) => void;
}

export function initSplash(opts: SplashOptions) {
  const splash = $("splash");
  const cont = $<HTMLButtonElement>("splash-continue");
  let isReady = false;
  let leaving = false;

  const openGithub = () =>
    invoke("open_github").catch((e) => opts.onError(`Couldn't open GitHub: ${e}`));
  $("splash-star").onclick = openGithub;
  $("credit-star").onclick = openGithub;

  cont.onclick = () => {
    if (!isReady || leaving) return;
    leaving = true;
    leave();
  };

  // Keep keyboard focus on the splash while it's up.
  splash.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const items = [$("splash-star"), cont];
    const i = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length].focus();
  });
  $("splash-star").focus();

  function leave() {
    splash.hidden = true;
    // The animation stops once the start screen is gone, so it doesn't keep using the processor.
    document.getElementById("splash-gif")?.removeAttribute("src");
    $("nav-scripts").focus({ preventScroll: true });
    opts.onContinue();
  }

  return {
    ready() {
      isReady = true;
      cont.removeAttribute("aria-disabled");
      $("splash-status").hidden = true;
      cont.focus();
    },
    failed(message: string) {
      const status = $("splash-status");
      status.hidden = false;
      status.className = "splash-status error";
      status.textContent = message;
    },
  };
}
