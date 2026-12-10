import {
  DISABLED_HOSTS_KEY,
  extractHostKey,
  isHostDisabled,
  toggleHostDisabled,
} from "./domain.ts";

async function initPopup(): Promise<void> {
  const hostEl = document.getElementById("site-host");
  const toggleEl = document.getElementById("site-toggle") as HTMLInputElement | null;
  if (!hostEl || !toggleEl) return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const hostKey = tab?.url ? extractHostKey(tab.url) : "";

    if (!hostKey) {
      hostEl.textContent = "内部页面";
      toggleEl.checked = false;
      toggleEl.disabled = true;
      return;
    }

    hostEl.textContent = hostKey;
    hostEl.title = hostKey;

    const stored = await chrome.storage.local.get(DISABLED_HOSTS_KEY);
    toggleEl.checked = !isHostDisabled(stored[DISABLED_HOSTS_KEY], hostKey);
    toggleEl.disabled = false;

    toggleEl.addEventListener("change", async () => {
      const enabled = toggleEl.checked;
      try {
        const latest = await chrome.storage.local.get(DISABLED_HOSTS_KEY);
        const nextList = toggleHostDisabled(
          latest[DISABLED_HOSTS_KEY],
          hostKey,
          enabled,
        );
        await chrome.storage.local.set({ [DISABLED_HOSTS_KEY]: nextList });
      } catch (err) {
        console.error("[VimLite] Failed to update site toggle:", err);
        toggleEl.checked = !enabled;
      }
    });
  } catch (err) {
    console.error("[VimLite] Failed to initialize popup:", err);
    hostEl.textContent = "不可用";
    toggleEl.disabled = true;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  void initPopup();
});
