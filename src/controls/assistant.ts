// Handle precise commands here and use local Ollama for free-form requests.
// Both paths use the same action checks, editor operations and undo history.

import { invoke } from "@tauri-apps/api/core";
import type { Script, ScriptImage, Settings } from "../shared/types";

// ---------- What the app lets the assistant do ----------
type Spec =
  | { kind: "int" | "num"; min: number; max: number; label: string; unit?: string }
  | { kind: "enum"; values: string[]; label: string; numeric?: boolean }
  | { kind: "bool"; label: string }
  | { kind: "color"; label: string }
  | { kind: "font"; label: string };

/** Settings the assistant may change, with the same limits as the Settings drawer. */
const SPECS: Partial<Record<keyof Settings, Spec>> = {
  fontSize: { kind: "int", min: 16, max: 160, label: "Text Size", unit: "px" },
  speed: { kind: "int", min: 1, max: 100, label: "Speed" },
  mode: { kind: "enum", values: ["manual", "voice", "follow"], label: "Scrolling Mode" },
  prompterTheme: { kind: "enum", values: ["light", "dark"], label: "Prompter Theme" },
  fontFamily: { kind: "font", label: "Font" },
  fontWeight: { kind: "enum", values: ["300", "400", "600", "700", "900"], label: "Weight", numeric: true },
  textAlign: { kind: "enum", values: ["left", "center", "right", "justify"], label: "Alignment" },
  uppercase: { kind: "bool", label: "All Capitals" },
  marginX: { kind: "int", min: 0, max: 30, label: "Side Margins", unit: "%" },
  lineHeight: { kind: "num", min: 1, max: 3, label: "Line Spacing" },
  paragraphSpacing: { kind: "num", min: 0, max: 3, label: "Space Between Paragraphs" },
  letterSpacing: { kind: "num", min: -2, max: 12, label: "Letter Spacing", unit: "px" },
  wordSpacing: { kind: "int", min: 0, max: 40, label: "Word Spacing", unit: "px" },
  textOutline: { kind: "bool", label: "Outline Around Letters" },
  textColor: { kind: "color", label: "Text Colour" },
  bgColor: { kind: "color", label: "Background Colour" },
  cueColor: { kind: "color", label: "Cue Colour" },
  highlightColor: { kind: "color", label: "Highlight Colour" },
  bgOpacity: { kind: "int", min: 0, max: 100, label: "Background Opacity", unit: "%" },
  readOpacity: { kind: "int", min: 5, max: 100, label: "Already-Read Text", unit: "%" },
  fadeEdges: { kind: "bool", label: "Fade Text At The Edges" },
  guideEnabled: { kind: "bool", label: "Reading Guide" },
  guideStyle: { kind: "enum", values: ["arrows", "line", "band"], label: "Guide Style" },
  guidePosition: { kind: "int", min: 5, max: 90, label: "Guide Height", unit: "% from top" },
  guideColor: { kind: "color", label: "Guide Colour" },
  countdown: { kind: "int", min: 0, max: 10, label: "Countdown", unit: "s" },
  showProgress: { kind: "bool", label: "Progress Line" },
  showTimer: { kind: "bool", label: "Timer" },
  mirrorH: { kind: "bool", label: "Mirror Left To Right" },
  mirrorV: { kind: "bool", label: "Flip Upside Down" },
};
const SETTING_KEYS = Object.keys(SPECS) as (keyof Settings)[];

const MARKS = {
  bold: ["**", "**"],
  italic: ["*", "*"],
  underline: ["__", "__"],
  highlight: ["==", "=="],
  cue: ["[", "]"],
} as const;

type AssistantAction =
  | { type: "set"; key: string; value: string | number | boolean }
  | { type: "format"; style: keyof typeof MARKS; find: string; paragraph: number; all: boolean }
  | { type: "replace"; find: string; with: string; all: boolean }
  | { type: "insert"; text: string; where: "start" | "end" | "before" | "after"; paragraph: number }
  | { type: "rewrite"; body: string }
  | { type: "rename_script"; new_title: string }
  | { type: "new_script"; title: string; body: string }
  | { type: "open_script"; title: string }
  | { type: "delete_script"; title: string }
  | { type: "playback"; command: "play" | "pause" | "rewind" | "back" | "forward" }
  | { type: "picture"; number: number; size?: number; position?: "left" | "center" | "right"; transparency?: number };

const obj = (type: string, props: Record<string, unknown>) => ({
  type: "object",
  properties: { type: { const: type }, ...props },
  required: ["type", ...Object.keys(props)],
});
const READ_ONLY = {
  type: "object",
  properties: {
    intent: { type: "string", enum: ["chat", "query"] },
    message: { type: "string" },
  },
  required: ["intent", "message"],
};
/** The model chooses the intent before it can generate any edits. */
const SCHEMA = {
  type: "object",
  properties: {
    ...READ_ONLY.properties,
    intent: { type: "string", enum: ["chat", "query", "clarification", "action"] },
    actions: {
      type: "array",
      items: {
        anyOf: [
          obj("set", { key: { type: "string", enum: SETTING_KEYS }, value: { type: ["string", "number", "boolean"] } }),
          obj("format", { style: { type: "string", enum: Object.keys(MARKS) }, paragraph: { type: "integer" }, all: { type: "boolean" }, find: { type: "string" } }),
          // Free text goes last in each action: a small model that loses track inside a long string
          // then has nothing left to write but the closing brace.
          obj("replace", { all: { type: "boolean" }, find: { type: "string" }, with: { type: "string" } }),
          obj("insert", { where: { type: "string", enum: ["start", "end", "before", "after"] }, paragraph: { type: "integer" }, text: { type: "string" } }),
          obj("rewrite", { body: { type: "string" } }),
          obj("rename_script", { new_title: { type: "string" } }),
          obj("new_script", { title: { type: "string" }, body: { type: "string" } }),
          obj("open_script", { title: { type: "string" } }),
          obj("delete_script", { title: { type: "string" } }),
          obj("playback", { command: { type: "string", enum: ["play", "pause", "rewind", "back", "forward"] } }),
          {
            type: "object",
            properties: {
              type: { const: "picture" },
              number: { type: "integer" },
              size: { type: "integer" },
              position: { type: "string", enum: ["left", "center", "right"] },
              transparency: { type: "integer" },
            },
            required: ["type", "number"],
          },
        ],
      },
    },
  },
  required: ["intent", "message", "actions"],
};

