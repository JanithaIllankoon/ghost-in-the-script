import assert from "node:assert/strict";
import test from "node:test";
import { planRequest, runAction } from "../src/controls/assistant.ts";
import { WELCOME_SCRIPT, WELCOME_TITLE } from "../src/shared/sample.ts";
import { DEFAULT_SETTINGS } from "../src/shared/types.ts";

function editor(body = WELCOME_SCRIPT) {
  let current = { id: "1", title: WELCOME_TITLE, body };
  const scripts = [current];
  const settings = { ...DEFAULT_SETTINGS };
  return {
    active: () => current,
    scripts: () => scripts,
    settings: () => settings,
    set(key, value) { settings[key] = value; },
    countWords: () => 215,
    fonts: ["DM Sans"],
    editBody: (body) => { current.body = body; },
    newScript(title, body) {
      current = { id: String(scripts.length + 1), title, body };
      scripts.push(current);
    },
  };
}

async function apply(host, prompt) {
  const { actions } = await planRequest(host, prompt, "", []);
  assert.equal(actions.length, 1);
  return runAction(host, actions[0]);
}

test("a greeting leaves the script alone and a cue changes only the quoted words", async () => {
  const host = editor();
  const greeting = await planRequest(host, "hi", "", []);
  assert.deepEqual(greeting.actions, []);
  assert.equal(host.active().title, WELCOME_TITLE);
  const result = await apply(host, 'make "hi there" in first paragraph a cue');
  assert.ok(result.ok);
  assert.equal(host.active().body, WELCOME_SCRIPT.replace("Hi there", "[Hi there]"));
});

test("creating twice opens separate empty scripts and where reports the active one", async () => {
  const host = editor();
  for (let i = 2; i <= 3; i++) {
    const result = await apply(host, "create a new script");
    assert.ok(result.ok);
    assert.equal(host.scripts().length, i);
    assert.deepEqual(host.active(), { id: String(i), title: "", body: "" });
    assert.equal(host.scripts()[0].body, WELCOME_SCRIPT);
    const where = await planRequest(host, "where?", "", []);
    assert.deepEqual(where.actions, []);
    assert.match(where.message, /Untitled Script/);
  }
  assert.ok((await apply(host, 'Please create a new script called "Demo".')).ok);
  assert.equal(host.active().title, "Demo");
});

test("underlining keeps the period, case and existing formatting", async () => {
  const host = editor();
  const prompt = 'underline this "There are three ways to scroll."';
  assert.ok((await apply(host, prompt)).ok);
  assert.equal((await apply(host, prompt)).ok, false);
  assert.equal(host.active().body, WELCOME_SCRIPT.replace("There are three ways to scroll.", "__There are three ways to scroll.__"));
});

test("paragraph scope never falls back to a different paragraph", async () => {
  const host = editor("Hi there\n\n[Hi there] HI THERE!\n\nBye");
  assert.ok((await apply(host, 'make "hi there" a cue in the second paragraph')).ok);
  assert.equal((await apply(host, 'bold "Hi there" in paragraph 3')).ok, false);
  assert.equal((await apply(host, 'bold "Hi there" in paragraph 4')).ok, false);
  assert.equal(host.active().body, "Hi there\n\n[Hi there] [HI THERE]!\n\nBye");
});

test("every mention keeps source casing, skips cues and avoids partial words", async () => {
  const host = editor("[Panopto] Panopto and PanoptoPlus\n\n**Panopto** or panopto.");
  const result = await apply(host, "Bold every mention of Panopto");
  assert.ok(result.ok);
  assert.equal(host.active().body, "[Panopto] **Panopto** and PanoptoPlus\n\n**Panopto** or **panopto**.");
});

test("literal punctuation and apostrophes survive formatting", async () => {
  const host = editor("That's it. Ctrl + Alt + Space!");
  assert.ok((await apply(host, 'highlight "that\'s it."')).ok);
  assert.ok((await apply(host, "underline “Ctrl + Alt + Space”")).ok);
  assert.equal(host.active().body, "==That's it.== __Ctrl + Alt + Space__!");
});

test("an empty, ambiguous or already open title cannot select a script", async () => {
  const host = editor();
  host.newScript("Second Script", "");
  for (const title of ["", "Script", "Second Script"]) {
    assert.equal((await runAction(host, { type: "open_script", title })).ok, false);
  }
});

test("a misleading model reply cannot report success or redirect an edit", async (t) => {
  const host = editor();
  let answer;
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async () => ({ message: { content: JSON.stringify(answer) } }) } };
  t.after(() => { delete globalThis.window; });
  answer = { intent: "action", actions: [{ type: "open_script", title: WELCOME_TITLE }], message: "Created a script!" };
  const create = await planRequest(host, "Create a new script about birds", "mock", []);
  assert.deepEqual(create.actions, []);
  assert.match(create.message, /couldn't create/);
  answer = { intent: "action", actions: [{ type: "rename_script", new_title: "Morning" }] };
  assert.deepEqual((await planRequest(host, "good morning", "mock", [])).actions, []);
  answer = { intent: "action", actions: [{ type: "set", key: "speed", value: 32 }], message: "Created a script!" };
  assert.deepEqual(await planRequest(host, "go a little faster", "mock", []), { intent: "action", actions: answer.actions });
  const pending = planRequest(host, "go a little faster", "mock", []);
  host.newScript("Other", "");
  assert.deepEqual((await pending).actions, []);
});

