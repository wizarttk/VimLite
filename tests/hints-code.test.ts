import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_HINT_CHARSET, generateHintCodes } from "../src/content/hints-code.ts";

describe("generateHintCodes", () => {
  it("returns empty array for count <= 0", () => {
    assert.deepEqual(generateHintCodes(0), []);
    assert.deepEqual(generateHintCodes(-3), []);
  });

  it("returns single-letter codes when count <= charset length", () => {
    const codes = generateHintCodes(DEFAULT_HINT_CHARSET.length);
    assert.equal(codes.length, DEFAULT_HINT_CHARSET.length);
    for (const code of codes) {
      assert.equal(code.length, 1);
    }
  });

  it("generates unique, strictly prefix-free codes across scales", () => {
    for (const count of [1, 2, 14, 15, 28, 50, 196, 500]) {
      const codes = generateHintCodes(count);
      assert.equal(codes.length, count, `expected ${count} codes`);

      const unique = new Set(codes);
      assert.equal(unique.size, count, `expected ${count} unique codes`);

      const sorted = [...codes].sort();
      for (let i = 1; i < sorted.length; i++) {
        assert.equal(
          sorted[i].startsWith(sorted[i - 1]),
          false,
          `prefix collision: "${sorted[i - 1]}" is a prefix of "${sorted[i]}" (count=${count})`,
        );
      }
    }
  });

  it("deduplicates custom charset and rejects charsets with < 2 unique chars", () => {
    const codes = generateHintCodes(4, "AABBA");
    assert.equal(codes.length, 4);
    assert.deepEqual(codes, ["aa", "ab", "ba", "bb"]);

    assert.throws(() => generateHintCodes(3, "aaaa"), /at least 2 unique/);
  });
});
