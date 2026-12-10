const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "submit",
  "reset",
  "checkbox",
  "radio",
  "file",
  "image",
  "range",
  "color",
]);

let lockedContainerRef: WeakRef<Element> | null = null;

export function getDeepActiveElement(doc: Document = document): Element | null {
  let active: Element | null = doc.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
}

export function isTextInputElement(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return true;
  }
  if (el instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has((el.type || "text").toLowerCase());
  }
  if (el instanceof HTMLElement && el.isContentEditable) {
    return true;
  }
  return false;
}

export function isEditableTarget(event: KeyboardEvent): boolean {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  const rawTarget = path.length > 0 ? path[0] : event.target;
  let el: Element | null = null;

  if (rawTarget instanceof Element) {
    el = rawTarget;
  } else if (rawTarget instanceof Node) {
    el = rawTarget.parentElement;
  }

  while (el) {
    if (isTextInputElement(el)) return true;
    const parent: Element | null = el.parentElement;
    if (parent) {
      el = parent;
      continue;
    }
    const root = el.getRootNode();
    el = root instanceof ShadowRoot ? root.host : null;
  }

  return isTextInputElement(getDeepActiveElement());
}

export function blurActiveElement(): void {
  const active = getDeepActiveElement();
  if (active instanceof HTMLElement) {
    active.blur();
  }
}

function getParentCrossingShadow(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

export function isRootScroller(el: Element): boolean {
  const doc = el.ownerDocument || document;
  return (
    el === doc.scrollingElement ||
    el === doc.documentElement ||
    el === doc.body
  );
}

export function isOverflowScrollable(value: string): boolean {
  return value === "auto" || value === "scroll" || value === "overlay";
}

export function hasScrollableOverflow(el: Element, win: Window = window): boolean {
  const hasY = el.scrollHeight > el.clientHeight + 4;
  const hasX = el.scrollWidth > el.clientWidth + 4;
  if (!hasY && !hasX) return false;

  if (isRootScroller(el)) {
    return true;
  }

  const style = win.getComputedStyle(el);
  return (
    (hasY && isOverflowScrollable(style.overflowY)) ||
    (hasX && isOverflowScrollable(style.overflowX))
  );
}

export function setLockedScrollContainer(el: Element | null): void {
  if (!el || (el.ownerDocument === document && isRootScroller(el))) {
    lockedContainerRef = null;
    return;
  }
  lockedContainerRef = new WeakRef(el);
}

export function getLockedScrollContainer(): Element | null {
  if (!lockedContainerRef) return null;
  const el = lockedContainerRef.deref();
  if (!el || !el.isConnected) {
    lockedContainerRef = null;
    return null;
  }
  return el;
}

function canScrollDirection(el: Element, dx: number, dy: number, ignoreBoundary: boolean): boolean {
  if (isRootScroller(el)) {
    const root = document.scrollingElement || document.documentElement;
    if (dy !== 0) {
      const scrollable = root.scrollHeight > root.clientHeight + 1;
      if (!scrollable) return false;
      if (ignoreBoundary) return true;
      return dy > 0
        ? root.scrollTop + root.clientHeight < root.scrollHeight - 1
        : root.scrollTop > 0;
    }
    if (dx !== 0) {
      const scrollable = root.scrollWidth > root.clientWidth + 1;
      if (!scrollable) return false;
      if (ignoreBoundary) return true;
      return dx > 0
        ? root.scrollLeft + root.clientWidth < root.scrollWidth - 1
        : root.scrollLeft > 0;
    }
    return false;
  }

  if (dy !== 0) {
    if (el.scrollHeight <= el.clientHeight + 1) return false;
    if (!ignoreBoundary) {
      if (dy > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return false;
      if (dy < 0 && el.scrollTop <= 0) return false;
    }
    return isOverflowScrollable(getComputedStyle(el).overflowY);
  }

  if (dx !== 0) {
    if (el.scrollWidth <= el.clientWidth + 1) return false;
    if (!ignoreBoundary) {
      if (dx > 0 && el.scrollLeft + el.clientWidth >= el.scrollWidth - 1) return false;
      if (dx < 0 && el.scrollLeft <= 0) return false;
    }
    return isOverflowScrollable(getComputedStyle(el).overflowX);
  }

  return false;
}

export function findScrollContainer(
  dx: number,
  dy: number,
  ignoreBoundary = false,
): Element | Window {
  const locked = getLockedScrollContainer();
  if (locked) {
    return locked;
  }

  let node = getDeepActiveElement();
  while (node) {
    if (canScrollDirection(node, dx, dy, ignoreBoundary)) {
      return isRootScroller(node) ? window : node;
    }
    node = getParentCrossingShadow(node);
  }

  const centerElements = document.elementsFromPoint(
    window.innerWidth * 0.5,
    window.innerHeight * 0.5,
  );
  for (const el of centerElements) {
    if (canScrollDirection(el, dx, dy, ignoreBoundary)) {
      return isRootScroller(el) ? window : el;
    }
  }

  return window;
}
