import { isNavigableUrl } from "../messages.ts";
import {
  getLockedScrollContainer,
  hasScrollableOverflow,
  isOverflowScrollable,
  isRootScroller,
  isTextInputElement,
  setLockedScrollContainer,
} from "./dom.ts";
import { DEFAULT_HINT_CHARSET, generateHintCodes } from "./hints-code.ts";
import { hasExtensionRuntime, sendRuntimeMessage } from "./runtime.ts";
import { cancelScrollAnimation } from "./scroll.ts";

const MAX_HINTS = 800;
const MIN_SCROLL_REGION_W = 60;
const MIN_SCROLL_REGION_H = 48;
const FLASH_DURATION_MS = 420;

const CLICKABLE_SELECTOR = [
  "a",
  "area[href]",
  "button",
  "input:not([type='hidden'])",
  "textarea",
  "select",
  "summary",
  "details",
  "label",
  "video[controls]",
  "audio[controls]",
  "[role='button']",
  "[role='link']",
  "[role='tab']",
  "[role='menuitem']",
  "[role='menuitemcheckbox']",
  "[role='menuitemradio']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='option']",
  "[role='switch']",
  "[role='treeitem']",
  "[role='gridcell']",
  "[role='combobox']",
  "[role='slider']",
  "[role='searchbox']",
  "[role='spinbutton']",
  "[onclick]",
  "[onmousedown]",
  "[jsaction]",
  "[data-href]",
  "[data-action]",
  "[tabindex]:not([tabindex='-1'])",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");

const INTERACTIVE_TAGS = new Set([
  "A",
  "AREA",
  "BUTTON",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "SUMMARY",
  "DETAILS",
  "LABEL",
]);

const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "checkbox",
  "radio",
  "option",
  "switch",
  "treeitem",
  "gridcell",
  "combobox",
  "slider",
  "searchbox",
  "spinbutton",
]);

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "META",
  "LINK",
  "HEAD",
  "TITLE",
  "BR",
  "HR",
  "WBR",
  "PATH",
  "CIRCLE",
  "RECT",
  "LINE",
  "POLYLINE",
  "POLYGON",
  "ELLIPSE",
  "DEFS",
  "CLIPPATH",
  "MASK",
  "LINEARGRADIENT",
  "RADIALGRADIENT",
  "STOP",
  "USE",
  "SYMBOL",
  "G",
]);

const HINT_CSS = `
:host {
  all: initial;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  overflow: visible !important;
  pointer-events: none !important;
  z-index: 2147483647 !important;
}
.h {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 1;
  box-sizing: border-box;
  padding: 1px 4px;
  border-radius: 3px;
  border: 1px solid #c38a22;
  background: linear-gradient(180deg, #fff785 0%, #ffc542 100%);
  color: #2c1e04;
  font: 700 11px/1.25 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
  white-space: nowrap;
  user-select: none;
  pointer-events: none;
  contain: layout style;
}
.h[data-new-tab="1"] {
  border-color: #2f7d4d;
  background: linear-gradient(180deg, #c8ffd4 0%, #6ee79c 100%);
  color: #0b2e19;
}
.h[data-scroll="1"] {
  z-index: 2;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1.5px solid #ffffff;
  background: linear-gradient(180deg, #8b5cf6 0%, #6d28d9 100%);
  color: #ffffff;
  box-shadow: 0 2px 6px rgba(109, 40, 217, 0.48), 0 0 0 1px rgba(109, 40, 217, 0.35);
}
.rbox {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 0;
  box-sizing: border-box;
  border: 1.5px dashed rgba(124, 58, 237, 0.78);
  border-radius: 5px;
  background: rgba(139, 92, 246, 0.05);
  pointer-events: none;
  contain: layout style;
}
.rbox[data-locked="1"] {
  border-style: solid;
  border-width: 2px;
  border-color: rgba(124, 58, 237, 0.96);
  background: rgba(139, 92, 246, 0.11);
}
.rflash {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 2;
  box-sizing: border-box;
  border: 2px solid #7c3aed;
  border-radius: 6px;
  background: rgba(139, 92, 246, 0.14);
  pointer-events: none;
  animation: vflash ${FLASH_DURATION_MS}ms ease-out forwards;
}
@keyframes vflash {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
.pt {
  position: fixed;
  right: 12px;
  bottom: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.88);
  color: #f8fafc;
  font: 700 11px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: 0.06em;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.32);
  pointer-events: none;
  user-select: none;
}
.pt::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #f59e0b;
}
.h[hidden],
.rbox[hidden] {
  display: none;
}
.m {
  opacity: 0.38;
}
`;

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PruneInspectable {
  tagName: string;
  hidden?: boolean;
  hiddenAttr?: string | null;
  inlineDisplay?: string;
  dialogOpen?: boolean;
  clientRectCount: number;
  getComputedDisplay(): string;
}

interface Candidate {
  kind: "click" | "scroll";
  el: Element;
  x: number;
  y: number;
  width: number;
  height: number;
  priority?: number;
  box?: RectBox;
}

interface ActiveHint {
  kind: "click" | "scroll";
  code: string;
  el: Element;
  badge: HTMLSpanElement;
  matchedEl: HTMLSpanElement;
  restEl: HTMLSpanElement;
  frameEl: HTMLDivElement | null;
}

