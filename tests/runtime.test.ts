import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isContextInvalidatedError,
  sendRuntimeMessage,
} from "../src/content/runtime.ts";

describe("sendRuntimeMessage", () => {
  it("returns immediately on first successful response without sleeping", async () => {
    let attempts = 0;
    const sleeps: number[] = [];

    const res = await sendRuntimeMessage(
      { type: "CLOSE_CURRENT_TAB" },
      {
        send: async () => {
          attempts++;
          return { ok: true };
        },
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.deepEqual(res, { ok: true });
    assert.equal(attempts, 1);
    assert.deepEqual(sleeps, []);
  });

  it("retries transient cold-wake failures and undefined responses before succeeding", async () => {
    let attempts = 0;
    const sleeps: number[] = [];

    const res = await sendRuntimeMessage(
      { type: "CLOSE_CURRENT_TAB" },
      {
        maxAttempts: 3,
        retryDelayMs: 80,
        send: async () => {
          attempts++;
          if (attempts === 1) {
            throw new Error("Could not establish connection. Receiving end does not exist.");
          }
          if (attempts === 2) {
            return undefined;
          }
          return { ok: true };
        },
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.deepEqual(res, { ok: true });
    assert.equal(attempts, 3);
    assert.deepEqual(sleeps, [80, 80]);
  });

  it("does not retry when extension context is invalidated", async () => {
    let attempts = 0;
    const sleeps: number[] = [];

    const res = await sendRuntimeMessage(
      { type: "CLOSE_CURRENT_TAB" },
      {
        maxAttempts: 3,
        retryDelayMs: 80,
        send: async () => {
          attempts++;
          throw new Error("Extension context invalidated.");
        },
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.equal(res.ok, false);
    assert.equal(isContextInvalidatedError(res.error), true);
    assert.equal(attempts, 1);
    assert.deepEqual(sleeps, []);
  });

  it("does not retry deterministic background rejections and surfaces the error", async () => {
    let attempts = 0;
    const sleeps: number[] = [];

    const res = await sendRuntimeMessage(
      { type: "OPEN_NEW_TAB", url: "javascript:void(0)" },
      {
        maxAttempts: 3,
        retryDelayMs: 80,
        send: async () => {
          attempts++;
          return { ok: false, error: "INVALID_URL" };
        },
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.deepEqual(res, { ok: false, error: "INVALID_URL" });
    assert.equal(attempts, 1);
    assert.deepEqual(sleeps, []);
  });

  it("returns last error after exhausting all retry attempts", async () => {
    let attempts = 0;
    const sleeps: number[] = [];

    const res = await sendRuntimeMessage(
      { type: "CLOSE_CURRENT_TAB" },
      {
        maxAttempts: 3,
        retryDelayMs: 80,
        send: async () => {
          attempts++;
          throw new Error("The message port closed before a response was received.");
        },
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.equal(res.ok, false);
    assert.equal(res.error, "The message port closed before a response was received.");
    assert.equal(attempts, 3);
    assert.deepEqual(sleeps, [80, 80]);
  });
});
