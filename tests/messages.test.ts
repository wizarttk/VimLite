import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isCloseCurrentTabMessage,
  isNavigableUrl,
  isOpenNewTabMessage,
} from "../src/messages.ts";

describe("messages", () => {
  it("validates navigable protocols and rejects unsafe schemes", () => {
    assert.equal(isNavigableUrl("https://example.com/path"), true);
    assert.equal(isNavigableUrl("http://localhost:3000"), true);
    assert.equal(isNavigableUrl("file:///C:/test.html"), true);
    assert.equal(isNavigableUrl("javascript:alert(1)"), false);
    assert.equal(isNavigableUrl("data:text/html,hi"), false);
    assert.equal(isNavigableUrl("not-a-url"), false);
  });

  it("validates OPEN_NEW_TAB message shape", () => {
    assert.equal(isOpenNewTabMessage({ type: "OPEN_NEW_TAB", url: "https://a.com" }), true);
    assert.equal(isOpenNewTabMessage({ type: "OTHER", url: "https://a.com" }), false);
    assert.equal(isOpenNewTabMessage({ type: "OPEN_NEW_TAB", url: 123 }), false);
    assert.equal(isOpenNewTabMessage(null), false);
  });

  it("validates CLOSE_CURRENT_TAB message shape", () => {
    assert.equal(isCloseCurrentTabMessage({ type: "CLOSE_CURRENT_TAB" }), true);
    assert.equal(isCloseCurrentTabMessage({ type: "OPEN_NEW_TAB" }), false);
    assert.equal(isCloseCurrentTabMessage(null), false);
  });
});