let sharedSheet: CSSStyleSheet | null = null;
let hostEl: HTMLDivElement | null = null;
let flashHostEl: HTMLDivElement | null = null;
let passHostEl: HTMLDivElement | null = null;
let flashTimer = 0;
let activeHints: ActiveHint[] = [];
let typed = "";
let openInNewTabMode = false;
let active = false;
let passThroughActive = false;

function getHintSheet(): CSSStyleSheet {
  if (!sharedSheet) {
    sharedSheet = new CSSStyleSheet();
    sharedSheet.replaceSync(HINT_CSS);
  }
  return sharedSheet;
}

function isDisabled(el: Element): boolean {
  if (
    (el instanceof HTMLButtonElement ||
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement) &&
    el.disabled
  ) {
    return true;
  }
  return el.getAttribute("aria-disabled") === "true";
}

function isSameOrRelated(hit: Element | null, target: Element): boolean {
  if (!hit) return false;
  if (hit === target || target.contains(hit) || hit.contains(target)) {
    return true;
  }
  let root = target.getRootNode();
  while (root instanceof ShadowRoot) {
    const host = root.host;
    if (hit === host || host.contains(hit) || hit.contains(host)) {
      return true;
    }
    root = host.getRootNode();
  }
  return false;
}

export function getClickPriority(el: Element): number {
  if (isTextInputElement(el)) {
    return 4;
  }
  if (
    el.tagName === "A" ||
    el.tagName === "AREA" ||
    el.tagName === "BUTTON" ||
    el.getAttribute("role") === "button" ||
    el.getAttribute("role") === "link"
  ) {
    return 3;
  }
  if (
    el.tagName === "LABEL" ||
    (el.hasAttribute("tabindex") && !INTERACTIVE_TAGS.has(el.tagName))
  ) {
    return 1;
  }
  return 2;
}

function isInteractiveControl(el: Element): boolean {
  if (INTERACTIVE_TAGS.has(el.tagName) || isTextInputElement(el)) {
    return true;
  }
  if (el.hasAttribute("onclick") || el.hasAttribute("data-href")) {
    return true;
  }
  const role = el.getAttribute("role");
  return role !== null && INTERACTIVE_ROLES.has(role);
}

function getParentAcrossShadow(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

export function pickFirstVisibleRect(
  rects: ArrayLike<RectLike>,
  offsetX: number,
  offsetY: number,
  vw: number,
  vh: number,
): RectBox | null {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const left = r.left + offsetX;
    const top = r.top + offsetY;
    const right = r.right + offsetX;
    const bottom = r.bottom + offsetY;
    if (
      r.width >= 2 &&
      r.height >= 2 &&
      bottom > 0 &&
      top < vh &&
      right > 0 &&
      left < vw
    ) {
      return { x: left, y: top, width: r.width, height: r.height };
    }
  }
  return null;
}

function getVisibleElementRect(
  el: Element,
  offsetX: number,
  offsetY: number,
  vw: number,
  vh: number,
  precomputedClientRects?: ArrayLike<RectLike>,
): RectBox | null {
  const firstRect = pickFirstVisibleRect(
    precomputedClientRects ?? el.getClientRects(),
    offsetX,
    offsetY,
    vw,
    vh,
  );
  if (firstRect) {
    return firstRect;
  }

  let rect: RectLike = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) {
    // Handle inline wrappers (e.g. <a href> around a floated/positioned <img> or <div>).
    const children = el.children;
    const limit = Math.min(children.length, 3);
    for (let i = 0; i < limit; i++) {
      const childRect = pickFirstVisibleRect(
        children[i].getClientRects(),
        offsetX,
        offsetY,
        vw,
        vh,
      );
      if (childRect) {
        return childRect;
      }
      const cr = children[i].getBoundingClientRect();
      if (cr.width >= 2 && cr.height >= 2) {
        rect = cr;
        break;
      }
    }
  }

  const left = rect.left + offsetX;
  const top = rect.top + offsetY;
  const right = rect.right + offsetX;
  const bottom = rect.bottom + offsetY;
  if (rect.width < 2 || rect.height < 2 || bottom <= 0 || top >= vh || right <= 0 || left >= vw) {
    return null;
  }
  return { x: left, y: top, width: rect.width, height: rect.height };
}

export function shouldPruneSubtree(node: PruneInspectable): boolean {
  const tag = node.tagName.toUpperCase();
  if (SKIP_TAGS.has(tag)) return true;
  if (tag === "DIALOG" && node.dialogOpen === false) return true;
  if (node.inlineDisplay === "none") return true;
  if (node.hidden && node.hiddenAttr !== "until-found") {
    return node.getComputedDisplay() === "none";
  }
  if (node.clientRectCount === 0) {
    return node.getComputedDisplay() === "none";
  }
  return false;
}

function isElementExposed(
  hitRoot: Document | ShadowRoot,
  target: Element,
  visLeft: number,
  visTop: number,
  visRight: number,
  visBottom: number,
  offsetX: number,
  offsetY: number,
): boolean {
  const visW = visRight - visLeft;
  const visH = visBottom - visTop;
  const cx = (visLeft + visRight) * 0.5;
  const cy = (visTop + visBottom) * 0.5;
  const insetX = Math.min(6, visW * 0.25);
  const insetY = Math.min(6, visH * 0.25);

  const samplePoints: [number, number][] = [
    [cx - offsetX, cy - offsetY],
    [visLeft + insetX - offsetX, visTop + insetY - offsetY],
    [visLeft + Math.min(8, visW * 0.3) - offsetX, cy - offsetY],
  ];

  const labelControl =
    target instanceof HTMLLabelElement ? target.control : null;

  for (const [px, py] of samplePoints) {
    const hit = hitRoot.elementFromPoint(px, py);
    if (
      !hit ||
      isSameOrRelated(hit, target) ||
      (labelControl !== null && isSameOrRelated(hit, labelControl))
    ) {
      return true;
    }
  }
  return false;
}

