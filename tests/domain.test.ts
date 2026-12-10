import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractHostKey,
  isHostDisabled,
  toggleHostDisabled,
} from "../src/domain.ts";

describe("domain helpers", () => {
  it("extracts normalized host keys for web/file URLs and ignores browser internal URLs", () => {
    assert.equal(extractHostKey("https://GitHub.com/gdh1995/vimium-c"), "github.com");
    assert.equal(extractHostKey("http://localhost:3000/app"), "localhost");
    assert.equal(extractHostKey("file:///C:/Users/test/index.html"), "file://");
    assert.equal(extractHostKey("chrome://extensions/"), "");
    assert.equal(extractHostKey("edge://settings/"), "");
    assert.equal(extractHostKey("about:blank"), "");
  });

  it("toggles and checks disabled hosts without duplicates", () => {
    let list: string[] = [];
    assert.equal(isHostDisabled(list, "github.com"), false);

    list = toggleHostDisabled(list, "github.com", false);
    assert.deepEqual(list, ["github.com"]);
    assert.equal(isHostDisabled(list, "github.com"), true);

    // Toggling off again does not duplicate
    list = toggleHostDisabled(["GitHub.com", "figma.com"], "github.com", false);
    assert.deepEqual(list, ["figma.com", "github.com"]);

    // Re-enable removes only that domain
    list = toggleHostDisabled(list, "github.com", true);
    assert.deepEqual(list, ["figma.com"]);
    assert.equal(isHostDisabled(list, "github.com"), false);
  });
});
