// One list of every shortcut and gesture, shown by both windows, so nothing is only in the README.

import { ACTION_LABELS, type Action, type HotkeyProblem, type Settings } from "./types";

export interface ShortcutRow {
  /** Keys separated by "+", or a plain description of a mouse action. */
  keys: string;
  label: string;
  isMouse?: boolean;
  problem?: string;
}

export interface ShortcutSection {
  title: string;
  note?: string;
  rows: ShortcutRow[];
}

export function shortcutSections(s: Settings, problems: HotkeyProblem[], include: { editor: boolean }): ShortcutSection[] {
  const global: ShortcutRow[] = (Object.keys(ACTION_LABELS) as Action[]).map((a) => {
    const p = problems.find((x) => x.action === a);
    return {
      keys: s.hotkeys[a] || "",
      label: ACTION_LABELS[a],
      problem: p ? "Another app is using these keys" : undefined,
    };
  });

  const sections: ShortcutSection[] = [
    { title: "From Any App", note: "These work even while Panopto or another app is in front.", rows: global },
    {
      title: "On The Prompter",
      note: "Click the prompter first, so it's listening for keys.",
      rows: [
        { keys: "Space", label: "Play / Pause" },
        { keys: "Up / Down", label: "Faster / Slower" },
        { keys: "PageUp / PageDown", label: "Back / Forward One Line" },
        { keys: "Home", label: "Back To The Start" },
        { keys: "End", label: "Jump To The End" },
        { keys: "Esc", label: "Stop" },
        { keys: "M", label: "Switch Scroll Mode" },
        { keys: "Ctrl+/", label: "Show This List" },
      ],
    },
    {
      title: "Mouse On The Prompter",
      rows: [
        { keys: "Hover", label: "Shows The Toolbar", isMouse: true },
        { keys: "Drag The Dotted Handle", label: "Moves the prompter (or hold Alt and drag anywhere)", isMouse: true },
        { keys: "Drag An Edge", label: "Resizes It", isMouse: true },
        { keys: "Mouse Wheel", label: "Scrolls The Script By Hand", isMouse: true },
        { keys: "Double-Click A Word", label: "Jumps There", isMouse: true },
      ],
    },
  ];

  if (include.editor) {
    sections.push({
      title: "In The Script Editor",
      rows: [
        { keys: "Ctrl+B", label: "Bold" },
        { keys: "Ctrl+I", label: "Italic" },
        { keys: "Ctrl+U", label: "Underline" },
        { keys: "Ctrl+H", label: "Highlight" },
        { keys: "Drop A File", label: "Imports a .txt, .md, .docx or .rtf script", isMouse: true },
        { keys: "Ctrl+/", label: "Show This List" },
      ],
    });
  }

  sections.push({
    title: "Tray Icon (The Ghost Near The Clock)",
    rows: [
      { keys: "Click", label: "Opens The Main Window", isMouse: true },
      { keys: "Right-Click", label: "Play or pause, show or hide the prompter, turn off click-through, move the prompter to the top centre, quit", isMouse: true },
    ],
  });
  return sections;
}

/** Renders keys like "Ctrl+Alt+Space" as <kbd> chips; mouse actions as plain text. */
export function renderKeys(row: ShortcutRow): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "keys";
  if (!row.keys) {
    wrap.textContent = "Not Set";
    wrap.classList.add("unset");
    return wrap;
  }
  if (row.isMouse) {
    wrap.textContent = row.keys;
    wrap.classList.add("mouse");
    return wrap;
  }
  row.keys.split(" / ").forEach((combo, i) => {
    if (i) wrap.append(" / ");
    combo.split("+").forEach((k, j) => {
      if (j) wrap.append("+");
      const kbd = document.createElement("kbd");
      kbd.textContent = k;
      wrap.appendChild(kbd);
    });
  });
  return wrap;
}

export function renderSections(sections: ShortcutSection[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  for (const sec of sections) {
    const box = document.createElement("section");
    box.className = "sc-section";
    const h = document.createElement("h3");
    h.textContent = sec.title;
    box.appendChild(h);
    if (sec.note) {
      const n = document.createElement("p");
      n.className = "sc-note";
      n.textContent = sec.note;
      box.appendChild(n);
    }
    const dl = document.createElement("dl");
    for (const row of sec.rows) {
      const dt = document.createElement("dt");
      dt.appendChild(renderKeys(row));
      const dd = document.createElement("dd");
      dd.textContent = row.label;
      if (row.problem) {
        const warn = document.createElement("span");
        warn.className = "sc-problem";
        warn.textContent = row.problem;
        dd.appendChild(warn);
      }
      dl.append(dt, dd);
    }
    box.appendChild(dl);
    frag.appendChild(box);
  }
  return frag;
}