function nextSkippingSubtree(walker: TreeWalker): Element | null {
  let next = walker.nextSibling();
  while (!next) {
    if (!walker.parentNode()) return null;
    next = walker.nextSibling();
  }
  return next as Element;
}

function isElementVisible(style: CSSStyleDeclaration): boolean {
  return (
    style.visibility !== "hidden" &&
    style.visibility !== "collapse" &&
    style.display !== "none" &&
    Number(style.opacity) > 0
  );
}

function collectFromRoot(
  root: Document | ShadowRoot,
  offsetX: number,
  offsetY: number,
  vw: number,
  vh: number,
  seen: Set<Element>,
  pointerElements: WeakSet<Element>,
  out: Candidate[],
): void {
  if (out.length >= MAX_HINTS) return;

  const ownerDoc = root instanceof Document ? root : root.ownerDocument;
  const win = ownerDoc.defaultView || window;
  const rootNode: Node = root instanceof Document ? root.documentElement : root;
  if (!rootNode) return;

  const walker = ownerDoc.createTreeWalker(rootNode, NodeFilter.SHOW_ELEMENT);
  let current = walker.nextNode() as Element | null;

  while (current && out.length < MAX_HINTS) {
    if (
      current === hostEl ||
      current === flashHostEl ||
      current === passHostEl ||
      SKIP_TAGS.has(current.tagName.toUpperCase())
    ) {
      current = nextSkippingSubtree(walker);
      continue;
    }

    const clientRects = current.getClientRects();
    let computedStyle: CSSStyleDeclaration | null = null;
    const getStyle = (): CSSStyleDeclaration => {
      if (!computedStyle) {
        computedStyle = win.getComputedStyle(current!);
      }
      return computedStyle;
    };

    const shouldPrune = shouldPruneSubtree({
      tagName: current.tagName,
      hidden: current instanceof HTMLElement ? current.hidden : false,
      hiddenAttr: current.getAttribute("hidden"),
      inlineDisplay: current instanceof HTMLElement ? current.style.display : undefined,
      dialogOpen: current instanceof HTMLDialogElement ? current.open : undefined,
      clientRectCount: clientRects.length,
      getComputedDisplay: () => getStyle().display,
    });

    if (shouldPrune) {
      current = nextSkippingSubtree(walker);
      continue;
    }

    if (current.shadowRoot) {
      collectFromRoot(
        current.shadowRoot,
        offsetX,
        offsetY,
        vw,
        vh,
        seen,
        pointerElements,
        out,
      );
    }

    if (current instanceof HTMLIFrameElement) {
      try {
        const frameDoc = current.contentDocument;
        if (frameDoc) {
          const frameRect = current.getBoundingClientRect();
          if (
            frameRect.width >= 2 &&
            frameRect.height >= 2 &&
            frameRect.bottom > 0 &&
            frameRect.top < vh &&
            frameRect.right > 0 &&
            frameRect.left < vw
          ) {
            collectFromRoot(
              frameDoc,
              offsetX + frameRect.left,
              offsetY + frameRect.top,
              vw,
              vh,
              seen,
              pointerElements,
              out,
            );
          }
        }
      } catch {
        // Cross-origin iframe; safely ignore.
      }
    }

    if (!seen.has(current)) {
      const maybeScrollRegion =
        !isRootScroller(current) &&
        !isInteractiveControl(current) &&
        current.clientWidth >= MIN_SCROLL_REGION_W &&
        current.clientHeight >= MIN_SCROLL_REGION_H &&
        (current.scrollHeight > current.clientHeight + 4 ||
          current.scrollWidth > current.clientWidth + 4);

      if (maybeScrollRegion) {
        const rect = current.getBoundingClientRect();
        const left = rect.left + offsetX;
        const top = rect.top + offsetY;
        const right = rect.right + offsetX;
        const bottom = rect.bottom + offsetY;
        const visLeft = Math.max(0, left);
        const visTop = Math.max(0, top);
        const visRight = Math.min(vw, right);
        const visBottom = Math.min(vh, bottom);
        const visW = visRight - visLeft;
        const visH = visBottom - visTop;

        if (visW >= 48 && visH >= 40) {
          const style = getStyle();
          const scrollsY =
            current.scrollHeight > current.clientHeight + 4 &&
            isOverflowScrollable(style.overflowY);
          const scrollsX =
            current.scrollWidth > current.clientWidth + 4 &&
            isOverflowScrollable(style.overflowX);

          if (isElementVisible(style) && (scrollsY || scrollsX)) {
            const hitRoot = root instanceof ShadowRoot ? root : ownerDoc;
            const cx = (visLeft + visRight) * 0.5 - offsetX;
            const cy = (visTop + visBottom) * 0.5 - offsetY;
            const tlx = Math.min(visLeft + 16, visRight - 2) - offsetX;
            const tly = Math.min(visTop + 16, visBottom - 2) - offsetY;
            const hitCenter = hitRoot.elementFromPoint(cx, cy);
            const hitCorner = hitRoot.elementFromPoint(tlx, tly);

            if (
              !hitCenter ||
              isSameOrRelated(hitCenter, current) ||
              isSameOrRelated(hitCorner, current)
            ) {
              seen.add(current);
              out.push({
                kind: "scroll",
                el: current,
                x: visRight - 28,
                y: visTop + 4,
                width: visW,
                height: visH,
                box: {
                  x: Math.round(visLeft),
                  y: Math.round(visTop),
                  width: Math.round(visW),
                  height: Math.round(visH),
                },
              });
              current = walker.nextNode() as Element | null;
              continue;
            }
          }
        }
      }

      const isSemantic = current.matches(CLICKABLE_SELECTOR) && !isDisabled(current);

      if (isSemantic) {
        const box = getVisibleElementRect(current, offsetX, offsetY, vw, vh, clientRects);
        if (box) {
          const style = getStyle();
          if (isElementVisible(style) && style.pointerEvents !== "none") {
            if (style.cursor === "pointer") {
              pointerElements.add(current);
            }
            const visLeft = Math.max(0, box.x);
            const visTop = Math.max(0, box.y);
            const visRight = Math.min(vw, box.x + box.width);
            const visBottom = Math.min(vh, box.y + box.height);
            const hitRoot = root instanceof ShadowRoot ? root : ownerDoc;

            if (
              isElementExposed(
                hitRoot,
                current,
                visLeft,
                visTop,
                visRight,
                visBottom,
                offsetX,
                offsetY,
              )
            ) {
              seen.add(current);
              out.push({
                kind: "click",
                el: current,
                x: visLeft,
                y: visTop,
                width: box.width,
                height: box.height,
                priority: getClickPriority(current),
              });
            }
          }
        }
      } else if (!isRootScroller(current) && !isDisabled(current)) {
        // Detect non-semantic JS clickable controls styled with cursor: pointer
        // (common in React/Vue apps), while skipping inherited cursor: pointer children.
        const rect = current.getBoundingClientRect();
        const left = rect.left + offsetX;
        const top = rect.top + offsetY;
        const right = rect.right + offsetX;
        const bottom = rect.bottom + offsetY;

        if (
          rect.width >= 4 &&
          rect.height >= 4 &&
          bottom > 0 &&
          top < vh &&
          right > 0 &&
          left < vw &&
          !(rect.width > vw * 0.9 && rect.height > vh * 0.85)
        ) {
          const style = getStyle();
          if (
            style.cursor === "pointer" &&
            isElementVisible(style) &&
            style.pointerEvents !== "none"
          ) {
            pointerElements.add(current);
            const parent = getParentAcrossShadow(current);
            if (!parent || !pointerElements.has(parent)) {
              const visLeft = Math.max(0, left);
              const visTop = Math.max(0, top);
              const visRight = Math.min(vw, right);
              const visBottom = Math.min(vh, bottom);
              const hitRoot = root instanceof ShadowRoot ? root : ownerDoc;

              if (
                isElementExposed(
                  hitRoot,
                  current,
                  visLeft,
                  visTop,
                  visRight,
                  visBottom,
                  offsetX,
                  offsetY,
                )
              ) {
                seen.add(current);
                out.push({
                  kind: "click",
                  el: current,
                  x: visLeft,
                  y: visTop,
                  width: rect.width,
                  height: rect.height,
                  priority: 1,
                });
              }
            }
          }
        }
      }
    }

    current = walker.nextNode() as Element | null;
  }
}

