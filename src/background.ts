import {
  isCloseCurrentTabMessage,
  isNavigableUrl,
  isOpenNewTabMessage,
} from "./messages.ts";

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function resolveTargetTabId(
  sender: chrome.runtime.MessageSender,
): Promise<number | undefined> {
  if (typeof sender.tab?.id === "number" && sender.tab.id >= 0) {
    return sender.tab.id;
  }

  const [lastFocusedTab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (typeof lastFocusedTab?.id === "number" && lastFocusedTab.id >= 0) {
    return lastFocusedTab.id;
  }

  const [currentWinTab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });
  if (typeof currentWinTab?.id === "number" && currentWinTab.id >= 0) {
    return currentWinTab.id;
  }

  return undefined;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (isOpenNewTabMessage(message)) {
    (async () => {
      try {
        if (!isNavigableUrl(message.url)) {
          sendResponse({ ok: false, error: "INVALID_URL" });
          return;
        }

        const createProps: chrome.tabs.CreateProperties = {
          url: message.url,
          active: message.active ?? false,
        };

        if (typeof sender.tab?.windowId === "number") {
          createProps.windowId = sender.tab.windowId;
        }
        if (typeof sender.tab?.index === "number") {
          createProps.index = sender.tab.index + 1;
        }
        if (typeof sender.tab?.id === "number" && sender.tab.id >= 0) {
          createProps.openerTabId = sender.tab.id;
        }

        await chrome.tabs.create(createProps);
        sendResponse({ ok: true });
      } catch (err) {
        console.error("[VimLite] Failed to open new tab:", err);
        sendResponse({ ok: false, error: formatError(err) });
      }
    })();

    return true;
  }

  if (isCloseCurrentTabMessage(message)) {
    (async () => {
      try {
        const tabId = await resolveTargetTabId(sender);
        if (typeof tabId === "number") {
          await chrome.tabs.remove(tabId);
          sendResponse({ ok: true });
          return;
        }

        console.error("[VimLite] Failed to close tab: no resolvable active tab id");
        sendResponse({ ok: false, error: "NO_TAB_ID" });
      } catch (err) {
        console.error("[VimLite] Failed to close tab:", err);
        sendResponse({ ok: false, error: formatError(err) });
      }
    })();

    return true;
  }

  return;
});