test("chat and word-count questions work without a model", async () => {
  const host = editor();
  assert.equal((await planRequest(host, "hello!", "", [])).intent, "chat");
  const count = await planRequest(host, "How many words are in my script?", "", []);
  assert.equal(count.intent, "query");
  assert.match(count.message, /215 words/);
  assert.deepEqual(count.actions, []);
});

test("a colour change waits for both details in either order", async () => {
  for (const [first, second] of [["background", "#ff8800"], ["#ff8800", "Background"]]) {
    const host = editor();
    const target = await planRequest(host, "Change colors", "", []);
    assert.equal(target.intent, "clarification");
    assert.deepEqual(target.actions, []);
    const next = await planRequest(host, first, "", [], target.pending);
    assert.equal(next.intent, "clarification");
    assert.deepEqual(next.actions, []);
    assert.equal(host.settings().bgColor, DEFAULT_SETTINGS.bgColor);
    const resolved = await planRequest(host, second, "", [], next.pending);
    assert.deepEqual(resolved.actions, [{ type: "set", key: "bgColor", value: "#ff8800" }]);
    assert.ok((await runAction(host, resolved.actions[0])).ok);
    assert.equal(host.settings().bgColor, "#ff8800");
    assert.equal(host.settings().textColor, DEFAULT_SETTINGS.textColor);
  }
});

test("a single reply can supply both the target and colour", async () => {
  const host = editor();
  const { pending } = await planRequest(host, "Could you change colours?", "", []);
  for (const [answer, key] of [["the text", "textColor"], ["cues", "cueColor"], ["highlights", "highlightColor"], ["reading guide", "guideColor"]]) {
    const result = await planRequest(host, answer + " to #00AAFF", "", [], pending);
    assert.deepEqual(result.actions, [{ type: "set", key, value: "#00aaff" }]);
  }
});

test("invalid colours, cancellation and switching scripts cannot apply pending edits", async () => {
  const host = editor();
  const { pending } = await planRequest(host, "Change the text colour", "", []);
  const invalid = await planRequest(host, "#zzzzzz", "", [], pending);
  assert.equal(invalid.intent, "clarification");
  assert.equal(invalid.pending.colour.key, "textColor");
  const cancel = await planRequest(host, "never mind", "", [], pending);
  assert.equal(cancel.pending, undefined);
  assert.deepEqual(cancel.actions, []);
  const other = await planRequest(host, "create a new script", "", [], pending);
  assert.equal(other.actions[0].type, "new_script");
  host.newScript("Other", "");
  const stale = await planRequest(host, "#ff8800", "", [], pending);
  assert.deepEqual(stale.actions, []);
  assert.equal(stale.pending, undefined);
});

test("a question cannot trigger an edit, even when the model returns actions", async (t) => {
  const host = editor();
  const actions = [{ type: "set", key: "speed", value: 100 }];
  let answer;
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async () => ({ message: { content: JSON.stringify(answer) } }) } };
  t.after(() => { delete globalThis.window; });
  for (const intent of ["chat", "query", "clarification", "unknown"]) {
    answer = { intent, message: "What speed would you like?", actions };
    assert.deepEqual((await planRequest(host, "adjust scrolling", "mock", [])).actions, []);
  }
  answer = { intent: "action", message: "", actions };
  assert.deepEqual((await planRequest(host, "How do I go faster?", "mock", [])).actions, []);
  assert.deepEqual((await planRequest(host, "Could you explain how to change speed?", "mock", [])).actions, []);
  assert.deepEqual((await planRequest(host, "Can you set the speed to 100?", "mock", [])).actions, actions);
});

test("Gemma gets the original request and clarification with a short answer", async (t) => {
  const host = editor();
  const requests = [];
  const actions = [{ type: "set", key: "fontSize", value: 50 }];
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async (_, { body }) => {
    requests.push(body.messages);
    const answer = requests.length === 1
      ? { intent: "clarification", message: "Which size?", actions: [] }
      : { intent: "action", message: "", actions };
    return { message: { content: JSON.stringify(answer) } };
  } } };
  t.after(() => { delete globalThis.window; });
  const first = await planRequest(host, "Adjust the font size", "mock", []);
  const next = await planRequest(host, "50", "mock", [], first.pending);
  assert.deepEqual(requests[1].slice(1).map((m) => m.content), ["Adjust the font size", "Which size?", "50"]);
  assert.deepEqual(next.actions, actions);
});