function isInputWrapperPair(a: Candidate, b: Candidate): boolean {
  if (a.kind !== "click" || b.kind !== "click") return false;
  const aInput = (a.priority ?? 0) >= 4;
  const bInput = (b.priority ?? 0) >= 4;
  if (aInput === bInput) return false;

  const wrapper = aInput ? b : a;
  const input = aInput ? a : b;
  if (!wrapper.el.contains(input.el)) return false;

  // Merge non-button/non-link wrappers (e.g. Google's <div jsaction> around <textarea>)
  // with the inner input even if wrapper padding makes height/position differ slightly.
  const tag = wrapper.el.tagName;
  const role = wrapper.el.getAttribute("role");
  if (tag === "A" || tag === "BUTTON" || role === "button" || role === "link") {
    return false;
  }

  return (
    Math.abs(wrapper.x - input.x) <= 24 &&
    Math.abs(wrapper.y - input.y) <= 20 &&
    Math.abs(wrapper.width - input.width) <= 48 &&
    Math.abs(wrapper.height - input.height) <= 28
  );
}

function isConcentricControlChild(a: Candidate, b: Candidate): boolean {
  if (a.kind !== "click" || b.kind !== "click") return false;
  let outer: Candidate;
  let inner: Candidate;
  if (a.el.contains(b.el) && a.el !== b.el) {
    outer = a;
    inner = b;
  } else if (b.el.contains(a.el) && b.el !== a.el) {
    outer = b;
    inner = a;
  } else {
    return false;
  }

  // Never swallow a text input inside a container.
  if ((inner.priority ?? 0) >= 4) return false;

  const outerTag = outer.el.tagName;
  const outerRole = outer.el.getAttribute("role");

  // HTML forbids nested interactive controls inside <a> / <button> / <summary>.
  if (outerTag === "A" || outerTag === "BUTTON" || outerTag === "SUMMARY") {
    return true;
  }

  const isRoleControl =
    outerRole === "button" ||
    outerRole === "link" ||
    outerRole === "tab" ||
    outerRole === "menuitem";

  if (!isRoleControl) return false;

  // Inside role-based controls (e.g. Google's <div role="button"> wrapping <span jsaction>),
  // merge non-primary descendants or any descendant inside a compact icon button.
  if ((inner.priority ?? 0) < 3) return true;
  return outer.width <= 96 && outer.height <= 64;
}

