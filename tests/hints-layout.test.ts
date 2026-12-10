import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findMicroSeparatedClickPosition,
  findSeparatedBadgePosition,
  pickFirstVisibleRect,
  shouldOpenHintInNewTab,
  shouldPruneSubtree,
} from "../src/content/hints.ts";

describe("findSeparatedBadgePosition", () => {
  it("avoids click badges occupying the primary top-center anchor", () => {
    const region = { x: 100, y: 100, width: 400, height: 300 };
    const badgeW = 32;
    const badgeH = 20;

    // Occupy the top-center anchor of the region
    const occupied = [{ x: 284, y: 90, width: 32, height: 18 }];
    const [bx, by] = findSeparatedBadgePosition(region, badgeW, badgeH, occupied, 1280, 800);

    const noOverlap =
      bx + badgeW <= occupied[0].x ||
      occupied[0].x + occupied[0].width <= bx ||
      by + badgeH <= occupied[0].y ||
      occupied[0].y + occupied[0].height <= by;

    assert.equal(noOverlap, true, `expected separated badge, got (${bx}, ${by})`);
  });

  it("stays strictly inside viewport bounds", () => {
    const region = { x: 0, y: 0, width: 300, height: 200 };
    const [bx, by] = findSeparatedBadgePosition(region, 32, 20, [], 1280, 800);

    assert.ok(bx >= 2 && bx + 32 <= 1278);
    assert.ok(by >= 2 && by + 20 <= 798);
  });
});

describe("findMicroSeparatedClickPosition", () => {
  it("keeps exact position when there is no overlap", () => {
    const [bx, by] = findMicroSeparatedClickPosition(120, 80, 26, 18, [], 1280, 800);
    assert.deepEqual([bx, by], [120, 80]);
  });

  it("nudges slightly to avoid overlapping an adjacent click badge", () => {
    const occupied = [{ x: 120, y: 80, width: 26, height: 18 }];
    const [bx, by] = findMicroSeparatedClickPosition(122, 82, 26, 18, occupied, 1280, 800);

    const noOverlap =
      bx + 26 <= occupied[0].x ||
      occupied[0].x + occupied[0].width <= bx ||
      by + 18 <= occupied[0].y ||
      occupied[0].y + occupied[0].height <= by;

    assert.equal(noOverlap, true, `expected micro-separated badge, got (${bx}, ${by})`);
    assert.ok(Math.abs(bx - 122) <= 28 && Math.abs(by - 82) <= 20);
  });
});

describe("shouldOpenHintInNewTab", () => {
  it("opens in background new tab when final hint character is uppercase in f mode", () => {
    assert.equal(shouldOpenHintInNewTab(false, "a"), false);
    assert.equal(shouldOpenHintInNewTab(false, "A"), true);
    assert.equal(shouldOpenHintInNewTab(true, "a"), true);
    assert.equal(shouldOpenHintInNewTab(true, "A"), true);
  });
});

describe("pickFirstVisibleRect", () => {
  it("picks the first visible line rect for wrapped inline links", () => {
    const rects = [
      // First line scrolled off top
      { left: 200, top: -30, right: 420, bottom: -10, width: 220, height: 20 },
      // Tiny empty line box artifact
      { left: 200, top: 10, right: 201, bottom: 30, width: 1, height: 20 },
      // First actually visible wrapped line box
      { left: 40, top: 18, right: 190, bottom: 38, width: 150, height: 20 },
      // Second wrapped line box
      { left: 40, top: 42, right: 120, bottom: 62, width: 80, height: 20 },
    ];

    const picked = pickFirstVisibleRect(rects, 0, 0, 1280, 800);
    assert.deepEqual(picked, { x: 40, y: 18, width: 150, height: 20 });
  });

  it("applies iframe offset when filtering visible line boxes", () => {
    const rects = [
      { left: 10, top: 20, right: 110, bottom: 40, width: 100, height: 20 },
    ];
    const picked = pickFirstVisibleRect(rects, 300, 100, 1280, 800);
    assert.deepEqual(picked, { x: 310, y: 120, width: 100, height: 20 });
  });
});

describe("shouldPruneSubtree", () => {
  it("prunes non-rendered tags, closed dialogs, inline display:none, and CSS display:none subtrees", () => {
    assert.equal(
      shouldPruneSubtree({
        tagName: "SCRIPT",
        clientRectCount: 0,
        getComputedDisplay: () => "none",
      }),
      true,
    );
    assert.equal(
      shouldPruneSubtree({
        tagName: "DIALOG",
        dialogOpen: false,
        clientRectCount: 0,
        getComputedDisplay: () => "none",
      }),
      true,
    );
    assert.equal(
      shouldPruneSubtree({
        tagName: "DIV",
        inlineDisplay: "none",
        clientRectCount: 0,
        getComputedDisplay: () => {
          throw new Error("should not call getComputedStyle on inline display:none");
        },
      }),
      true,
    );
    assert.equal(
      shouldPruneSubtree({
        tagName: "DIV",
        hidden: true,
        hiddenAttr: "",
        clientRectCount: 0,
        getComputedDisplay: () => "none",
      }),
      true,
    );
    assert.equal(
      shouldPruneSubtree({
        tagName: "SECTION",
        clientRectCount: 0,
        getComputedDisplay: () => "none",
      }),
      true,
    );
  });

  it("never prunes display:contents, fixed/sticky containers, open dialogs, or hidden=until-found", () => {
    assert.equal(
      shouldPruneSubtree({
        tagName: "DIV",
        clientRectCount: 0,
        getComputedDisplay: () => "contents",
      }),
      false,
    );
    assert.equal(
      shouldPruneSubtree({
        tagName: "NAV",
        clientRectCount: 0,
        getComputedDisplay: () => "flex",
      }),
      false,
    );
    assert.equal(
      shouldPruneSubtree({
        tagName: "DIALOG",
        dialogOpen: true,
        clientRectCount: 1,
        getComputedDisplay: () => "block",
      }),
      false,
    );
    assert.equal(
      shouldPruneSubtree({
        tagName: "DIV",
        hidden: true,
        hiddenAttr: "until-found",
        clientRectCount: 1,
        getComputedDisplay: () => "block",
      }),
      false,
    );
  });
});