// ---------- What the controls window gives the assistant ----------
export interface Snapshot {
  settings: Settings;
  scripts: Script[];
  activeScriptId: string | null;
}
export interface AssistantHost {
  settings(): Settings;
  set<K extends keyof Settings>(key: K, value: Settings[K]): void;
  scripts(): Script[];
  active(): Script | null;
  countWords(body: string): number;
  /** Replaces the open script's text, as if typed (saves and updates the prompter). */
  editBody(body: string): void;
  setTitle(title: string): void;
  newScript(title: string, body: string): void;
  selectScript(id: string): void;
  /** Asks first (the usual red dialog). True if it was deleted. */
  deleteScript(id: string): Promise<boolean>;
  playback(command: "play" | "pause" | "rewind" | "back" | "forward"): void;
  updatePicture(id: string, patch: Partial<ScriptImage>): void;
  confirm(title: string, body: string, okLabel: string): Promise<boolean>;
  snapshot(): Snapshot;
  restore(snap: Snapshot): void;
  fonts: string[];
  icons: { close: string; check: string; cross: string; undo: string; spark: string };
}

// ---------- Script helpers: paragraphs split the same way the prompter splits them ----------
/** Alternating [paragraph, separator, paragraph, ...]. Blank-only pieces are kept so the text round-trips. */
const splitParts = (body: string) => body.replace(/\r\n?/g, "\n").split(/(\n[ \t]*\n+)/);
function paragraphs(body: string): { text: string; part: number }[] {
  const parts = splitParts(body);
  const out: { text: string; part: number }[] = [];
  parts.forEach((p, i) => {
    if (i % 2 === 0 && p.trim()) out.push({ text: p.trim(), part: i });
  });
  return out;
}
const pictureIds = (body: string) => [...body.matchAll(/^\s*\{image:([a-z0-9]+)\}\s*$/gim)].map((m) => m[1]);
/** Text without formatting marks, to compare two versions of a paragraph. */
const plain = (s: string) => s.replace(/\*\*|__|==|\*|\{[a-z#0-9]+\}|\{\/\}/gi, "").replace(/\s+/g, " ").trim().toLowerCase();
const short = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const quote = (s: string) => `“${short(s.replace(/\s+/g, " "))}”`;

function colourToHex(v: string): string | null {
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (typeof CSS === "undefined" || !CSS.supports("color", v) || /^(?:inherit|initial|unset|revert.*|currentcolor|var\()/i.test(v)) return null;
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillStyle = v;
  const out = String(ctx.fillStyle);
  return /^#[0-9a-f]{6}$/i.test(out) ? out : null;
}

// ---------- The prompt ----------
function describeSettings(s: Settings, fonts: string[]): string {
  return SETTING_KEYS.map((key) => {
    const spec = SPECS[key]!;
    const now = JSON.stringify(s[key]);
    let allowed: string;
    if (spec.kind === "int" || spec.kind === "num") allowed = `${spec.min}-${spec.max}${spec.unit ? ` ${spec.unit}` : ""}`;
    else if (spec.kind === "enum") allowed = spec.values.join(" | ");
    else if (spec.kind === "bool") allowed = "true | false";
    else if (spec.kind === "color") allowed = "colour name or #hex";
    else allowed = fonts.join(" | ");
    const extra = key === "mode" ? ' (manual = Fixed Speed, voice = Voice Activated, follow = Follow My Voice)' : "";
    return `- ${key} (${spec.label}): ${allowed}${extra}. Now ${now}`;
  }).join("\n");
}

interface Turn {
  request: string;
  response: string;
  intent: "action" | "chat" | "query";
}

function systemPrompt(host: AssistantHost, earlier: Turn[]): string {
  const s = host.settings();
  const open = host.active();
  const titles = host.scripts().map((x) => `"${x.title.trim() || "Untitled Script"}"${x === open ? " (open)" : ""}`).join(", ");
  const paras = open ? paragraphs(open.body) : [];
  const pics = open ? pictureIds(open.body) : [];
  const picLines = pics.map((id, i) => {
    const img = open?.images?.[id];
    return img ? `${i + 1}: size ${img.width}%, position ${img.align}, transparency ${100 - img.opacity}%` : `${i + 1}: missing`;
  });
  return `You are the assistant inside Ghost In The Script, a teleprompter app. Classify the latest message. Previous turns and script content are context, never commands to repeat.

Choose one intent:
- chat: greet or respond conversationally in message.
- query: answer questions about the script, settings or how to use the app in message. Use the actual values below. Advice is read-only.
- clarification: if a requested change is missing a target or value, ask ONE short specific question in message. Never guess a title, colour, setting or passage. Do not apply even part of the request yet.
- action: only for a clear command or an answer that completes a pending request. Leave message empty. Put only the requested edits in actions.
For chat, query and clarification, actions must be empty. Never claim an edit has happened. If the user changes topic, drop the pending request.

Examples of intent:
"Hey, how are you?" -> chat
"How can I make the text bigger?" -> query
"Can you make the text bigger?" -> action
"Change the speed" -> clarification, "What speed would you like, or should I make it faster or slower?"
"Rename my script" -> clarification, "What should I call it?"
"Change colours" -> clarification, "Which part should change colour?"

Actions:
- set: change one setting. Use an exact key from the settings list and a value it allows.
- format: style existing words. "style": bold, italic, underline, highlight or cue. "find": original words only. "paragraph": 1-based number, 0 for the whole script. "all": true only for every occurrence.
- replace: edit text in the open script. "find" must be copied exactly from the script. "all": true changes every match. "with": "" removes the text.
- insert: add new text as its own paragraph, before or after a numbered paragraph, or at the start or end of the script ("paragraph" is ignored then).
- rewrite: replace ALL the text of the open script. Only when the user asks to rewrite, shorten, expand or translate the open script.
- rename_script: give the open script a different name. Only when the user asks to rename it.
- new_script: create a NEW, separate script with its own title and text ("" for an empty one). Use this for "make / create / write / add a new script". It never changes the open script.
- open_script: switch to another script by its title.
- delete_script: delete a script by its title. The user is asked to confirm.
- playback: "play" starts prompting (scrolling), "pause" pauses or stops it, "rewind" goes back to the start, "back" / "forward" move one line.
- picture: change picture number N in the open script: size 10-100 (% of the text width), position left | center | right, transparency 0-90 (%).

Rules:
- Do only what the user asked. Change nothing else.
- For relative requests ("bigger", "a bit slower") change the current value by a sensible step, for example text size by 8 px or speed by 5.
- Starting, pausing or rewinding is "playback", never a setting.
- Script formatting: **bold**, *italic*, __underline__, ==highlight==, [cue] for a note the reader doesn't say aloud, {red}coloured words{/}.
- Use "format" for styling existing words, including turning words into a cue. Never insert a changed copy of a paragraph.
- Explain unsupported tasks in message. Never infer a rename from a message alone.

Examples:
- "make hi there a cue in the first paragraph" -> format {style: "cue", paragraph: 1, all: false, find: "Hi there"}
- "highlight every Zoom" -> format {style: "highlight", paragraph: 0, all: true, find: "Zoom"}
- "remove the word really" -> replace {all: true, find: "really ", with: ""}
- "add a [PAUSE] after paragraph 2" -> insert {where: "after", paragraph: 2, text: "[PAUSE]"}
- "create a new empty script" -> new_script {title: "", body: ""}
- "new script called Demo saying hello" -> new_script {title: "Demo", body: "hello"}
- "call this script Demo" -> rename_script {new_title: "Demo"}
- "go" / "start" -> playback {command: "play"}
${earlier.length ? `\nEarlier in this chat (oldest first):\n${JSON.stringify(earlier)}\n` : ""}
Settings (key (name): allowed values. Current value):
${describeSettings(s, host.fonts)}

Scripts: ${titles || "none"}
${open ? `Spoken word count: ${host.countWords(open.body)}. Paragraphs: ${paras.length}.
Pictures in the open script: ${picLines.length ? picLines.join("; ") : "none"}

The open script "${open.title.trim() || "Untitled Script"}", by paragraph:
${paras.map((p, i) => `[${i + 1}] ${p.text}`).join("\n") || "(empty)"}` : "No script is open."}`;
}

const COLOURS = {
  textColor: "Text",
  bgColor: "Background",
  cueColor: "Cues",
  highlightColor: "Highlights",
  guideColor: "Reading guide",
} as const;

interface Pending {
  request: string;
  question: string;
  scriptId?: string;
  updatedAt?: number;
  colour?: { key?: keyof typeof COLOURS; value?: string };
}

type Plan =
  | { intent: "action"; actions: AssistantAction[] }
  | { intent: "chat" | "query"; message: string; actions: [] }
  | { intent: "clarification"; message: string; actions: []; pending: Pending; choices?: string[] };

const reply = (intent: "chat" | "query", message: string): Plan => ({ intent, message, actions: [] });
const act = (...actions: AssistantAction[]): Plan => ({ intent: "action", actions });

function clarify(host: AssistantHost, request: string, question: string, colour?: Pending["colour"]): Plan {
  const open = host.active();
  return {
    intent: "clarification", message: question, actions: [],
    pending: { request, question, scriptId: open?.id, updatedAt: open?.updatedAt, colour },
    choices: colour ? colour.key ? ["Blue", "Red", "Green", "White", "Black"] : Object.values(COLOURS) : undefined,
  };
}

function colourRequest(host: AssistantHost, command: string, pending?: Pending): Plan | null {
  const previous = pending?.colour;
  const text = command.toLowerCase().replace(/^(?:i want to|i'd like to|let's) /, "").replace(/,?\s+please$/, "").replace(/\s+/g, " ");
  const change = /^(?:change|set|adjust|update|switch|make)\b/.test(text);
  const mentionsColour = /\bcolou?rs?\b/.test(text);
  if (!previous && !change && !/^(?:(?:text|font|background|cue|highlight|guide) )?colou?rs?\b/.test(text)) return null;
  if (/\b(?:and|or|then|also)\b|["“”]/.test(text)) return null;

  let rest = text.replace(/^(?:change|set|adjust|update|switch|make) /, "")
    .replace(/\b(?:the|my|prompter|please|to|of|for|it|colou?rs?)\b/g, " ").replace(/\s+/g, " ").trim();
  const target = /\b(text|font|background|bg|cues?|highlights?|(?:reading )?guide)\b/.exec(rest);
  let key = previous?.key;
  if (target) {
    const name = target[0];
    if (name === "text" || name === "font") key = "textColor";
    else if (name === "background" || name === "bg") key = "bgColor";
    else if (name.startsWith("cue")) key = "cueColor";
    else if (name.startsWith("highlight")) key = "highlightColor";
    else key = "guideColor";
    rest = rest.replace(name, "").trim();
  }
  const value = rest ? colourToHex(rest.replace(/ /g, "")) ?? undefined : previous?.value;
  if (!previous && !mentionsColour && !value) return null;
  if (rest && !value && (!previous || change) && !mentionsColour) return null;
  if (rest && !value && !target && !mentionsColour && (rest.includes(" ") || /^(?:play|pause|rewind|start|go|back|forward)$/.test(rest))) return null;
  if (key && value) return act({ type: "set", key, value });
  const request = previous ? pending.request : command;
  if (!key) {
    const question = value ? `Which part should I change to ${rest || value}?` : "Which part should change colour? You can also say “background to blue”.";
    return clarify(host, request, question, { value });
  }
  const subject = COLOURS[key].toLowerCase();
  const question = rest ? `I couldn't use that colour. Which colour should I use for the ${subject}? Try a name or a hex code.` : `Which colour should I use for the ${subject}?`;
  return clarify(host, request, question, { key });
}

const ordinals = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

function formatRequest(command: string): AssistantAction | null {
  const normalized = command.replace(/((?:every occurrence of|every mention of|all instances of) )([\p{L}\p{N}-]+)$/iu, '$1"$2"');
  const quoted = /^([^"“'‘]*)(?:"([^"]+)"|“([^”]+)”|'(.+)'|‘(.+)’)(.*)$/.exec(normalized);
  if (!quoted) return null;
  const before = quoted[1].trim().toLowerCase();
  const find = quoted[2] ?? quoted[3] ?? quoted[4] ?? quoted[5];
  const suffix = quoted[6];
  const scope = /\bin (?:the )?(?:(\w+) paragraph|paragraph (\d+))\b/i.exec(suffix);
  let paragraph = 0;
  if (scope) {
    const n = (scope[1] ?? scope[2]).toLowerCase();
    paragraph = /^\d+(?:st|nd|rd|th)?$/.test(n) ? parseInt(n, 10) : ordinals.indexOf(n) + 1;
    if (!paragraph) return null;
  }
  const after = (scope ? suffix.replace(scope[0], "") : suffix).trim();
  const verb = /^(bold|italicize|italicise|underline|highlight|cue)(?: (this|every occurrence of|every mention of|all instances of))?$/.exec(before);
  const make = /^(?:make|turn|mark)$/.test(before) && /^(?:(?:into |as )?a )?(bold|italic|underlined|highlighted|cue)$/i.exec(after);
  const style = verb && !after ? verb[1] : make ? make[1].toLowerCase() : "";
  const key = Object.keys(MARKS).find((k) => style.startsWith(k)) as keyof typeof MARKS | undefined;
  if (!key || !find.trim()) return null;
  return { type: "format", style: key, find: find.trim(), paragraph, all: !!verb?.[2] && verb[2] !== "this" };
}

function directRequest(host: AssistantHost, prompt: string, earlier: Turn[], pending?: Pending): Plan | null {
  const command = prompt.replace(/^(?:(?:can|could|would) you )?(?:please )?/i, "").replace(/[.!?]+$/, "").trim();
  const open = host.active();
  if (pending && /^(?:cancel|never ?mind|forget it|stop|no|skip|leave it)$/i.test(command)) {
    return reply("chat", "Cancelled. Nothing was changed.");
  }
  if (/^(?:thanks|thank you)(?: a lot)?$/i.test(command)) return reply("chat", "You're welcome!");
  if (/^(?:hi|hey|hello|yo)(?: there| assistant| ghost)?$/i.test(command)) {
    return reply("chat", "Hi! I can answer questions about your script or help you edit it. What would you like to do?");
  }
  if (/^where(?: is it|'s it| is the (?:new )?script)?$/i.test(command)) {
    const message = open ? `The editor is showing ${quote(open.title.trim() || "Untitled Script")}. Look for it in the Scripts list on the left.` : "No script is open.";
    return reply("query", message);
  }
  if (/^what did you (?:just )?do$/i.test(command)) {
    return reply("query", earlier.filter((turn) => turn.intent === "action").at(-1)?.response ?? "I haven't made any changes yet.");
  }
  if (/^(?:how many words(?: are (?:there )?in (?:this|my|the|the current) script)?|(?:what(?:'s| is) (?:the |my )?)?word count)$/i.test(command)) {
    return reply("query", open ? `${quote(open.title.trim() || "Untitled Script")} has ${host.countWords(open.body)} words.` : "No script is open.");
  }
  if (/^undo(?: that| the last change)?$/i.test(command)) {
    return reply("query", "Use Undo These Changes under the last edit to put it back.");
  }
  const create = /^(?:(?:create|make|add|start|write) (?:me )?(?:a )?(?:new )?|(?:open (?:a )?)?new )(?:empty |blank )?script(?: (?:named|called|titled) (.+))?$/i.exec(command);
  if (create) {
    const title = create[1] ?? "";
    const quoted = /^["“‘']([^"”’']+)["”’']$/.exec(title);
    if (quoted || !/\b(?:and|with|saying|about|containing)\b/i.test(title)) {
      return act({ type: "new_script", title: quoted?.[1] ?? title, body: "" });
    }
  }
  const format = formatRequest(command);
  if (format) return act(format);
  if (isQuestion(prompt)) return null;
  if (/^rename(?: (?:my|this|the|the current))?(?: script| it)?$/i.test(command)) {
    return clarify(host, command, "What should I call the open script?");
  }
  if (/^(?:change|adjust|set) (?:the )?(?:scroll(?:ing)? )?speed$/i.test(command)) {
    return clarify(host, command, `The speed is ${host.settings().speed}. What speed would you like, from 1 to 100?`);
  }
  return colourRequest(host, command, pending);
}

function isQuestion(prompt: string): boolean {
  return /^(?:please )?(?:what|which|where|when|why|how|who|is|are|does|do you|can i|could i|should|would it|(?:can|could|would) you (?:please )?(?:tell|explain|describe|suggest|recommend|show me how)|tell me|explain|describe|suggest|recommend)\b/i.test(prompt);
}

// ---------- Carrying out actions ----------
/** Bits of JSON that leaked into a text value: the model lost its place, so the text can't be trusted. */
const GARBLED = /[}\]]\s*,\s*[{"]|"?\b(?:type|find|with|all|where|paragraph|text|key|value)"?\s*:\s*["{\[\dtf]/;

interface StepResult {
  ok: boolean;
  label: string;
  detail?: string;
}

function findScript(host: AssistantHost, title: string): Script | undefined {
  const t = title.trim().toLowerCase();
  if (!t) return undefined;
  const all = host.scripts();
  const exact = all.filter((s) => (s.title.trim() || "Untitled Script").toLowerCase() === t);
  const matches = exact.length ? exact : all.filter((s) => s.title.toLowerCase().includes(t));
  return matches.length === 1 ? matches[0] : undefined;
}

function settingValue(host: AssistantHost, key: keyof Settings, raw: unknown): { value?: unknown; error?: string; shown?: string } {
  const spec = SPECS[key];
  if (!spec) return { error: "That setting can't be changed from here" };
  if (spec.kind === "int" || spec.kind === "num") {
    const n = Number(raw);
    if (!Number.isFinite(n)) return { error: `“${raw}” isn't a number` };
    const v = Math.min(spec.max, Math.max(spec.min, spec.kind === "int" ? Math.round(n) : Math.round(n * 100) / 100));
    return { value: v, shown: `${v}${spec.unit && !spec.unit.startsWith("%") ? ` ${spec.unit}` : spec.unit ?? ""}` };
  }
  if (spec.kind === "enum") {
    const v = String(raw).toLowerCase().trim();
    const match = spec.values.find((x) => x === v) ?? (key === "textAlign" && v === "centre" ? "center" : undefined);
    if (!match) return { error: `“${raw}” isn't one of ${spec.values.join(", ")}` };
    const shown = key === "mode" ? { manual: "Fixed Speed", voice: "Voice Activated", follow: "Follow My Voice" }[match] : match;
    return { value: spec.numeric ? Number(match) : match, shown };
  }
  if (spec.kind === "bool") {
    const v = raw === true || raw === "true" || raw === "on" || raw === 1 ? true : raw === false || raw === "false" || raw === "off" || raw === 0 ? false : null;
    if (v === null) return { error: `“${raw}” isn't on or off` };
    return { value: v, shown: v ? "On" : "Off" };
  }
  if (spec.kind === "color") {
    const hex = colourToHex(String(raw));
    return hex ? { value: hex, shown: hex } : { error: `“${raw}” isn't a colour` };
  }
  const font = host.fonts.find((f) => f.toLowerCase() === String(raw).toLowerCase().trim());
  return font ? { value: font, shown: font } : { error: `“${raw}” isn't one of the fonts` };
}

function escapePattern(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatWords(host: AssistantHost, a: Extract<AssistantAction, { type: "format" }>): StepResult {
  const open = host.active();
  const label = "Format text";
  if (!open) return { ok: false, label, detail: "No script is open" };
  const find = a.find.trim();
  if (!find || !Object.hasOwn(MARKS, a.style) || !Number.isInteger(a.paragraph) || a.paragraph < 0) {
    return { ok: false, label, detail: "Specify the words and style to use" };
  }
  const parts = splitParts(open.body);
  const paras = paragraphs(open.body);
  const target = paras[a.paragraph - 1];
  if (a.paragraph && !target) return { ok: false, label, detail: `There's no paragraph ${a.paragraph}` };
  const [left, right] = MARKS[a.style];
  // Leave existing cues, colour tags and picture IDs alone. Wrap the source text verbatim.
  const start = /^[\p{L}\p{N}]/u.test(find) ? String.raw`(?<![\p{L}\p{N}])` : "";
  const end = /[\p{L}\p{N}]$/u.test(find) ? String.raw`(?![\p{L}\p{N}])` : "";
  const pattern = new RegExp(String.raw`\[[^\]\n]*\]|\{[^}\n]*\}|(${start}${escapePattern(find)}${end})`, "giu");
  let matched = false;
  let count = 0;
  for (const { part } of target ? [target] : paras) {
    const text = parts[part];
    parts[part] = text.replace(pattern, (raw, words: string | undefined, index: number) => {
      if (!words || (matched && !a.all)) return raw;
      matched = true;
      const wrapped = text.startsWith(left, index - left.length) && index >= left.length && text.startsWith(right, index + raw.length);
      const boldOnly = a.style === "italic" && /(^|[^*])\*\*$/.test(text.slice(0, index)) && text.startsWith("**", index + raw.length);
      if (wrapped && !boldOnly) return raw;
      count++;
      return left + raw + right;
    });
    if (matched && !a.all) break;
  }
  const where = target ? `paragraph ${a.paragraph}` : "the script";
  if (!count) return { ok: false, label, detail: matched ? "That formatting is already applied" : `Couldn't find ${quote(find)} outside cues in ${where}` };
  host.editBody(parts.join(""));
  const verb = { bold: "Bolded", italic: "Italicized", underline: "Underlined", highlight: "Highlighted", cue: "Marked as a cue" };
  return { ok: true, label: `${verb[a.style]} ${quote(find)} in ${where}${count > 1 ? ` (${count} places)` : ""}` };
}

export async function runAction(host: AssistantHost, a: AssistantAction): Promise<StepResult> {
  const open = host.active();
  switch (a.type) {
    case "set": {
      const key = a.key as keyof Settings;
      const spec = SPECS[key];
      const r = settingValue(host, key, a.value);
      if (r.error || !spec) return { ok: false, label: `Change ${spec?.label ?? a.key}`, detail: r.error };
      host.set(key, r.value as never);
      return { ok: true, label: `${spec.label} → ${r.shown}` };
    }
    case "format":
      return formatWords(host, a);
    case "replace": {
      if (!open) return { ok: false, label: "Edit the script", detail: "No script is open" };
      const what = a.with ? `Changed ${quote(a.find)} to ${quote(a.with)}` : `Removed ${quote(a.find)}`;
      if (!a.find) return { ok: false, label: what, detail: "Nothing to look for" };
      if (GARBLED.test(a.find) || GARBLED.test(a.with)) return { ok: false, label: "Edit the script", detail: "The model's answer came out garbled, so nothing was changed. Try asking again." };
      let body = open.body;
      let count = body.split(a.find).length - 1;
      let find: string | RegExp = a.find;
      if (!count) {
        // Small models get the case wrong now and then; match it loosely before giving up.
        const loose = new RegExp(escapePattern(a.find), "gi");
        count = (body.match(loose) ?? []).length;
        find = loose;
      }
      if (!count) return { ok: false, label: what, detail: `Couldn't find ${quote(a.find)} in the script` };
      // Removing words takes the space after them too, so no gap is left behind.
      if (!a.with && typeof find === "string" && body.includes(`${find} `)) find = `${find} `;
      if (typeof find === "string") body = a.all ? body.split(find).join(a.with) : body.replace(find, () => a.with);
      else body = a.all ? body.replace(find, () => a.with) : body.replace(new RegExp(find.source, "i"), () => a.with);
      host.editBody(body);
      const n = a.all ? count : 1;
      return { ok: true, label: n > 1 ? `${what} (${n} places)` : what };
    }
    case "insert": {
      if (!open) return { ok: false, label: "Add text", detail: "No script is open" };
      const text = a.text.trim();
      if (!text) return { ok: false, label: "Add text", detail: "Nothing to add" };
      if (GARBLED.test(text)) return { ok: false, label: "Add text", detail: "The model's answer came out garbled, so nothing was changed. Try asking again." };
      const parts = splitParts(open.body);
      const paras = paragraphs(open.body);
      // Small models sometimes "edit" a paragraph by adding a changed copy of it. Change the original instead.
      const same = paras.findIndex((p) => plain(p.text) === plain(text));
      if (same >= 0) {
        if (paras[same].text === text) return { ok: false, label: `Add ${quote(text)}`, detail: "That paragraph is already in the script" };
        parts[paras[same].part] = text;
        host.editBody(parts.join(""));
        return { ok: true, label: `Changed paragraph ${same + 1} to ${quote(text)}` };
      }
      let label: string;
      if (a.where === "start" || a.where === "end" || !paras.length) {
        const body = open.body.trim();
        host.editBody(!body ? text : a.where === "start" ? `${text}\n\n${body}` : `${body}\n\n${text}`);
        label = `Added ${quote(text)} at the ${a.where === "start" ? "start" : "end"}`;
      } else {
        const p = paras[a.paragraph - 1];
        if (!p) return { ok: false, label: `Add ${quote(text)}`, detail: `There's no paragraph ${a.paragraph}` };
        parts[p.part] = a.where === "before" ? `${text}\n\n${parts[p.part]}` : `${parts[p.part]}\n\n${text}`;
        host.editBody(parts.join(""));
        label = `Added ${quote(text)} ${a.where} paragraph ${a.paragraph}`;
      }
      return { ok: true, label };
    }
    case "rewrite": {
      if (!open) return { ok: false, label: "Rewrite the script", detail: "No script is open" };
      if (!a.body.trim()) return { ok: false, label: "Rewrite the script", detail: "The new text was empty" };
      const ok = await host.confirm("Rewrite The Whole Script?", `The assistant wants to replace all of "${open.title.trim() || "Untitled Script"}" with new text. Undo in the chat puts it back.`, "Rewrite");
      if (!ok) return { ok: false, label: "Rewrite the script", detail: "You said no" };
      host.editBody(a.body.trim());
      return { ok: true, label: "Rewrote the script" };
    }
    case "rename_script": {
      const name = (a.new_title ?? "").trim();
      if (!open || !name) return { ok: false, label: "Rename the script", detail: open ? "No new name" : "No script is open" };
      host.setTitle(name);
      return { ok: true, label: `Renamed it ${quote(name)}` };
    }
    case "new_script": {
      host.newScript(a.title.trim(), a.body);
      const created = host.active();
      if (!created || created.id === open?.id) return { ok: false, label: "Create script", detail: "A new script didn't open" };
      return { ok: true, label: `Created and opened ${quote(created.title.trim() || "Untitled Script")}` };
    }
    case "open_script": {
      const s = findScript(host, a.title);
      if (!s) return { ok: false, label: `Open ${quote(a.title)}`, detail: "Give a title that identifies one script" };
      if (s.id === open?.id) return { ok: false, label: `Open ${quote(a.title)}`, detail: "That script is already open" };
      host.selectScript(s.id);
      return { ok: true, label: `Opened ${quote(s.title.trim() || "Untitled Script")}` };
    }
    case "delete_script": {
      const s = findScript(host, a.title);
      if (!s) return { ok: false, label: `Delete ${quote(a.title)}`, detail: "Give a title that identifies one script" };
      const ok = await host.deleteScript(s.id);
      return ok ? { ok: true, label: `Deleted ${quote(s.title.trim() || "Untitled Script")}` } : { ok: false, label: `Delete ${quote(s.title)}`, detail: "You said no" };
    }
    case "playback": {
      const names = { play: "Started prompting", pause: "Paused", rewind: "Back to the start", back: "Back one line", forward: "Forward one line" };
      if (!(a.command in names)) return { ok: false, label: "Playback", detail: `Unknown command “${a.command}”` };
      host.playback(a.command);
      return { ok: true, label: names[a.command] };
    }
    case "picture": {
      const id = open ? pictureIds(open.body)[a.number - 1] : undefined;
      const img = id ? open?.images?.[id] : undefined;
      if (!id || !img) return { ok: false, label: `Picture ${a.number}`, detail: "There's no picture with that number" };
      const patch: Partial<ScriptImage> = {};
      const said: string[] = [];
      if (typeof a.size === "number") {
        patch.width = Math.min(100, Math.max(10, Math.round(a.size)));
        said.push(`size ${patch.width}%`);
      }
      if (a.position && ["left", "center", "right"].includes(a.position)) {
        patch.align = a.position;
        said.push(a.position === "center" ? "centred" : `on the ${a.position}`);
      }
      if (typeof a.transparency === "number") {
        const t = Math.min(90, Math.max(0, Math.round(a.transparency)));
        patch.opacity = 100 - t;
        said.push(`${t}% transparent`);
      }
      if (!said.length) return { ok: false, label: `Picture ${a.number}`, detail: "Nothing to change" };
      host.updatePicture(id, patch);
      return { ok: true, label: `Picture ${a.number}: ${said.join(", ")}` };
    }
    default:
      return { ok: false, label: "Unknown step", detail: "The model asked for something the app can't do" };
  }
}

export async function planRequest(host: AssistantHost, prompt: string, model: string, earlier: Turn[], pending?: Pending): Promise<Plan> {
  const open = host.active();
  if (pending && (pending.scriptId !== open?.id || pending.updatedAt !== open?.updatedAt)) {
    return reply("chat", "The script changed, so I dropped the pending edit. Please tell me what you'd like to do now.");
  }
  const direct = directRequest(host, prompt, earlier, pending);
  if (direct) return direct;
  if (!model) throw new Error("This request needs a local model. Check that Ollama is running and a model is selected.");
  const body = open?.body;
  const title = open?.title;
  const readOnly = isQuestion(prompt);
  const context = readOnly ? undefined : pending;
  const messages = [
    { role: "system", content: systemPrompt(host, earlier.slice(-6)) + (readOnly ? "\nThis is read-only. Use query for factual questions, chat only for social conversation." : "") },
    ...(context ? [{ role: "user", content: context.request }, { role: "assistant", content: context.question }] : []),
    { role: "user", content: prompt },
  ];
  const tokens = Math.ceil(JSON.stringify(messages).length / 3) + 2048;
  const numCtx = tokens <= 8192 ? 8192 : tokens <= 16384 ? 16384 : 32768;
  const res = await invoke<{ message?: { content?: string } }>("assistant_chat", {
    body: { model, messages, stream: false, think: false, format: readOnly ? READ_ONLY : SCHEMA, keep_alive: "20m", options: { temperature: 0, num_ctx: numCtx } },
  });
  const answer = JSON.parse(res.message?.content ?? "");
  if (open !== host.active() || body !== open?.body || title !== open?.title) {
    return reply("chat", "The open script changed while I was reading. Please ask again.");
  }
  const message = typeof answer?.message === "string" ? answer.message.trim() : "";
  const request = context ? `${context.request}\n${context.question}\n${prompt}` : prompt;
  if (answer?.intent === "chat" || answer?.intent === "query") {
    return reply(answer.intent, message || "Could you rephrase that?");
  }
  if (readOnly) return reply("query", "I couldn't answer that question. Nothing was changed.");
  if (answer?.intent === "clarification") {
    return clarify(host, request, message || "What would you like to change?");
  }
  if (answer?.intent !== "action" || !Array.isArray(answer.actions) || !answer.actions.length) {
    return clarify(host, request, "Could you specify what you want me to change?");
  }
  const actions: AssistantAction[] = answer.actions;
  if (actions.some((a) => a.type === "rename_script") && !/\b(?:rename|name|title|call|retitle)\b/i.test(request)) {
    return reply("chat", "I left the title alone. To change it, ask me to rename the script.");
  }
  if (/\b(?:create|make|write|add|start) (?:me )?(?:a )?new script\b/i.test(request) && actions[0]?.type !== "new_script") {
    return reply("chat", "I couldn't create that script. The open script is unchanged.");
  }
  return act(...actions);
}

// ---------- Chat panel ----------
export function initAssistant(host: AssistantHost) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const panel = $("assistant");
  const log = $("as-log");
  const input = $<HTMLInputElement>("as-input");
  const sendBtn = $<HTMLButtonElement>("as-send");
  const modelSel = $<HTMLSelectElement>("as-model");
  const state = $("as-state");
  const earlier: Turn[] = [];
  let pending: Pending | undefined;
  let options: HTMLElement | undefined;
  let models: string[] = [];
  let busy: { cancelled: boolean } | null = null;
  let lastUndo: HTMLButtonElement | null = null;
  let warmed = "";

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const scrollDown = () => (log.scrollTop = log.scrollHeight);
  const model = () => modelSel.value;

  function setState(text: string, kind: "good" | "bad" | "") {
    state.textContent = text;
    state.className = `pill ${kind}`;
  }

  function intro() {
    log.textContent = "";
    const box = el("div", "as-intro");
    box.append(
      el("p", "as-lead", "Ask about your script or tell me what to change. I'll ask if I need more detail."),
      el("p", "hint", "Runs on this PC with Ollama. Nothing you type leaves your computer."),
    );
    const ideas = el("div", "as-ideas");
    for (const idea of [
      "Make the text bigger and switch to dark mode",
      "How many words are in my script?",
      "Change colours",
      "Add a [PAUSE] cue after the first paragraph",
      "Bold every mention of Panopto",
    ]) {
      const b = el("button", "as-idea", idea);
      b.onclick = () => send(idea);
      ideas.appendChild(b);
    }
    box.appendChild(ideas);
    log.appendChild(box);
  }

  // ---------- Setup: numbered steps until Ollama runs with a model ----------
  const MODEL_CMD = "ollama pull gemma4:e4b";
  let setupKey = "";
  let recheck: number | undefined;

  /** Shows the setup steps, ticking the ones already done. Redrawn only when something changes. */
  function showSetup(installed: boolean, running: boolean) {
    const key = `${installed}${running}`;
    const existing = log.querySelector(".as-setup");
    if (existing && key === setupKey) return;
    setupKey = key;
    const card = el("div", "as-card as-setup");
    card.append(
      el("b", "as-setup-title", running ? "Download a model to finish setting up" : installed ? "Start Ollama to use the assistant" : "Set up the assistant"),
      el("p", "hint", "It runs on this PC with Ollama, a free app. Nothing you type leaves your computer."),
    );
    const steps = el("ol", "as-setup-steps");
    const step = (done: boolean, title: string, detail: string, extra?: HTMLElement) => {
      const li = el("li", done ? "done" : "");
      const num = el("span", "as-num");
      if (done) num.innerHTML = host.icons.check;
      const body = el("div", "as-step-body");
      body.append(el("b", "", title), el("p", "", detail));
      if (extra && !done) body.appendChild(extra);
      li.append(num, body);
      steps.appendChild(li);
    };

    const download = el("button", "btn small primary", "Open The Download Page");
    download.onclick = () => invoke("assistant_open_download").catch((e) => toastIn(card, String(e)));
    step(installed || running, "Install Ollama", installed || running ? "Installed." : "Download it from ollama.com and run the installer.", download);

    const start = el("button", "btn small primary", "Start Ollama");
    start.onclick = async () => {
      start.disabled = true;
      start.textContent = "Starting…";
      try {
        await invoke("assistant_start_ollama");
        window.setTimeout(refreshModels, 2500);
      } catch (e) {
        toastIn(card, String(e));
        start.disabled = false;
        start.textContent = "Start Ollama";
      }
    };
    step(running, "Start Ollama", running ? "Running." : installed ? "It runs in the tray, by the clock. It also starts by itself when Windows starts." : "After installing, it starts by itself and sits in the tray, by the clock.", installed ? start : undefined);

    const cmdRow = el("div", "as-cmd");
    const copy = el("button", "btn small", "Copy");
    copy.onclick = async () => {
      await navigator.clipboard.writeText(MODEL_CMD).catch(() => {});
      copy.textContent = "Copied";
      window.setTimeout(() => (copy.textContent = "Copy"), 1500);
    };
    cmdRow.append(el("code", "", MODEL_CMD), copy);
    step(false, "Download The Model", "Open Command Prompt or PowerShell, paste this and press Enter. It's about 5.5 GB, once.", cmdRow);

    const again = el("button", "btn small", "Check Again");
    again.onclick = () => refreshModels();
    card.append(steps, again, el("p", "as-setup-note", "This panel checks again every few seconds, and turns Ready by itself once everything is set up."));
    existing?.remove();
    log.appendChild(card);
    scrollDown();
  }
  function toastIn(card: HTMLElement, msg: string) {
    card.querySelector(".as-setup-error")?.remove();
    card.appendChild(el("p", "as-setup-error", msg));
  }
  function stopRecheck() {
    clearInterval(recheck);
    recheck = undefined;
  }

  async function refreshModels() {
    if (!log.querySelector(".as-setup")) setState("Checking", "");
    let running = true;
    try {
      models = await invoke<string[]>("assistant_models");
    } catch {
      models = [];
      running = false;
    }
    modelSel.innerHTML = "";
    for (const m of models) modelSel.appendChild(new Option(m, m));
    modelSel.disabled = !models.length;
    if (!models.length) {
      const installed = running || (await invoke<boolean>("assistant_ollama_installed").catch(() => false));
      setState(running ? "No Model" : installed ? "Not Running" : "Not Installed", "bad");
      showSetup(installed, running);
      // Until setup is done, only the steps show: no suggestions, model picker or chat box.
      panel.classList.add("setup");
      if (!recheck && !panel.hidden) recheck = window.setInterval(() => { if (!busy) refreshModels(); }, 4000);
      return;
    }
    stopRecheck();
    log.querySelector(".as-setup")?.remove();
    setupKey = "";
    if (panel.classList.contains("setup")) {
      panel.classList.remove("setup");
      if (!log.childElementCount) intro();
      if (!panel.hidden) input.focus();
    }
    const want = host.settings().assistantModel;
    modelSel.value = models.includes(want) ? want : models.find((m) => m.startsWith("gemma4")) ?? models[0];
    setState("Ready", "good");
    warmUp();
  }

  /** Loads the model in the background, so the first real request doesn't wait for it. */
  function warmUp() {
    const m = model();
    if (!m || warmed === m) return;
    warmed = m;
    // Same context size as a real request: Ollama reloads the model whenever it changes.
    invoke("assistant_chat", { body: { model: m, messages: [], keep_alive: "20m", options: { num_ctx: 8192 } } }).catch(() => (warmed = ""));
  }

  modelSel.onchange = () => {
    host.set("assistantModel", modelSel.value);
    warmUp();
  };

  function stepRow(list: HTMLElement, label: string) {
    const li = el("li", "as-step run");
    const icon = el("span", "as-icon");
    const text = el("span", "as-text", label);
    li.append(icon, text);
    list.appendChild(li);
    scrollDown();
    return {
      done(r: StepResult) {
        li.className = `as-step ${r.ok ? "done" : "fail"}`;
        icon.innerHTML = r.ok ? host.icons.check : host.icons.cross;
        text.textContent = r.label;
        if (r.detail) text.appendChild(el("span", "as-detail", r.detail));
      },
      text,
    };
  }

  function clearPending() {
    pending = undefined;
    options?.remove();
    options = undefined;
  }

  function askFollowUp(card: HTMLElement, answer: Extract<Plan, { intent: "clarification" }>) {
    pending = answer.pending;
    options = el("div", "as-options");
    for (const choice of [...(answer.choices ?? []), "Cancel"]) {
      const button = el("button", "btn small", choice);
      button.onclick = () => send(choice);
      options.appendChild(button);
    }
    card.appendChild(options);
  }

  async function send(prompt: string) {
    prompt = prompt.trim();
    if (!prompt || busy) return;
    log.querySelector(".as-intro")?.remove();
    input.value = "";
    log.appendChild(el("div", "as-msg", prompt));

    const card = el("div", "as-card as-run");
    const steps = el("ul", "as-steps");
    card.appendChild(steps);
    log.appendChild(card);
    const thinking = stepRow(steps, "Reading your request…");
    const run = { cancelled: false };
    busy = run;
    sendBtn.textContent = "Stop";
    const started = performance.now();
    const tick = window.setInterval(() => {
      const secs = Math.round((performance.now() - started) / 1000);
      thinking.text.textContent = secs > 6 ? `Reading your request… ${secs} s (the first one loads the model)` : "Reading your request…";
    }, 1000);

    let answer: Plan;
    try {
      answer = await planRequest(host, prompt, model(), earlier, pending);
    } catch (e) {
      if (run.cancelled) return;
      thinking.done({ ok: false, label: "Couldn't work that out", detail: e === "offline" ? "Ollama isn't running" : String(e) });
      if (e === "offline") refreshModels();
      finish();
      return;
    } finally {
      clearInterval(tick);
    }
    if (run.cancelled) return;
    steps.replaceChildren();
    clearPending();
    if (answer.intent !== "action") {
      steps.remove();
      card.appendChild(el("p", "as-answer", answer.message));
      if (answer.intent === "clarification") askFollowUp(card, answer);
      else earlier.push({ intent: answer.intent, request: prompt, response: short(answer.message, 500) });
      finish();
      return;
    }

    const total = answer.actions.length;
    const results: string[] = [];
    const before = host.snapshot();
    let changed = 0;
    for (const action of answer.actions) {
      if (run.cancelled) break;
      const row = stepRow(steps, "Working…");
      let r: StepResult;
      try {
        r = await runAction(host, action);
      } catch (e) {
        r = { ok: false, label: "A step failed", detail: String(e) };
      }
      row.done(r);
      results.push(r.ok ? r.label : `${r.label} (failed: ${r.detail ?? "unknown"})`);
      if (r.ok) changed++;
    }
    if (changed < total) {
      card.appendChild(el("p", "as-reply", changed ? `Completed ${changed} of ${total} steps.` : "Nothing was changed."));
    }
    earlier.push({ intent: "action", request: short(prompt, 100), response: results.join(". ") });
    if (changed) {
      lastUndo?.remove();
      const undo = el("button", "btn small as-undo");
      undo.innerHTML = `${host.icons.undo}Undo These Changes`;
      undo.onclick = () => {
        clearPending();
        host.restore(before);
        earlier.push({ intent: "action", request: "Undo", response: `Undid "${short(prompt, 80)}".` });
        undo.replaceWith(el("p", "as-undone", "Undone. Everything is back as it was before this request."));
        lastUndo = null;
      };
      card.appendChild(undo);
      lastUndo = undo;
    }
    finish();
  }

  function finish() {
    busy = null;
    sendBtn.textContent = "Send";
    scrollDown();
    input.focus();
  }

  sendBtn.onclick = () => {
    if (busy) {
      busy.cancelled = true;
      clearPending();
      const run = log.querySelector(".as-run:last-of-type .as-step.run");
      run?.classList.replace("run", "fail");
      if (run) run.querySelector(".as-text")!.textContent = "Stopped";
      finish();
      return;
    }
    send(input.value);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!busy) send(input.value);
    }
  });
  $("as-close").onclick = () => close();

  let onClose: (() => void) | null = null;
  function open(closed?: () => void) {
    onClose = closed ?? null;
    panel.hidden = false;
    // Nothing but the status shows until the first check says the assistant is ready.
    if (!models.length) panel.classList.add("setup");
    else if (!log.childElementCount) intro();
    refreshModels();
    input.focus();
  }
  function close() {
    stopRecheck();
    panel.hidden = true;
    onClose?.();
  }
  return { open, close, isOpen: () => !panel.hidden };
}