function deduplicateNested(candidates: Candidate[]): Candidate[] {
  const result: Candidate[] = [];
  for (const item of candidates) {
    const tolPos = item.kind === "scroll" ? 12 : 4;
    const tolSize = item.kind === "scroll" ? 24 : 8;
    const dupIndex = result.findIndex(
      (existing) =>
        isInputWrapperPair(existing, item) ||
        isConcentricControlChild(existing, item) ||
        (existing.kind === item.kind &&
          (existing.el.contains(item.el) || item.el.contains(existing.el)) &&
          Math.abs(existing.x - item.x) <= tolPos &&
          Math.abs(existing.y - item.y) <= tolPos &&
          Math.abs(existing.width - item.width) <= tolSize &&
          Math.abs(existing.height - item.height) <= tolSize),
    );
    if (dupIndex === -1) {
      result.push(item);
    } else if ((item.priority ?? 0) > (result[dupIndex].priority ?? 0)) {
      result[dupIndex] = item;
    }
  }
  return result;
}

function clampBadgePosition(
  x: number,
  y: number,
  vw: number,
  vh: number,
  badgeW = 28,
  badgeH = 20,
): [number, number] {
  const clampedX = Math.max(2, Math.min(Math.round(x), vw - badgeW - 2));
  const clampedY = Math.max(2, Math.min(Math.round(y), vh - badgeH - 2));
  return [clampedX, clampedY];
}

function overlapAreaWithPadding(a: RectBox, b: RectBox, pad: number): number {
  const xOverlap =
    Math.min(a.x + a.width + pad, b.x + b.width + pad) -
    Math.max(a.x - pad, b.x - pad);
  if (xOverlap <= 0) return 0;
  const yOverlap =
    Math.min(a.y + a.height + pad, b.y + b.height + pad) -
    Math.max(a.y - pad, b.y - pad);
  return yOverlap > 0 ? xOverlap * yOverlap : 0;
}

function totalOverlapArea(
  rect: RectBox,
  occupied: readonly RectBox[],
  pad: number,
  limit = Number.POSITIVE_INFINITY,
): number {
  let score = 0;
  for (let i = 0; i < occupied.length; i++) {
    score += overlapAreaWithPadding(rect, occupied[i], pad);
    if (score >= limit) return score;
  }
  return score;
}

export function findMicroSeparatedClickPosition(
  x: number,
  y: number,
  badgeW: number,
  badgeH: number,
  occupied: readonly RectBox[],
  vw: number,
  vh: number,
): [number, number] {
  const [baseX, baseY] = clampBadgePosition(x, y, vw, vh, badgeW, badgeH);
  const baseScore = totalOverlapArea(
    { x: baseX, y: baseY, width: badgeW, height: badgeH },
    occupied,
    1,
  );
  if (baseScore === 0) {
    return [baseX, baseY];
  }

  const nudges: [number, number][] = [
    [0, 14],
    [0, -14],
    [12, 0],
    [-12, 0],
    [badgeW + 2, 0],
    [12, 14],
    [-12, 14],
    [12, -14],
    [-12, -14],
  ];

  let bestPos: [number, number] = [baseX, baseY];
  let bestScore = baseScore;

  for (const [dx, dy] of nudges) {
    const [cx, cy] = clampBadgePosition(baseX + dx, baseY + dy, vw, vh, badgeW, badgeH);
    const score = totalOverlapArea(
      { x: cx, y: cy, width: badgeW, height: badgeH },
      occupied,
      1,
      bestScore,
    );
    if (score === 0) {
      return [cx, cy];
    }
    if (score < bestScore) {
      bestScore = score;
      bestPos = [cx, cy];
    }
  }

  return bestPos;
}

export function findSeparatedBadgePosition(
  box: RectBox,
  badgeW: number,
  badgeH: number,
  occupied: readonly RectBox[],
  vw: number,
  vh: number,
): [number, number] {
  const topEdgeY = box.y - badgeH * 0.5;
  const bottomEdgeY = box.y + box.height - badgeH * 0.5;
  const midY = box.y + (box.height - badgeH) * 0.5;
  const centerX = box.x + (box.width - badgeW) * 0.5;
  const rightX = box.x + box.width - badgeW - 8;
  const leftX = box.x + 8;

  const anchors: [number, number][] = [
    [centerX, topEdgeY],
    [rightX, topEdgeY],
    [centerX, bottomEdgeY],
    [rightX, bottomEdgeY],
    [leftX, topEdgeY],
    [leftX, bottomEdgeY],
    [box.x + box.width * 0.25 - badgeW * 0.5, topEdgeY],
    [box.x + box.width * 0.75 - badgeW * 0.5, topEdgeY],
    [box.x + box.width * 0.25 - badgeW * 0.5, bottomEdgeY],
    [box.x + box.width * 0.75 - badgeW * 0.5, bottomEdgeY],
    [box.x + box.width - badgeW * 0.5, midY],
    [box.x - badgeW * 0.5, midY],
  ];

  let bestPos: [number, number] = clampBadgePosition(centerX, topEdgeY, vw, vh, badgeW, badgeH);
  let bestScore = Number.POSITIVE_INFINITY;

  for (const [ax, ay] of anchors) {
    const [cx, cy] = clampBadgePosition(ax, ay, vw, vh, badgeW, badgeH);
    const candidateRect: RectBox = { x: cx, y: cy, width: badgeW, height: badgeH };
    let score = 0;
    for (let i = 0; i < occupied.length; i++) {
      score += overlapAreaWithPadding(candidateRect, occupied[i], 4);
      if (score >= bestScore) break;
    }
    if (score === 0) {
      return [cx, cy];
    }
    if (score < bestScore) {
      bestScore = score;
      bestPos = [cx, cy];
    }
  }

  return bestPos;
}

