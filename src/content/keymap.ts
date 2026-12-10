export interface KeyEventLike {
  key: string;
  keyCode?: number;
  isComposing?: boolean;
  repeat?: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  preventDefault(): void;
  stopImmediatePropagation(): void;
}

export interface KeyActions {
  isDisabled?(): boolean;
  isEditable(event: KeyEventLike): boolean;
  blurEditable(): void;
  isPassThroughActive(): boolean;
  enterPassThrough(): void;
  exitPassThrough(): void;
  isHintModeActive(): boolean;
  startHints(newTab: boolean): void;
  exitHints(): void;
  typeHintChar(ch: string): void;
  backspaceHint(): void;
  scrollDown(repeat?: boolean, count?: number): void;
  scrollUp(repeat?: boolean, count?: number): void;
  scrollLeft(repeat?: boolean): void;
  scrollRight(repeat?: boolean): void;
  scrollHalfDown(count?: number): void;
  scrollHalfUp(count?: number): void;
  scrollTop(): void;
  scrollBottom(): void;
  historyBack(): void;
  historyForward(): void;
  closeTab(): void;
}

const GG_TIMEOUT_MS = 500;
const COUNT_TIMEOUT_MS = 1500;
export const MAX_KEY_COUNT = 50;
const PURE_MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta"]);

function consume(event: KeyEventLike): true {
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

export function createKeyHandler(
  actions: KeyActions,
  now: () => number = () => Date.now(),
): (event: KeyEventLike) => boolean {
  let pendingGAt = 0;
  let pendingCount = 0;
  let pendingCountAt = 0;

  function clearCount(): void {
    pendingCount = 0;
    pendingCountAt = 0;
  }

  function consumeCount(): number {
    if (pendingCount > 0 && now() - pendingCountAt <= COUNT_TIMEOUT_MS) {
      const value = pendingCount;
      clearCount();
      return value;
    }
    clearCount();
    return 1;
  }

  return function handleKeyDown(event: KeyEventLike): boolean {
    if (actions.isDisabled?.()) {
      pendingGAt = 0;
      clearCount();
      return false;
    }

    if (event.isComposing || event.keyCode === 229) {
      return false;
    }

    if (actions.isPassThroughActive()) {
      pendingGAt = 0;
      clearCount();
      if (
        event.key === "Escape" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        actions.exitPassThrough();
        return consume(event);
      }
      return false;
    }

    if (actions.isHintModeActive()) {
      if (PURE_MODIFIERS.has(event.key)) {
        return false;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        actions.exitHints();
        return false;
      }
      if (event.key === "Escape") {
        actions.exitHints();
        return consume(event);
      }
      if (event.key === "Backspace") {
        actions.backspaceHint();
        return consume(event);
      }
      if (event.key.length === 1) {
        actions.typeHintChar(event.key);
        return consume(event);
      }
      actions.exitHints();
      return false;
    }

    if (actions.isEditable(event)) {
      pendingGAt = 0;
      clearCount();
      if (
        event.key === "Escape" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        actions.blurEditable();
        return consume(event);
      }
      return false;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      pendingGAt = 0;
      clearCount();
      return false;
    }

    if (!event.shiftKey && event.key.length === 1 && event.key >= "0" && event.key <= "9") {
      pendingGAt = 0;
      const digit = Number(event.key);
      const activeCount = pendingCount > 0 && now() - pendingCountAt <= COUNT_TIMEOUT_MS;
      if (activeCount) {
        pendingCount = Math.min(MAX_KEY_COUNT, pendingCount * 10 + digit);
        pendingCountAt = now();
        return consume(event);
      }
      if (digit > 0) {
        pendingCount = digit;
        pendingCountAt = now();
        return consume(event);
      }
      clearCount();
      return false;
    }

    const hasPendingG = pendingGAt > 0 && now() - pendingGAt <= GG_TIMEOUT_MS;
    if (hasPendingG) {
      pendingGAt = 0;
      if (event.key === "g") {
        clearCount();
        actions.scrollTop();
        return consume(event);
      }
    } else {
      pendingGAt = 0;
    }

    const isRepeat = Boolean(event.repeat);

    switch (event.key) {
      case "j": {
        const count = consumeCount();
        actions.scrollDown(isRepeat, count);
        return consume(event);
      }
      case "k": {
        const count = consumeCount();
        actions.scrollUp(isRepeat, count);
        return consume(event);
      }
      case "d": {
        const count = consumeCount();
        actions.scrollHalfDown(count);
        return consume(event);
      }
      case "u": {
        const count = consumeCount();
        actions.scrollHalfUp(count);
        return consume(event);
      }
      case "h":
        clearCount();
        actions.scrollLeft(isRepeat);
        return consume(event);
      case "l":
        clearCount();
        actions.scrollRight(isRepeat);
        return consume(event);
      case "G":
        clearCount();
        actions.scrollBottom();
        return consume(event);
      case "g":
        clearCount();
        pendingGAt = now();
        return consume(event);
      case "H":
        clearCount();
        if (!isRepeat) {
          actions.historyBack();
        }
        return consume(event);
      case "L":
        clearCount();
        if (!isRepeat) {
          actions.historyForward();
        }
        return consume(event);
      case "x":
        clearCount();
        if (!isRepeat) {
          actions.closeTab();
        }
        return consume(event);
      case "i":
        clearCount();
        if (!isRepeat) {
          actions.enterPassThrough();
        }
        return consume(event);
      case "f":
        clearCount();
        if (!isRepeat) {
          actions.startHints(false);
        }
        return consume(event);
      case "F":
        clearCount();
        if (!isRepeat) {
          actions.startHints(true);
        }
        return consume(event);
      default:
        if (!PURE_MODIFIERS.has(event.key)) {
          clearCount();
        }
        return false;
    }
  };
}
