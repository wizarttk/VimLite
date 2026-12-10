import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeCountedDistance,
  MAX_COUNTED_SCROLL_PX,
  MAX_SCROLL_COUNT,
  stepCriticallyDampedSpring,
} from "../src/content/scroll.ts";

describe("stepCriticallyDampedSpring", () => {
  it("converges monotonically to exact target with zero overshoot", () => {
    let rem = 450;
    let vel = 0;
    let totalMoved = 0;

    for (let frame = 0; frame < 60 && (rem !== 0 || vel !== 0); frame++) {
      const [delta, nextRem, nextVel] = stepCriticallyDampedSpring(rem, vel, 20, 1 / 60);
      assert.ok(delta >= 0, `expected non-negative delta, got ${delta}`);
      assert.ok(nextRem >= 0, `expected no overshoot (nextRem >= 0), got ${nextRem}`);
      totalMoved += delta;
      rem = nextRem;
      vel = nextVel;
    }

    assert.equal(rem, 0);
    assert.equal(vel, 0);
    assert.ok(Math.abs(totalMoved - 450) < 1e-6, `totalMoved=${totalMoved}`);
  });

  it("is refresh-rate invariant between 60Hz and 120Hz", () => {
    let rem60 = 180;
    let vel60 = 0;
    for (let i = 0; i < 6; i++) {
      [, rem60, vel60] = stepCriticallyDampedSpring(rem60, vel60, 24, 1 / 60);
    }

    let rem120 = 180;
    let vel120 = 0;
    for (let i = 0; i < 12; i++) {
      [, rem120, vel120] = stepCriticallyDampedSpring(rem120, vel120, 24, 1 / 120);
    }

    assert.ok(Math.abs(rem60 - rem120) < 1e-6, `60Hz=${rem60} vs 120Hz=${rem120}`);
    assert.ok(Math.abs(vel60 - vel120) < 1e-6, `60Hz vel=${vel60} vs 120Hz vel=${vel120}`);
  });
});

describe("computeCountedDistance", () => {
  it("scales unit distance by count and enforces both count and pixel caps", () => {
    assert.equal(computeCountedDistance(90, 1), 90);
    assert.equal(computeCountedDistance(90, 5), 450);
    assert.equal(computeCountedDistance(90, 200), 90 * MAX_SCROLL_COUNT);
    assert.equal(computeCountedDistance(500, 40), MAX_COUNTED_SCROLL_PX);
  });
});