function mountOverlayHost(attrName: string): [HTMLDivElement, ShadowRoot] {
  const host = document.createElement("div");
  host.setAttribute(attrName, "");
  if ("showPopover" in host) {
    host.setAttribute("popover", "manual");
  }
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [getHintSheet()];
  return [host, shadow];
}

function showTopLayer(host: HTMLDivElement): void {
  document.documentElement.appendChild(host);
  if ("showPopover" in host) {
    try {
      (host as HTMLElement & { showPopover: () => void }).showPopover();
    } catch {
      // Fallback to fixed z-index already styled on :host.
    }
  }
}

function unmountOverlayHost(host: HTMLDivElement | null): void {
  if (!host) return;
  try {
    if ("hidePopover" in host) {
      (host as HTMLElement & { hidePopover: () => void }).hidePopover();
    }
  } catch {
    // Already hidden or detached.
  }
  host.remove();
}

function clearFlashOverlay(): void {
  if (flashTimer !== 0) {
    window.clearTimeout(flashTimer);
    flashTimer = 0;
  }
  unmountOverlayHost(flashHostEl);
  flashHostEl = null;
}

function getElementViewportBox(el: Element): RectBox {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (el.ownerDocument === document && isRootScroller(el)) {
    return { x: 2, y: 2, width: Math.max(0, vw - 4), height: Math.max(0, vh - 4) };
  }

  let offsetX = 0;
  let offsetY = 0;
  let doc: Document | null = el.ownerDocument;
  while (doc && doc !== document) {
    const frame: Element | null = doc.defaultView?.frameElement ?? null;
    if (!frame) break;
    const fr = frame.getBoundingClientRect();
    offsetX += fr.left;
    offsetY += fr.top;
    doc = frame.ownerDocument;
  }

  const rect = el.getBoundingClientRect();
  const x = Math.max(0, Math.round(rect.left + offsetX));
  const y = Math.max(0, Math.round(rect.top + offsetY));
  const right = Math.min(vw, Math.round(rect.right + offsetX));
  const bottom = Math.min(vh, Math.round(rect.bottom + offsetY));
  return {
    x,
    y,
    width: Math.max(0, right - x),
    height: Math.max(0, bottom - y),
  };
}

function flashSelectedRegion(el: Element): void {
  clearFlashOverlay();
  const box = getElementViewportBox(el);
  if (box.width < 4 || box.height < 4) return;

  const [host, shadow] = mountOverlayHost("data-vimlite-flash");
  const rectEl = document.createElement("div");
  rectEl.className = "rflash";
  rectEl.style.transform = `translate3d(${box.x}px, ${box.y}px, 0)`;
  rectEl.style.width = `${box.width}px`;
  rectEl.style.height = `${box.height}px`;
  shadow.appendChild(rectEl);

  flashHostEl = host;
  showTopLayer(host);
  flashTimer = window.setTimeout(clearFlashOverlay, FLASH_DURATION_MS);
}

function bindAutoExitListeners(): void {
  // Listen only to direct user interactions (wheel/touch/mouse) instead of "scroll",
  // so dynamic page content updates (e.g. new comments or scroll anchoring) keep hints active.
  window.addEventListener("wheel", exitHintMode, { passive: true });
  window.addEventListener("touchstart", exitHintMode, { passive: true });
  window.addEventListener("resize", exitHintMode, { passive: true });
  window.addEventListener("blur", exitHintMode);
  window.addEventListener("mousedown", exitHintMode, true);
}

function unbindAutoExitListeners(): void {
  window.removeEventListener("wheel", exitHintMode);
  window.removeEventListener("touchstart", exitHintMode);
  window.removeEventListener("resize", exitHintMode);
  window.removeEventListener("blur", exitHintMode);
  window.removeEventListener("mousedown", exitHintMode, true);
}

export function isPassThroughActive(): boolean {
  return passThroughActive;
}

export function enterPassThroughMode(): void {
  if (passThroughActive) return;
  if (active) {
    exitHintMode();
  }
  passThroughActive = true;
  const [host, shadow] = mountOverlayHost("data-vimlite-pass");
  const badge = document.createElement("span");
  badge.className = "pt";
  badge.textContent = "PASS";
  shadow.appendChild(badge);
  passHostEl = host;
  showTopLayer(host);
}

export function exitPassThroughMode(): void {
  if (!passThroughActive) return;
  passThroughActive = false;
  unmountOverlayHost(passHostEl);
  passHostEl = null;
}

export function isHintModeActive(): boolean {
  return active;
}

