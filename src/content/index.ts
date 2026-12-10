import {
  DISABLED_HOSTS_KEY,
  extractHostKey,
  isHostDisabled,
} from "../domain.ts";
import { blurActiveElement, isEditableTarget } from "./dom.ts";
import {
  enterPassThroughMode,
  exitHintMode,
  exitPassThroughMode,
  handleHintBackspace,
  handleHintChar,
  isHintModeActive,
  isPassThroughActive,
  startHintMode,
} from "./hints.ts";
import { createKeyHandler } from "./keymap.ts";
import { hasExtensionRuntime, sendRuntimeMessage } from "./runtime.ts";
import {
  cancelScrollAnimation,
  scrollDown,
  scrollHalfDown,
  scrollHalfUp,
  scrollLeft,
  scrollRight,
  scrollToBottom,
  scrollToTop,
  scrollUp,
} from "./scroll.ts";

const GUARD_KEY = "__VIMLITE_INSTALLED__";

function init(): void {
  const win = window as unknown as Record<string, unknown>;
  if (win[GUARD_KEY]) return;
  win[GUARD_KEY] = true;

  const hostKey = extractHostKey(window.location.href);
  let siteDisabled = false;

  if (hostKey && typeof chrome !== "undefined" && chrome.storage?.local) {
    void chrome.storage.local
      .get(DISABLED_HOSTS_KEY)
      .then((res) => {
        siteDisabled = isHostDisabled(res[DISABLED_HOSTS_KEY], hostKey);
      })
      .catch(() => {
        // Ignore storage read errors in restricted contexts.
      });

    chrome.storage.onChanged?.addListener((changes, areaName) => {
      if (areaName !== "local" || !(DISABLED_HOSTS_KEY in changes)) return;
      siteDisabled = isHostDisabled(changes[DISABLED_HOSTS_KEY].newValue, hostKey);
      if (siteDisabled) {
        exitHintMode();
        exitPassThroughMode();
        cancelScrollAnimation();
      }
    });
  }

  const onKeyDown = createKeyHandler({
    isDisabled: () => siteDisabled,
    isEditable: (event) => isEditableTarget(event as unknown as KeyboardEvent),
    blurEditable: blurActiveElement,
    isPassThroughActive,
    enterPassThrough: enterPassThroughMode,
    exitPassThrough: exitPassThroughMode,
    isHintModeActive,
    startHints: (newTab) => {
      startHintMode(newTab);
    },
    exitHints: exitHintMode,
    typeHintChar: handleHintChar,
    backspaceHint: handleHintBackspace,
    scrollDown,
    scrollUp,
    scrollLeft,
    scrollRight,
    scrollHalfDown,
    scrollHalfUp,
    scrollTop: scrollToTop,
    scrollBottom: scrollToBottom,
    historyBack: () => {
      window.history.back();
    },
    historyForward: () => {
      window.history.forward();
    },
    closeTab: () => {
      void closeCurrentTab();
    },
  });

  window.addEventListener("keydown", onKeyDown, true);
}

async function closeCurrentTab(): Promise<void> {
  if (hasExtensionRuntime()) {
    const res = await sendRuntimeMessage({ type: "CLOSE_CURRENT_TAB" });
    if (!res.ok) {
      console.warn("[VimLite] Failed to close current tab:", res.error);
    }
    return;
  }
  window.close();
}

init();
