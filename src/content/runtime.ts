export interface RuntimeResponse {
  ok: boolean;
  error?: string;
}

export interface SendRuntimeMessageOptions {
  maxAttempts?: number;
  retryDelayMs?: number;
  send?: (message: unknown) => Promise<unknown>;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 80;

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export function isContextInvalidatedError(err: unknown): boolean {
  return /Extension context invalidated/i.test(extractErrorMessage(err));
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function hasExtensionRuntime(): boolean {
  return (
    typeof chrome !== "undefined" &&
    typeof chrome.runtime !== "undefined" &&
    typeof chrome.runtime.sendMessage === "function"
  );
}

function defaultSend(message: unknown): Promise<unknown> {
  if (!hasExtensionRuntime()) {
    return Promise.reject(new Error("chrome.runtime.sendMessage unavailable"));
  }
  return chrome.runtime.sendMessage(message);
}

export async function sendRuntimeMessage(
  message: unknown,
  options: SendRuntimeMessageOptions = {},
): Promise<RuntimeResponse> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  const send = options.send ?? defaultSend;
  const sleep = options.sleep ?? defaultSleep;

  let lastError = "No response from background service worker";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const raw = await send(message);
      if (
        typeof raw === "object" &&
        raw !== null &&
        typeof (raw as { ok?: unknown }).ok === "boolean"
      ) {
        const res = raw as RuntimeResponse;
        if (res.ok) {
          return res;
        }
        return { ok: false, error: res.error || "Background rejected request" };
      }
      lastError = "Empty or invalid response from background service worker";
    } catch (err) {
      lastError = extractErrorMessage(err);
      if (isContextInvalidatedError(err)) {
        return { ok: false, error: lastError };
      }
    }

    if (attempt < maxAttempts) {
      await sleep(retryDelayMs);
    }
  }

  return { ok: false, error: lastError };
}