export function exitHintMode(): void {
  if (!active) return;
  active = false;
  typed = "";
  activeHints = [];
  unbindAutoExitListeners();
  unmountOverlayHost(hostEl);
  hostEl = null;
}

export function startHintMode(newTab: boolean): boolean {
  if (active) {
    exitHintMode();
  }
  clearFlashOverlay();

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const raw: Candidate[] = [];
  const seen = new Set<Element>();
  const pointerElements = new WeakSet<Element>();
  const lockedEl = getLockedScrollContainer();

  // Phase 1: Pure DOM reads (no writes yet — zero layout thrashing).
  collectFromRoot(document, 0, 0, vw, vh, seen, pointerElements, raw);
  const candidates = deduplicateNested(raw);

  // When an inner scroll region is already locked and the root page is also scrollable,
  // expose a root-page region badge so users can switch back to page scrolling directly via f/F.
  const rootScroller = document.scrollingElement || document.documentElement;
  if (lockedEl && rootScroller && hasScrollableOverflow(rootScroller, window)) {
    candidates.push({
      kind: "scroll",
      el: rootScroller,
      x: vw - 30,
      y: 6,
      width: vw,
      height: vh,
      box: { x: 2, y: 2, width: Math.max(0, vw - 4), height: Math.max(0, vh - 4) },
    });
  }

  if (candidates.length === 0) return false;

  candidates.sort((a, b) => {
    const rowDiff = Math.round(a.y / 12) - Math.round(b.y / 12);
    return rowDiff !== 0 ? rowDiff : a.x - b.x;
  });

  const codes = generateHintCodes(candidates.length, DEFAULT_HINT_CHARSET);

  // Phase 2: Pure DOM writes (layered DocumentFragment: frames -> click badges -> scroll badges).
  const [host, shadow] = mountOverlayHost("data-vimlite-hints");
  const frameFrag = document.createDocumentFragment();
  const clickFrag = document.createDocumentFragment();
  const scrollFrag = document.createDocumentFragment();
  const hints: ActiveHint[] = new Array(candidates.length);
  const occupied: RectBox[] = [];

  // Pass A: place all clickable badges first and record their rectangles.
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    if (item.kind !== "click") continue;

    const code = codes[i];
    const badgeW = Math.max(20, code.length * 8 + 10);
    const badgeH = 18;
    const [bx, by] = findMicroSeparatedClickPosition(
      item.x,
      item.y,
      badgeW,
      badgeH,
      occupied,
      vw,
      vh,
    );
    occupied.push({ x: bx, y: by, width: badgeW, height: badgeH });

    const badge = document.createElement("span");
    badge.className = "h";
    if (newTab) {
      badge.dataset.newTab = "1";
    }
    badge.style.transform = `translate3d(${bx}px, ${by}px, 0)`;

    const matchedEl = document.createElement("span");
    matchedEl.className = "m";

    const restEl = document.createElement("span");
    restEl.textContent = code;

    badge.append(matchedEl, restEl);
    clickFrag.appendChild(badge);

    hints[i] = {
      kind: "click",
      code,
      el: item.el,
      badge,
      matchedEl,
      restEl,
      frameEl: null,
    };
  }

  // Pass B: place scroll-region badges along perimeter anchors avoiding all click badges,
  // and render them in the top-most layer so they are never covered.
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    if (item.kind !== "scroll") continue;

    const code = codes[i];
    const badgeW = Math.max(26, code.length * 8 + 16);
    const badgeH = 20;
    const regionBox = item.box ?? {
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    };

    const [bx, by] = findSeparatedBadgePosition(
      regionBox,
      badgeW,
      badgeH,
      occupied,
      vw,
      vh,
    );
    occupied.push({ x: bx, y: by, width: badgeW, height: badgeH });

    const frameEl = document.createElement("div");
    frameEl.className = "rbox";
    if (item.el === lockedEl) {
      frameEl.dataset.locked = "1";
    }
    frameEl.style.transform = `translate3d(${regionBox.x}px, ${regionBox.y}px, 0)`;
    frameEl.style.width = `${regionBox.width}px`;
    frameEl.style.height = `${regionBox.height}px`;
    frameFrag.appendChild(frameEl);

    const badge = document.createElement("span");
    badge.className = "h";
    badge.dataset.scroll = "1";
    badge.style.transform = `translate3d(${bx}px, ${by}px, 0)`;

    const matchedEl = document.createElement("span");
    matchedEl.className = "m";

    const restEl = document.createElement("span");
    restEl.textContent = code;

    badge.append(matchedEl, restEl);
    scrollFrag.appendChild(badge);

    hints[i] = {
      kind: "scroll",
      code,
      el: item.el,
      badge,
      matchedEl,
      restEl,
      frameEl,
    };
  }

  shadow.append(frameFrag, clickFrag, scrollFrag);
  showTopLayer(host);

  hostEl = host;
  activeHints = hints;
  typed = "";
  openInNewTabMode = newTab;
  active = true;
  bindAutoExitListeners();

  return true;
}

export function shouldOpenHintInNewTab(
  newTabMode: boolean,
  lastTypedChar: string,
): boolean {
  return newTabMode || lastTypedChar !== lastTypedChar.toLowerCase();
}

