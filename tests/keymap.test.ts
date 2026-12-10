import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createKeyHandler,
  MAX_KEY_COUNT,
  type KeyActions,
  type KeyEventLike,
} from "../src/content/keymap.ts";

function makeEvent(
  key: string,
  overrides: Partial<KeyEventLike> = {},
): KeyEventLike & { prevented: boolean; stopped: boolean } {
  const evt = {
    key,
    keyCode: 0,
    isComposing: false,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    prevented: false,
    stopped: false,
    preventDefault() {
      evt.prevented = true;
    },
    stopImmediatePropagation() {
      evt.stopped = true;
    },
    ...overrides,
  };
  return evt;
}

function setup() {
  const log: string[] = [];
  let disabled = false;
  let editable = false;
  let passThrough = false;
  let hintActive = false;
  let clock = 1000;

  const actions: KeyActions = {
    isDisabled: () => disabled,
    isEditable: () => editable,
    blurEditable: () => {
      editable = false;
      log.push("blur");
    },
    isPassThroughActive: () => passThrough,
    enterPassThrough: () => {
      passThrough = true;
      log.push("pass:enter");
    },
    exitPassThrough: () => {
      passThrough = false;
      log.push("pass:exit");
    },
    isHintModeActive: () => hintActive,
    startHints: (newTab) => {
      hintActive = true;
      log.push(newTab ? "hints:new" : "hints:cur");
    },
    exitHints: () => {
      hintActive = false;
      log.push("hints:exit");
    },
    typeHintChar: (ch) => log.push(`hint:${ch}`),
    backspaceHint: () => log.push("hint:bs"),
    scrollDown: (repeat, count = 1) =>
      log.push(count > 1 ? `down:${count}` : repeat ? "down:rep" : "down"),
    scrollUp: (repeat, count = 1) =>
      log.push(count > 1 ? `up:${count}` : repeat ? "up:rep" : "up"),
    scrollLeft: (repeat) => log.push(repeat ? "left:rep" : "left"),
    scrollRight: (repeat) => log.push(repeat ? "right:rep" : "right"),
    scrollHalfDown: (count = 1) => log.push(count > 1 ? `halfDown:${count}` : "halfDown"),
    scrollHalfUp: (count = 1) => log.push(count > 1 ? `halfUp:${count}` : "halfUp"),
    scrollTop: () => log.push("top"),
    scrollBottom: () => log.push("bottom"),
    historyBack: () => log.push("back"),
    historyForward: () => log.push("forward"),
    closeTab: () => log.push("closeTab"),
  };

  const handle = createKeyHandler(actions, () => clock);

  return {
    log,
    handle,
    setDisabled: (v: boolean) => {
      disabled = v;
    },
    setEditable: (v: boolean) => {
      editable = v;
    },
    setHintActive: (v: boolean) => {
      hintActive = v;
    },
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("createKeyHandler", () => {
  it("dispatches j/k/h/l, d/u, G, H/L, x, f/F in normal mode", () => {
    const { log, handle, setHintActive } = setup();

    for (const key of ["j", "k", "h", "l", "d", "u", "G"]) {
      const e = makeEvent(key);
      assert.equal(handle(e), true);
      assert.equal(e.prevented, true);
      assert.equal(e.stopped, true);
    }

    handle(makeEvent("H", { shiftKey: true }));
    handle(makeEvent("L", { shiftKey: true }));
    handle(makeEvent("x"));

    handle(makeEvent("f"));
    setHintActive(false);
    handle(makeEvent("F", { shiftKey: true }));

    assert.deepEqual(log, [
      "down",
      "up",
      "left",
      "right",
      "halfDown",
      "halfUp",
      "bottom",
      "back",
      "forward",
      "closeTab",
      "hints:cur",
      "hints:new",
    ]);
  });

  it("supports numeric count prefix for j/k/d/u with upper cap and timeout reset", () => {
    const { log, handle, advance } = setup();

    // 12j
    assert.equal(handle(makeEvent("1")), true);
    assert.equal(handle(makeEvent("2")), true);
    assert.equal(handle(makeEvent("j")), true);

    // 3d
    assert.equal(handle(makeEvent("3")), true);
    assert.equal(handle(makeEvent("d")), true);

    // 999k -> clamped to MAX_KEY_COUNT
    assert.equal(handle(makeEvent("9")), true);
    assert.equal(handle(makeEvent("9")), true);
    assert.equal(handle(makeEvent("9")), true);
    assert.equal(handle(makeEvent("k")), true);

    // Count expires after timeout -> falls back to 1
    assert.equal(handle(makeEvent("4")), true);
    advance(2000);
    assert.equal(handle(makeEvent("u")), true);

    // Bare 0 is not swallowed
    assert.equal(handle(makeEvent("0")), false);

    // Non-scroll key clears pending count
    assert.equal(handle(makeEvent("5")), true);
    assert.equal(handle(makeEvent("h")), true);
    assert.equal(handle(makeEvent("j")), true);

    assert.deepEqual(log, [
      "down:12",
      "halfDown:3",
      `up:${MAX_KEY_COUNT}`,
      "halfUp",
      "left",
      "down",
    ]);
  });

  it("passes repeat flag for directional scroll and ignores repeats on H/L/x/i/f/F", () => {
    const { log, handle } = setup();

    handle(makeEvent("j", { repeat: false }));
    handle(makeEvent("j", { repeat: true }));
    handle(makeEvent("H", { shiftKey: true, repeat: true }));
    handle(makeEvent("L", { shiftKey: true, repeat: true }));
    handle(makeEvent("x", { repeat: true }));
    handle(makeEvent("i", { repeat: true }));
    handle(makeEvent("f", { repeat: true }));
    handle(makeEvent("F", { shiftKey: true, repeat: true }));

    assert.deepEqual(log, ["down", "down:rep"]);
  });

  it("handles gg sequence within timeout and resets after timeout or other key", () => {
    const { log, handle, advance } = setup();

    // Quick gg -> top
    assert.equal(handle(makeEvent("g")), true);
    advance(200);
    assert.equal(handle(makeEvent("g")), true);
    assert.deepEqual(log, ["top"]);

    // Expired g + g -> only primes g again, does not scroll top
    handle(makeEvent("g"));
    advance(600);
    handle(makeEvent("g"));
    assert.deepEqual(log, ["top"]);

    // Pending g followed by j -> executes j immediately
    advance(100);
    handle(makeEvent("j"));
    assert.deepEqual(log, ["top", "down"]);
  });

  it("ignores IME composition and modifier combinations", () => {
    const { log, handle } = setup();

    assert.equal(handle(makeEvent("j", { isComposing: true })), false);
    assert.equal(handle(makeEvent("j", { keyCode: 229 })), false);
    assert.equal(handle(makeEvent("f", { ctrlKey: true })), false);
    assert.equal(handle(makeEvent("x", { ctrlKey: true })), false);
    assert.equal(handle(makeEvent("j", { ctrlKey: true })), false);
    assert.equal(handle(makeEvent("k", { ctrlKey: true })), false);
    assert.equal(handle(makeEvent("j", { metaKey: true })), false);
    assert.equal(handle(makeEvent("k", { altKey: true })), false);
    assert.deepEqual(log, []);
  });

  it("does not intercept typing in editable elements except Escape to blur", () => {
    const { log, handle, setEditable } = setup();
    setEditable(true);

    const j = makeEvent("j");
    assert.equal(handle(j), false);
    assert.equal(j.prevented, false);

    const hUpper = makeEvent("H", { shiftKey: true });
    assert.equal(handle(hUpper), false);

    const esc = makeEvent("Escape");
    assert.equal(handle(esc), true);
    assert.equal(esc.prevented, true);
    assert.deepEqual(log, ["blur"]);

    // After blur, j works normally
    assert.equal(handle(makeEvent("j")), true);
    assert.deepEqual(log, ["blur", "down"]);
  });

  it("routes keys exclusively to hint mode when active", () => {
    const { log, handle } = setup();

    handle(makeEvent("f"));
    assert.equal(handle(makeEvent("Shift")), false);
    assert.equal(handle(makeEvent("a")), true);
    assert.equal(handle(makeEvent("Backspace")), true);
    assert.equal(handle(makeEvent("Escape")), true);

    assert.deepEqual(log, ["hints:cur", "hint:a", "hint:bs", "hints:exit"]);

    // Modifier shortcut while in hint mode exits hints without blocking browser
    handle(makeEvent("f"));
    const ctrlT = makeEvent("t", { ctrlKey: true });
    assert.equal(handle(ctrlT), false);
    assert.equal(ctrlT.prevented, false);
    assert.deepEqual(log.slice(-2), ["hints:cur", "hints:exit"]);
  });

  it("supports i pass-through mode and exits only on bare Escape", () => {
    const { log, handle } = setup();

    const enter = makeEvent("i");
    assert.equal(handle(enter), true);
    assert.equal(enter.prevented, true);

    // All single keys and Ctrl combos pass straight through to the webpage while active
    for (const key of ["j", "f", "x", "g"]) {
      const evt = makeEvent(key);
      assert.equal(handle(evt), false);
      assert.equal(evt.prevented, false);
    }
    assert.equal(handle(makeEvent("j", { ctrlKey: true })), false);

    // Shift+Escape does not exit pass-through
    const shiftEsc = makeEvent("Escape", { shiftKey: true });
    assert.equal(handle(shiftEsc), false);

    // Bare Escape exits pass-through
    const esc = makeEvent("Escape");
    assert.equal(handle(esc), true);
    assert.equal(esc.prevented, true);

    // Normal shortcuts resume immediately
    assert.equal(handle(makeEvent("j")), true);
    assert.deepEqual(log, ["pass:enter", "pass:exit", "down"]);
  });

  it("passes all keys through when domain is disabled", () => {
    const { log, handle, setDisabled } = setup();
    setDisabled(true);

    for (const key of ["j", "f", "i", "x", "Escape"]) {
      const evt = makeEvent(key);
      assert.equal(handle(evt), false);
      assert.equal(evt.prevented, false);
    }
    assert.deepEqual(log, []);
  });

  it("does not intercept Escape in normal mode", () => {
    const { log, handle } = setup();

    const esc = makeEvent("Escape");
    assert.equal(handle(esc), false);
    assert.equal(esc.prevented, false);
    assert.deepEqual(log, []);
  });
});