function updateFilter(lastChar = ""): void {
  let visibleCount = 0;
  let exactMatch: ActiveHint | null = null;

  for (let i = 0; i < activeHints.length; i++) {
    const hint = activeHints[i];
    if (hint.code.startsWith(typed)) {
      hint.badge.hidden = false;
      if (hint.frameEl) hint.frameEl.hidden = false;
      hint.matchedEl.textContent = typed;
      hint.restEl.textContent = hint.code.slice(typed.length);
      visibleCount++;
      if (hint.code === typed) {
        exactMatch = hint;
      }
    } else {
      hint.badge.hidden = true;
      if (hint.frameEl) hint.frameEl.hidden = true;
    }
  }

  if (exactMatch) {
    const targetEl = exactMatch.el;
    const targetKind = exactMatch.kind;
    const newTab = shouldOpenHintInNewTab(openInNewTabMode, lastChar);
    exitHintMode();
    if (targetKind === "scroll") {
      selectScrollRegion(targetEl);
    } else {
      void activateElement(targetEl, newTab);
    }
    return;
  }

  if (visibleCount === 0) {
    exitHintMode();
  }
}

function selectScrollRegion(el: Element): void {
  cancelScrollAnimation();
  setLockedScrollContainer(el);
  if (el instanceof HTMLElement && el.tabIndex >= 0) {
    el.focus({ preventScroll: true });
  }
  flashSelectedRegion(el);
}

export function handleHintChar(ch: string): void {
  if (!active) return;
  const lower = ch.toLowerCase();
  if (!DEFAULT_HINT_CHARSET.includes(lower)) {
    exitHintMode();
    return;
  }
  typed += lower;
  updateFilter(ch);
}

export function handleHintBackspace(): void {
  if (!active) return;
  if (typed.length === 0) {
    exitHintMode();
    return;
  }
  typed = typed.slice(0, -1);
  updateFilter();
}

function resolveLinkUrl(el: Element): string | null {
  const anchor = el.closest("a[href], area[href]") as
    | HTMLAnchorElement
    | HTMLAreaElement
    | null;
  if (anchor?.href && isNavigableUrl(anchor.href)) {
    return anchor.href;
  }
  const dataHrefEl = el.closest("[data-href]");
  const rawDataHref = dataHrefEl?.getAttribute("data-href");
  if (rawDataHref) {
    try {
      const resolved = new URL(rawDataHref, el.ownerDocument.baseURI).href;
      if (isNavigableUrl(resolved)) return resolved;
    } catch {
      // Ignore malformed data-href.
    }
  }
  return null;
}

async function openUrlInNewTab(url: string): Promise<void> {
  if (hasExtensionRuntime()) {
    const res = await sendRuntimeMessage({
      type: "OPEN_NEW_TAB",
      url,
      active: false,
    });
    if (res.ok) return;
    console.warn("[VimLite] Failed to open new tab via background:", res.error);
  }
  window.open(url, "_blank", "noopener");
}

function dispatchClickSequence(el: Element, modifiedForNewTab: boolean): void {
  const view = el.ownerDocument.defaultView || window;
  const isMac = /Mac|iPhone|iPad/i.test(navigator.platform);
  const init: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view,
    ctrlKey: modifiedForNewTab && !isMac,
    metaKey: modifiedForNewTab && isMac,
  };

  if (typeof PointerEvent === "function") {
    el.dispatchEvent(new PointerEvent("pointerdown", init));
  }
  el.dispatchEvent(new MouseEvent("mousedown", init));
  if (typeof PointerEvent === "function") {
    el.dispatchEvent(new PointerEvent("pointerup", init));
  }
  el.dispatchEvent(new MouseEvent("mouseup", init));

  if (modifiedForNewTab) {
    el.dispatchEvent(new MouseEvent("click", init));
  } else if (el instanceof HTMLElement) {
    el.click();
  } else {
    el.dispatchEvent(new MouseEvent("click", init));
  }
}

function focusTextInput(el: HTMLElement): void {
  el.focus();
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    try {
      const len = el.value.length;
      el.setSelectionRange(len, len);
    } catch {
      // Some input types (e.g. email/number) do not support setSelectionRange.
    }
  }
}

function findSingleNestedTextInput(container: Element): HTMLElement | null {
  const tag = container.tagName;
  const role = container.getAttribute("role");
  if (tag === "A" || tag === "BUTTON" || role === "button" || role === "link") {
    return null;
  }
  if (container.querySelector("a[href], button, [role='button'], [role='link']")) {
    return null;
  }
  const candidates = container.querySelectorAll(
    "textarea, input:not([type='hidden']), [contenteditable]:not([contenteditable='false'])",
  );
  if (candidates.length !== 1) return null;
  const inner = candidates[0];
  return inner instanceof HTMLElement && isTextInputElement(inner) ? inner : null;
}

async function activateElement(el: Element, newTab: boolean): Promise<void> {
  if (newTab) {
    const url = resolveLinkUrl(el);
    if (url) {
      await openUrlInNewTab(url);
      return;
    }
    dispatchClickSequence(el, true);
    return;
  }

  if (isTextInputElement(el) && el instanceof HTMLElement) {
    dispatchClickSequence(el, false);
    focusTextInput(el);
    return;
  }

  const nestedInput = findSingleNestedTextInput(el);
  if (nestedInput) {
    dispatchClickSequence(nestedInput, false);
    focusTextInput(nestedInput);
    return;
  }

  if (el instanceof HTMLElement) {
    el.focus({ preventScroll: true });
  }
  dispatchClickSequence(el, false);
}
